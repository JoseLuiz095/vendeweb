-- Isolated OAuth diagnostics: this table never references or mutates the store slot.
begin;
create table public.food_mp_diagnostic_oauth_states (
 state_hash text primary key check (state_hash ~ '^[A-Za-z0-9_-]{43}$'),
 store_id uuid not null references public.food_stores(id) on delete cascade,
 actor_id uuid not null references auth.users(id) on delete cascade,
 sealed_verifier text not null check (sealed_verifier like 'v1.%' and length(sealed_verifier)<=30000),
 expires_at timestamptz not null
);
alter table public.food_mp_diagnostic_oauth_states enable row level security;
revoke all on public.food_mp_diagnostic_oauth_states from public,anon,authenticated;
grant select,insert,delete on public.food_mp_diagnostic_oauth_states to service_role;
create function public.food_mp_diagnostic_oauth_start_v1(p_store uuid,p_actor uuid,p_hash text,p_verifier text,p_expires timestamptz) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not public.food_mp_test_oauth_authorize_v1(p_actor,p_store) or p_hash !~ '^[A-Za-z0-9_-]{43}$' or p_verifier not like 'v1.%' or length(p_verifier)>30000 or p_expires<=clock_timestamp() or p_expires>clock_timestamp()+interval '11 minutes' then return false; end if;
 delete from public.food_mp_diagnostic_oauth_states where store_id=p_store and actor_id=p_actor and expires_at<=clock_timestamp();
 insert into public.food_mp_diagnostic_oauth_states(state_hash,store_id,actor_id,sealed_verifier,expires_at) values(p_hash,p_store,p_actor,p_verifier,p_expires);
 return true;
end $$;
create function public.food_mp_diagnostic_oauth_consume_v1(p_store uuid,p_actor uuid,p_hash text) returns text language plpgsql security invoker set search_path='' as $$
declare result text;
begin
 if not public.food_mp_test_oauth_authorize_v1(p_actor,p_store) then return null; end if;
 delete from public.food_mp_diagnostic_oauth_states where state_hash=p_hash and store_id=p_store and actor_id=p_actor and expires_at>clock_timestamp() returning sealed_verifier into result;
 return result;
end $$;
revoke all on function public.food_mp_diagnostic_oauth_start_v1(uuid,uuid,text,text,timestamptz),public.food_mp_diagnostic_oauth_consume_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.food_mp_diagnostic_oauth_start_v1(uuid,uuid,text,text,timestamptz),public.food_mp_diagnostic_oauth_consume_v1(uuid,uuid,text) to service_role;
commit;
