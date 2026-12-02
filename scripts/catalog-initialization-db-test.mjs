import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();let checks=0;
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const check=(ok,label)=>{assert.ok(ok,label);checks++;console.log(`OK ${label}`)};
try {
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create function auth.role() returns text language sql as $$select coalesce(nullif(current_setting('test.role',true),''),'authenticated')$$;
 create table food_stores(id uuid primary key default gen_random_uuid(),archived_at timestamptz,visual_theme jsonb default '{}');
 create table food_store_users(store_id uuid,user_id uuid,active boolean default true,role text);
 create table food_categories(id uuid default gen_random_uuid(),store_id uuid,name text,slug text,active boolean,sort_order integer,description text,unique(store_id,slug));
 create table food_delivery_zones(store_id uuid,name text,aliases text[],city text,state text,fee numeric,active boolean,sort_order integer);
 create function food_is_platform_admin() returns boolean language sql as $$select false$$;
 create function food_is_store_admin(s uuid) returns boolean language sql set search_path=public as $$select exists(select 1 from food_store_users where store_id=s and user_id=auth.uid() and active and role='owner')$$;
 create function food_business_initialize(s uuid,segment text) returns jsonb language plpgsql set search_path=public as $$begin update food_stores set visual_theme=jsonb_build_object('businessSegment',segment) where id=s;return '{}';end$$;
 create function food_complete_self_service_signup_v2(text,text,text,text,text,text,text) returns jsonb language plpgsql set search_path=public as $$declare s uuid;begin
 select store_id into s from food_store_users where user_id=auth.uid() and active limit 1;
 if s is not null then return jsonb_build_object('existing',true,'storeId',s);end if;
 insert into food_stores default values returning id into s;
 insert into food_store_users values(s,auth.uid(),true,'owner');
 perform food_platform_seed_new_store(s,'Linhares','ES');
 return jsonb_build_object('existing',false,'storeId',s);end$$;
 `);
 await db.exec(readFileSync('supabase/migrations/20261202160000_food_catalog_initialization.sql','utf8'));
 const user='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
 await q("select set_config('test.user',$1,false)",[user]);
 for(const [segment,categories] of Object.entries({food:['Pratos','Bebidas'],confectionery:['Pipocas gourmet','Doces'],retail:['Roupas','Acessórios'],printing3d:['Chaveiros','Peças'],rentals:['Brinquedos','Equipamentos'],services:['Manutenção','Consultoria'],florist:['Buquês','Plantas'],personal:['Treinos','Avaliações'],fitness:['Planos','Avaliações'],nutrition:['Consultas','Retornos'],creator:['Materiais digitais','Parcerias']})){
  const [{id}]=await q('insert into food_stores default values returning id');await q("insert into food_store_users values($1,$2,true,'owner')",[id,user]);
  await q('select food_platform_seed_new_store($1,$2,$3)',[id,'Linhares','ES']);
  check((await q('select * from food_categories where store_id=$1',[id])).length===0,`${segment}: nenhum padrão alimentício implícito`);
  await q('select food_catalog_initialize_v1($1,$2,$3,$4)',[id,segment,categories.join(', '),JSON.stringify(categories)]);
  check((await q('select name from food_categories where store_id=$1 order by sort_order',[id])).map(x=>x.name).join('|')===categories.join('|'),`${segment}: categorias correspondem à escolha`);
  await q("update food_categories set name='Personalizado',active=false where store_id=$1 and sort_order=10",[id]);
  await q('select food_catalog_initialize_v1($1,$2,$3,$4)',[id,segment,'Outra venda',JSON.stringify(['Outras'])]);
  check((await q('select name,active from food_categories where store_id=$1 order by sort_order',[id]))[0].name==='Personalizado',`${segment}: repetição preserva edição`);
  await q("select set_config('test.user',$1,false)",[other]);
  await assert.rejects(q('select food_catalog_initialize_v1($1,$2,$3,$4)',[id,segment,'Intruso',JSON.stringify(['Intruso'])]));checks++;
  await q("select set_config('test.user',$1,false)",[user]);
 }
 const [{id:legacy}]=await q('insert into food_stores default values returning id');await q("insert into food_store_users values($1,$2,true,'owner')",[legacy,user]);
 await q("insert into food_categories(store_id,name,slug,active,sort_order,description) values($1,'Roupas próprias','roupas',false,99,'Personalizado')",[legacy]);
 await q('select food_catalog_initialize_v1($1,$2,$3,$4)',[legacy,'retail','Roupas e sapatos',JSON.stringify(['Roupas','Sapatos'])]);
 const [saved]=await q("select * from food_categories where store_id=$1 and slug='roupas'",[legacy]);
 check(saved.name==='Roupas próprias'&&!saved.active&&saved.description==='Personalizado'&&saved.sort_order===99,'conflito de slug preserva todos os campos existentes');
 for(const invalid of [null,{},[],['a'],[42],Array(13).fill('Categoria')]){
  const [{id}]=await q('insert into food_stores default values returning id');await q("insert into food_store_users values($1,$2,true,'owner')",[id,user]);
  await assert.rejects(q('select food_catalog_initialize_v1($1,$2,$3,$4)',[id,'retail','Produtos',JSON.stringify(invalid)]));checks++;
  check((await q('select * from food_categories where store_id=$1',[id])).length===0,'entrada inválida não deixa gravação parcial');
 }
 await q("select set_config('test.user',$1,false)",[other]);
 const before=(await q('select count(*) n from food_stores'))[0].n;
 await assert.rejects(q("select food_complete_self_service_signup_v3('Loja','Dono','DEMO',null,null,'27999999999',null,'retail','Roupas','[42]')"));checks++;
 check((await q('select count(*) n from food_stores'))[0].n===before,'falha no catálogo reverte a criação inteira');
 const [result]=await q("select food_complete_self_service_signup_v3('Loja','Dono','DEMO',null,null,'27999999999',null,'retail','Roupas','[\"Roupas\"]') result");
 check(result.result.catalogConfigured===true,'cadastro retorna catálogo configurado na mesma transação');
 const [retry]=await q("select food_complete_self_service_signup_v3('Loja','Dono','DEMO',null,null,'27999999999',null,'food','Lanches','[\"Lanches\"]') result");
 check(retry.result.existing===true,'conta existente não é reconfigurada no cadastro');
 await db.exec('set role anon');
 await assert.rejects(q('select food_catalog_initialize_v1($1,$2,$3,$4)',[legacy,'retail','Roupas','["Roupas"]']));checks++;
 console.log(`${checks} verificações aprovadas em PostgreSQL local descartável.`);
}finally{await db.close();}
