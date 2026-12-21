import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
let checks = 0;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const check = (ok, label) => { assert.ok(ok, label); checks++; };
const rejects = async (fn, label) => { await assert.rejects(fn, label); checks++; };

const storeA = randomUUID(), storeB = randomUUID();
const orgA = randomUUID(), orgB = randomUUID();
const reqA = randomUUID(), reqB = randomUUID();
const ownerA = randomUUID(), managerA = randomUUID(), financeA = randomUUID(), ownerB = randomUUID(), master = randomUUID(), outsider = randomUUID();

const setSession = async (userId, aal = 'aal1') => {
  await db.exec('reset role');
  await q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: userId, role: 'authenticated', aal })]);
  await db.exec('set role authenticated');
};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create schema food_modules_private;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub', '')::uuid$$;

    create table public.food_platform_admins(user_id uuid primary key, active boolean default true);
    create table public.food_store_users(store_id uuid, user_id uuid, role text, active boolean default true);
    create table public.food_stores(id uuid primary key, name text, active boolean default true);
    create table public.food_custom_requests(id uuid primary key, organization_id uuid, store_id uuid);

    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text, metadata jsonb, unique(bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage, public, food_modules_private to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;

    create function public.food_is_platform_admin() returns boolean language sql stable security definer set search_path = '' as $$
      select coalesce(auth.jwt()->>'aal', '') = 'aal2' and exists (
        select 1 from public.food_platform_admins a where a.user_id = auth.uid() and a.active
      );
    $$;
    create function public.food_is_store_admin(p_store uuid) returns boolean language sql stable security definer set search_path = '' as $$
      select public.food_is_platform_admin() or exists(
        select 1 from public.food_store_users where store_id = p_store and user_id = auth.uid() and active and role in ('owner','admin','manager')
      );
    $$;
    create function public.food_can_manage_finance(p_store uuid) returns boolean language sql stable security definer set search_path = '' as $$
      select public.food_is_platform_admin() or exists(
        select 1 from public.food_store_users where store_id = p_store and user_id = auth.uid() and active and role in ('owner','admin','manager','finance')
      );
    $$;
    create function food_modules_private.food_modules_access(p_org uuid, p_store uuid, p_write boolean default false) returns boolean language sql stable security definer set search_path = '' as $$
      select public.food_is_store_admin(p_store);
    $$;
    create function food_modules_private.food_modules_file_access(p_path text) returns boolean language sql stable security definer set search_path = '' as $$ select false; $$;

    create policy food_custom_storage_read on storage.objects for select to authenticated
      using (bucket_id = 'food-custom-files' and food_modules_private.food_modules_file_access(name));
    create policy food_custom_storage_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'food-custom-files' and food_modules_private.food_modules_file_access(name));
  `);

  const migration = readFileSync('supabase/migrations/20261221120000_food_security_storage_and_order_guards.sql', 'utf8');
  await db.exec(migration);

  await q('insert into public.food_platform_admins(user_id, active) values ($1, true)', [master]);
  await q('insert into public.food_stores(id, name) values ($1, $2), ($3, $4)', [storeA, 'Loja Sintética A', storeB, 'Loja Sintética B']);
  await q("insert into public.food_store_users(store_id, user_id, role, active) values ($1,$2,'owner',true),($1,$3,'manager',true),($1,$4,'finance',true),($5,$6,'owner',true)", [storeA, ownerA, managerA, financeA, storeB, ownerB]);
  await q('insert into public.food_custom_requests(id, organization_id, store_id) values ($1,$2,$3),($4,$5,$6)', [reqA, orgA, storeA, reqB, orgB, storeB]);

  // Seed malformed object path as superuser to ensure SELECT never throws 22P02
  await q("insert into storage.objects(bucket_id, name, metadata) values ('food-finance-documents', 'legacy-malformed/not-a-uuid/doc.pdf', '{}')");

  // 1. Admin Master MFA enforcement (aal1 denied, aal2 allowed)
  await setSession(master, 'aal1');
  check((await q('select public.food_is_platform_admin() as ok'))[0].ok === false, 'Master com aal1 não tem privilégio de plataforma');
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-finance-documents', $1)", [`stores/${storeA}/doc.pdf`]), 'Master aal1 bloqueado no Storage');

  await setSession(master, 'aal2');
  check((await q('select public.food_is_platform_admin() as ok'))[0].ok === true, 'Master com aal2 autorizado');

  // 2. Financeiro da Loja A: pode gravar/ler na Loja A, bloqueado na Loja B e em paths inválidos
  await setSession(financeA, 'aal1');
  await q("insert into storage.objects(bucket_id, name) values ('food-finance-documents', $1)", [`stores/${storeA}/comprovante-1.pdf`]);
  checks++;
  const financeRows = await q("select name from storage.objects where bucket_id = 'food-finance-documents'");
  check(financeRows.length === 1 && financeRows[0].name === `stores/${storeA}/comprovante-1.pdf`, 'Financeiro A lê apenas documentos válidos da Loja A sem erro 22P02');
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-finance-documents', $1)", [`stores/${storeB}/comprovante-2.pdf`]), 'Financeiro A bloqueado na Loja B');
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-finance-documents', $1)", [`stores/${storeA}/../${storeB}/evil.pdf`]), 'Path traversal bloqueado em food-finance-documents');
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-finance-documents', $1)", [`stores/${storeA}/script.exe`]), 'Extensão não permitida bloqueada');

  // 3. Custom 3D files: 4-segment canonical path & multi-tenant isolation
  await setSession(ownerA, 'aal1');
  const valid3dA = `${orgA}/${storeA}/${reqA}/peca-teste.3mf`;
  await q("insert into storage.objects(bucket_id, name) values ('food-custom-files', $1)", [valid3dA]);
  checks++;
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-custom-files', $1)", [`${orgA}/${storeA}/${reqA}/sub/extra.3mf`]), 'Subdiretório extra bloqueado em food-custom-files');
  await rejects(() => q("insert into storage.objects(bucket_id, name) values ('food-custom-files', $1)", [`${orgB}/${storeB}/${reqB}/peca-b.3mf`]), 'Dono A bloqueado em food-custom-files da Loja B');

  await setSession(ownerB, 'aal1');
  check((await q("select name from storage.objects where bucket_id = 'food-custom-files'")).length === 0, 'Dono B não vê arquivos 3D da Loja A');
  check((await q("select name from storage.objects where bucket_id = 'food-finance-documents'")).length === 0, 'Dono B não vê documentos financeiros da Loja A');

  await setSession(outsider, 'aal1');
  check((await q('select name from storage.objects')).length === 0, 'Usuário sem vínculo não vê nenhum objeto privado');

  console.log(`OK ${checks} verificações multiempresa, MFA (AAL2) e Storage privado aprovadas.`);
} finally {
  await db.close();
}
