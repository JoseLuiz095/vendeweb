-- Retire only the isolated Mercado Pago pilot. Abort if real activity appears.
set local lock_timeout = '3s';
do $guard$
declare
  t text;
  occupied boolean;
begin
  foreach t in array array['food_mp_pix_pilot','food_mp_test_order_attempts','food_mp_test_pix_ledger'] loop
    if to_regclass('public.' || t) is not null then
      execute format('lock table public.%I in access exclusive mode',t);
      execute format('select exists(select 1 from public.%I)',t) into occupied;
      if occupied then raise exception 'Preserve payment records in %',t; end if;
    end if;
  end loop;
end
$guard$;

drop function if exists public.food_mp_diagnostic_oauth_consume_v1;
drop function if exists public.food_mp_diagnostic_oauth_start_v1;
drop function if exists public.food_mp_isolated_record_failure_v1;
drop function if exists public.food_mp_isolated_apply_admin_v1;
drop function if exists public.food_mp_isolated_apply_v1;
drop function if exists public.food_mp_isolated_bind_v1;
drop function if exists public.food_mp_isolated_card_method_v1;
drop function if exists public.food_mp_isolated_reserve_v1;
drop function if exists public.food_mp_isolated_create_v1;
drop function if exists public.food_mp_isolated_auth_lock_v1;
drop function if exists public.food_mp_test_apply_verified_pix_v1;
drop function if exists public.food_mp_test_order_bind_v1;
drop function if exists public.food_mp_test_order_find_v1;
drop function if exists public.food_mp_test_order_reserve_v1;
drop function if exists public.food_mp_test_checkout_eligible_v1;
drop function if exists public.food_mp_test_oauth_disconnect_v1;
drop function if exists public.food_mp_test_oauth_commit_v1;
drop function if exists public.food_mp_test_oauth_consume_v1;
drop function if exists public.food_mp_test_oauth_start_v1;
drop function if exists public.food_mp_test_oauth_status_v1;
drop function if exists public.food_mp_test_oauth_authorize_v1;

drop table if exists public.food_mp_diagnostic_oauth_states,
  public.food_mp_test_oauth_states, public.food_mp_test_oauth_slots,
  public.food_mp_test_oauth_allowed_stores, public.food_mp_test_orders_feature,
  public.food_mp_test_pix_ledger, public.food_mp_test_order_attempts,
  public.food_mp_isolated_test_orders, public.food_mp_pix_pilot;

-- Other modules may have bound their composite foreign keys to this index.
do $idx$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
    where conindid=to_regclass('public.food_orders_id_store_mp_test_uidx')) then
    drop index if exists public.food_orders_id_store_mp_test_uidx;
  end if;
end
$idx$;
