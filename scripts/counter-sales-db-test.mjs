import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pathToFileURL } from 'node:url';

// Banco PostgreSQL descartável. RPCs e triggers reais; nenhum acesso remoto.
export async function runCounterSalesTests(db = new PGlite(), concurrentCases) {
const q = (sql, params = []) => db.query(sql, params);
const one = async (sql, params = []) => (await q(sql, params)).rows[0];
const store = randomUUID(), otherStore = randomUUID(), owner = randomUUID(), outsider = randomUUID();
const source = randomUUID(), foreignLocation = randomUUID(), p1 = randomUUID(), p2 = randomUUID(), foreignProduct = randomUUID();
let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks++; };
const rejects = async (operation, pattern) => { await assert.rejects(operation, pattern); checks++; };
const command = async (action, data, key = randomUUID(), tenant = store) => (await one('select food_counter_sale_command_v1($1,$2,$3::jsonb,$4) result', [tenant, action, JSON.stringify(data), key])).result;
const stock = async () => one('select stock_quantity,stock_reserved_quantity from food_products where id=$1', [p1]);
const root = async sql => { await db.exec('reset role'); try { return await db.exec(sql); } finally { await db.exec('set role authenticated'); } };
function extract(sql, name) {
  const start = sql.toLowerCase().indexOf(`create or replace function public.${name}(`);
  assert.ok(start >= 0);
  const tail = sql.slice(start), body = /\bas\s+(\$[a-zA-Z_]*\$)/i.exec(tail);
  assert.ok(body); const delimiter = body[1];
  const end = tail.indexOf(delimiter + ';', body.index + body[0].length);
  assert.ok(end > 0); return tail.slice(0, end + delimiter.length + 1);
}
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
    create table food_stores(id uuid primary key);
    create table food_store_users(store_id uuid,user_id uuid,role text,active boolean);
    create function public.food_is_store_admin(p_store_id uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.food_store_users where store_id=p_store_id and user_id=auth.uid() and active and role in ('owner','admin','manager'))$$;
    create table food_products(id uuid primary key,store_id uuid references food_stores(id),name text,active boolean default true,track_stock boolean default true,
      price numeric(12,2) default 10,promotional_price numeric(12,2),stock_quantity integer default 0,stock_reserved_quantity integer default 0,stock_status text,availability_status text,unique(id,store_id));
    create table food_stock_locations(id uuid primary key default gen_random_uuid(),store_id uuid references food_stores(id),name text,active boolean default true,is_default boolean default false,location_type text,unique(id,store_id));
    create table food_product_location_stock(store_id uuid,product_id uuid references food_products(id),location_id uuid references food_stock_locations(id),
      stock_quantity integer not null default 0 check(stock_quantity>=0),stock_reserved_quantity integer not null default 0 check(stock_reserved_quantity>=0),updated_at timestamptz default now(),primary key(product_id,location_id));
    create table food_stock_location_movements(id uuid default gen_random_uuid(),store_id uuid,product_id uuid,to_location_id uuid,movement_type text,quantity integer,request_payload jsonb,reason text,idempotency_key uuid,created_by uuid,unique(store_id,idempotency_key));
    grant select on food_products to authenticated;
    grant usage on schema public,auth to authenticated,anon;
    grant execute on function auth.uid(),public.food_is_store_admin(uuid) to authenticated,anon;`);
  const base = readFileSync('supabase/migrations/20261028100000_food_reservation_available_balance.sql', 'utf8');
  await db.exec(extract(base, 'food_adjust_location_stock_v1'));
  await db.exec(extract(base, 'food_sync_default_location_stock'));
  await db.exec(`revoke all on function food_adjust_location_stock_v1(uuid,uuid,uuid,integer,text,uuid) from public,anon;
    grant execute on function food_adjust_location_stock_v1(uuid,uuid,uuid,integer,text,uuid) to authenticated;
    create trigger food_products_sync_default_location_stock after insert or update of stock_quantity,stock_reserved_quantity,track_stock on food_products
      for each row execute function public.food_sync_default_location_stock();`);
  await q('insert into auth.users values($1),($2)', [owner, outsider]);
  await q('insert into food_stores values($1),($2)', [store, otherStore]);
  await q("insert into food_store_users values($1,$2,'owner',true),($3,$4,'owner',true)", [store, owner, otherStore, outsider]);
  await q("insert into food_stock_locations(id,store_id,name,is_default) values($1,$2,'Principal',true),($3,$4,'Outra loja',true)", [source, store, foreignLocation, otherStore]);
  await q("insert into food_products(id,store_id,name,stock_quantity,stock_reserved_quantity,price) values($1,$2,'Pipoca',30,2,10),($3,$2,'Chaveiro',20,0,15.50),($4,$5,'Estrangeiro',10,0,10)", [p1, store, p2, foreignProduct, otherStore]);
  await db.exec(readFileSync('supabase/migrations/20261128100000_food_counter_sales.sql', 'utf8'));
  await q("select set_config('test.user',$1,false)", [owner]); await db.exec('set role authenticated');
  check((await one('select food_counter_sale_mode_v1($1) mode', [store])).mode.enabled === false, 'Desligado por padrão');
  const opening = { name: 'Ponto Sicoob', location_id: source, items: [{ product_id: p1, quantity: '10', unit_price: 0.01 }, { product_id: p2, quantity: '4' }] };
  await rejects(command('open', opening), /Ative/);
  await command('configure', { enabled: true });
  await rejects(command('configure', { enabled: true }, randomUUID(), otherStore), /Sem permissão/);
  await rejects(command('open', { ...opening, location_id: foreignLocation }), /local ativo/);
  await rejects(command('open', { ...opening, items: [{ product_id: foreignProduct, quantity: 1 }] }), /produtos ativos/);
  await rejects(command('open', { ...opening, items: [{ product_id: p1, quantity: 29 }] }), /saldo|reservadas|quantidade/i);
  await rejects(command('open', { ...opening, items: [{ product_id: p1, quantity: 1.5 }] }), /inteiras/);
  await rejects(command('open', { ...opening, items: [{ product_id: p1, quantity: 1 }, { product_id: p1, quantity: 2 }] }), /repita/);
  await one('select food_adjust_location_stock_v1($1,$2,$3,1,$4,$5)', [store,p1,source,'Cenário de reserva maior que saldo',randomUUID()]);
  await rejects(command('open', { ...opening, items: [{ product_id: p1, quantity: 1 }] }), /reservadas/);
  await one('select food_adjust_location_stock_v1($1,$2,$3,30,$4,$5)', [store,p1,source,'Restaura saldo do cenário',randomUUID()]);
  const key = randomUUID(), opened = await command('open', opening, key);
  check((await command('open', opening, key)).replayed === true, 'Retry da abertura é idempotente');
  await rejects(command('open', { ...opening, name: 'Outra' }, key), /Identificador/);
  check((await stock()).stock_quantity === 20 && (await stock()).stock_reserved_quantity === 2, 'Separa sem consumir reservas de pedidos');
  check(Number((await one('select unit_price from food_counter_sale_items where session_id=$1 and product_id=$2', [opened.id, p1])).unit_price) === 10, 'Preço enviado pelo cliente ignorado');
  await rejects(command('configure', { enabled: false }), /períodos abertos/);
  await rejects(root(`update food_stock_locations set active=false where id='${source}'`), /Encerre/);
  await rejects(root(`update food_products set track_stock=false where id='${p1}'`), /Encerre/);
  await root(`update food_products set price=99 where id='${p1}'`);
  check(Number((await one('select unit_price from food_counter_sale_items where session_id=$1 and product_id=$2', [opened.id, p1])).unit_price) === 10, 'Preço congelado após edição de catálogo');
  const restock = { id: opened.id, revision: 0, kind: 'restock', product_id: p1, quantity: '3', reason: 'Reposição da tarde' };
  const moveKey = randomUUID(); await command('move', restock, moveKey);
  check((await command('move', restock, moveKey)).replayed === true, 'Retry de reposição não debita duas vezes');
  check((await stock()).stock_quantity === 17, 'Reposição sai do saldo disponível');
  await rejects(command('move', restock), /período mudou/);
  await command('move', { ...restock, revision: 1, kind: 'withdraw', quantity: '2', reason: 'Voltou ao estoque' });
  check((await stock()).stock_quantity === 19, 'Retirada devolve ao local correto');
  const closing = { id: opened.id, revision: 2, pix_received: '80.00', cash_received: '36.50', pix_checked: true, cash_checked: true, note: 'Uma cortesia e uma perda de chaveiro', items: [
    { product_id: p1, remaining: '2', losses: '0', gifts: '1' }, { product_id: p2, remaining: '0', losses: '1', gifts: '0' },
  ] };
  await rejects(command('close', { ...closing, pix_checked: false }), /extrato/);
  await rejects(command('close', { ...closing, cash_received: '' }), /valores efetivamente/);
  await rejects(command('close', { ...closing, items: [closing.items[0]] }), /todos os produtos/);
  await rejects(command('close', { ...closing, items: [closing.items[0], closing.items[0]] }), /única vez/);
  await rejects(command('close', { ...closing, items: [{ ...closing.items[0], remaining: '99' }, closing.items[1]] }), /ultrapassam/);
  await rejects(command('close', { ...closing, note: '' }), /perdas|cortesias/);
  check((await stock()).stock_quantity === 19, 'Fechamento inválido não retorna sobras parcialmente');
  // 8 pipocas × 10 + 3 chaveiros × 15,50 = 126,50; faltam 10,00.
  const closeKey = randomUUID(); await command('close', closing, closeKey);
  check((await command('close', closing, closeKey)).replayed === true, 'Retry de fechamento não repete devolução');
  const closed = await one('select * from food_counter_sales where id=$1', [opened.id]);
  check(Number(closed.expected_amount) === 126.5 && Number(closed.difference) === -10, 'Diferença real calculada no servidor com preço congelado');
  check(closed.status === 'closed' && closed.pix_checked && closed.cash_checked, 'Identifica conferência manual registrada');
  check((await stock()).stock_quantity === 21 && (await stock()).stock_reserved_quantity === 2, 'Somente sobras voltam; reservas de pedidos preservadas');
  check((await one('select sold from food_counter_sale_items where session_id=$1 and product_id=$2', [opened.id, p1])).sold === 8, 'Perdas, cortesias e retiradas não viram vendas');
  await rejects(command('close', closing), /já foi encerrado/);
  await rejects(db.exec('update food_counter_sales set pix_received=999'), /permission denied/);
  await rejects(db.exec('insert into food_counter_sale_preferences(store_id,enabled) values(null,true)'), /permission denied/);
  // Preço promocional e cancelamento íntegro.
  await root(`update food_products set promotional_price=8.50 where id='${p1}'`);
  const cancel = await command('open', { ...opening, items: [{ product_id: p1, quantity: 3 }] });
  check(Number((await one('select unit_price from food_counter_sale_items where session_id=$1', [cancel.id])).unit_price) === 8.5, 'Usa promoção vigente na nova abertura');
  await rejects(command('cancel', { id: cancel.id, revision: 0, note: 'Evento cancelado', stock_returned: false }), /Confirme/);
  const cancelData = { id: cancel.id, revision: 0, note: 'Evento cancelado', stock_returned: true }, cancelKey = randomUUID();
  await command('cancel', cancelData, cancelKey); await command('cancel', cancelData, cancelKey);
  check((await stock()).stock_quantity === 21, 'Cancelamento retorna uma vez todas as unidades');
  // Fechamento sem perdas: divergência exige observação; zero é explícito.
  const zero = await command('open', { ...opening, items: [{ product_id: p1, quantity: 1 }] });
  const zeroClose = { id: zero.id, revision: 0, items: [{ product_id: p1, remaining: '0', losses: '0', gifts: '0' }], pix_received: '0', cash_received: '0', pix_checked: true, cash_checked: true, note: '' };
  await rejects(command('close', zeroClose), /Existe diferença/);
  await command('close', { ...zeroClose, note: 'Produto sem pagamento; acompanhar' });
  check(Number((await one('select difference from food_counter_sales where id=$1', [zero.id])).difference) === -8.5, 'Saída não paga permanece divergente');
  // Um produto falha no fim do lote: reverte as separações anteriores.
  const before = (await stock()).stock_quantity;
  await rejects(command('open', { ...opening, items: [{ product_id: p1, quantity: 1 }, { product_id: p2, quantity: 9999999 }] }), /quantidade|saldo|reservadas/i);
  check((await stock()).stock_quantity === before, 'Lote inválido reverte atomicamente');
  await command('configure', { enabled: false });
  check((await one('select count(*)::int n from food_counter_sales')).n === 3, 'Desativação preserva histórico e operações inválidas não criam períodos');
  await q("select set_config('test.user',$1,false)", [outsider]);
  check((await one('select count(*)::int n from food_counter_sales')).n === 0, 'RLS isola histórico de outra loja');
  check((await one('select count(*)::int n from food_counter_sale_items')).n === 0, 'RLS isola os produtos separados');
  check((await one('select count(*)::int n from food_counter_sale_events')).n === 0, 'RLS isola valores e eventos');
  await rejects(command('close', closing), /Sem permissão/);
  await rejects(one('select food_counter_sale_mode_v1($1)', [store]), /Sem permissão/);
  await db.exec('reset role'); await q("select set_config('test.user','',false)"); await db.exec('set role anon');
  await rejects(command('configure', { enabled: true }), /permission denied/);
  await rejects(q('select * from food_counter_sales'), /permission denied/);
  if (concurrentCases) {
    await db.exec('reset role');
    await q("select set_config('test.user',$1,false)", [owner]);
    await db.exec('set role authenticated');
    await command('configure', { enabled: true });
    await concurrentCases({ db, q, one, command, store, owner, source, p1, check });
  }
  console.log(`OK ${checks} verificações PostgreSQL locais: custódia, reservas, preços, fechamentos, diferenças, cancelamento, retry, atomicidade e isolamento.`);
} finally { await db.close(); }

}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runCounterSalesTests();
