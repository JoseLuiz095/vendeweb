/** PostgreSQL 17 real, temporário e restrito ao loopback. Não aceita DB URL. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdtemp, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { runCounterSalesTests } from './counter-sales-db-test.mjs';

assert.notEqual(process.getuid?.(), 0, 'Execute este runner como usuário sem privilégios; não crie usuário do sistema automaticamente.');
assert.ok(process.env.FOOD_DB_TEST_RUNTIME, 'Defina FOOD_DB_TEST_RUNTIME para as dependências isoladas, sem URL de banco.');
const requireRuntime = createRequire(path.join(path.resolve(process.env.FOOD_DB_TEST_RUNTIME), 'food-db-test.cjs'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(requireRuntime.resolve('embedded-postgres')));
const pg = requireRuntime('pg');
const password = randomBytes(24).toString('hex');
class LocalPostgres {
  constructor() { this.ready = this.start(); this.clients = new Set(); }
  async start() {
    this.parent = await realpath(tmpdir());
    this.dir = await mkdtemp(path.join(this.parent, 'food-counter-sales-'));
    const socket = net.createServer();
    await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); });
    const port = socket.address().port;
    await new Promise(resolve => socket.close(resolve));
    this.config = { host: '127.0.0.1', port, user: 'postgres', database: 'postgres', password,
      connectionTimeoutMillis: 10000, options: '-c statement_timeout=20000 -c lock_timeout=15000' };
    this.server = new EmbeddedPostgres({ databaseDir: path.join(this.dir, 'data'), port, user: 'postgres', password,
      authMethod: 'scram-sha-256', persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
      postgresFlags: ['-k', '', '-h', '127.0.0.1', '-c', 'log_statement=none', '-c', 'log_min_error_statement=panic'],
      onLog: () => {}, onError: message => console.error(message),
    });
    await this.server.initialise(); await this.server.start();
    this.client = new pg.Client(this.config); await this.client.connect(); this.clients.add(this.client);
    const version = (await this.client.query('show server_version')).rows[0].server_version;
    assert.match(version, /^17\./); console.log(`Isolated PostgreSQL ${version}, loopback only.`);
  }
  async query(sql, args = []) {
    await this.ready;
    return this.client.query(sql, args.map(v => v !== null && typeof v === 'object' ? JSON.stringify(v) : v));
  }
  async exec(sql) { await this.ready; return this.client.query(sql); }
  async connection() {
    await this.ready; const c = new pg.Client(this.config); await c.connect(); this.clients.add(c); return c;
  }
  async close() {
    await this.ready.catch(() => {});
    await Promise.allSettled([...this.clients].map(c => c.end()));
    if (this.server) await this.server.stop();
    if (this.dir) {
      assert.equal(path.dirname(this.dir), this.parent);
      assert.ok(path.basename(this.dir).startsWith('food-counter-sales-'));
      await rm(this.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  }
}

async function concurrentCases({ db, one, command, store, owner, source, p1, check }) {
  const a = await db.connection(), b = await db.connection();
  for (const c of [a,b]) { await c.query("select set_config('test.user',$1,false)", [owner]); await c.query('set role authenticated'); }
  const call = (client, action, data, key) => client.query('select food_counter_sale_command_v1($1,$2,$3::jsonb,$4) result', [store,action,JSON.stringify(data),key]);
  // Consulta o PID antes de iniciar cada operação bloqueada da segunda sessão.
  const pid = (await b.query('select pg_backend_pid() pid')).rows[0].pid;
  const observeLock = async () => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if ((await one("select wait_event_type='Lock' waiting from pg_stat_activity where pid=$1", [pid])).waiting) { check(true,'segunda sessão espera o lock da loja'); return; }
      await new Promise(resolve => setTimeout(resolve,20));
    }
    throw new Error('Expected PostgreSQL lock wait did not occur.');
  };
  await db.exec('reset role');
  const before = Number((await one('select stock_quantity from food_products where id=$1',[p1])).stock_quantity);
  const opened = await command('open',{name:'Conferência concorrente',location_id:source,items:[{product_id:p1,quantity:2}]});
  const closing = {id:opened.id,revision:0,items:[{product_id:p1,remaining:1,losses:0,gifts:0}],pix_received:'8.50',cash_received:'0',pix_checked:true,cash_checked:true,note:''};
  const key = randomUUID();
  await a.query('begin'); await call(a,'close',closing,key);
  const retry = call(b,'close',closing,key); await observeLock(); await a.query('commit');
  check((await retry).rows[0].result.replayed === true,'retry concorrente recupera o fechamento original');
  check(Number((await one('select stock_quantity from food_products where id=$1',[p1])).stock_quantity) === before-1,'duas sessões devolvem a sobra só uma vez');
  check(Number((await one("select count(*) n from food_counter_sale_events where session_id=$1 and action='close'",[opened.id])).n) === 1,'fechamento concorrente tem um único evento');
  const opened2 = await command('open',{name:'Fechamento com chaves diferentes',location_id:source,items:[{product_id:p1,quantity:2}]});
  await a.query('begin'); await call(a,'close',{...closing,id:opened2.id},randomUUID());
  const competing = call(b,'close',{...closing,id:opened2.id},randomUUID()).then(()=>null,error=>error);
  await observeLock(); await a.query('commit');
  check(/já foi encerrado/.test((await competing)?.message),'chaves diferentes não fecham o mesmo período duas vezes');
  // Última unidade livre é disputada por duas separações. Duas permanecem reservadas.
  await one('select food_adjust_location_stock_v1($1,$2,$3,3,$4,$5)',[store,p1,source,'Cenário local de concorrência',randomUUID()]);
  const opening = {name:'Disputa da última unidade',location_id:source,items:[{product_id:p1,quantity:1}]};
  await a.query('begin'); const only = (await call(a,'open',opening,randomUUID())).rows[0].result;
  const denied = call(b,'open',opening,randomUUID()).then(()=>null,error=>error); await observeLock(); await a.query('commit');
  check(/reservadas/.test((await denied)?.message),'aberturas simultâneas não consomem unidade reservada');
  const balance = await one('select stock_quantity,stock_reserved_quantity from food_products where id=$1',[p1]);
  check(balance.stock_quantity === 2 && balance.stock_reserved_quantity === 2,'concorrência preserva reserva existente');
  await command('cancel',{id:only.id,revision:0,note:'Cenário de teste finalizado',stock_returned:true});
}
await runCounterSalesTests(new LocalPostgres(),concurrentCases);
