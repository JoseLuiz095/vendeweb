-- Remove only the unused InfinitePay integration. Never discard a configured store or payment.
set local lock_timeout = '3s';
do $guard$
declare
  t text;
  occupied boolean;
begin
  foreach t in array array['food_infinitepay_connections','food_infinitepay_attempts','food_infinitepay_order_modes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('lock table public.%I in access exclusive mode',t);
      execute format('select exists(select 1 from public.%I)',t) into occupied;
      if occupied then raise exception 'Preserve payment records in %',t; end if;
    end if;
  end loop;
end
$guard$;

drop trigger if exists food_infinitepay_adjust_order_income on public.food_financial_entries;
drop function if exists public.food_infinitepay_adjust_order_income_v1();
drop function if exists public.food_infinitepay_apply_v1(uuid,text,text,integer,integer,text);
drop table if exists public.food_infinitepay_attempts,
  public.food_infinitepay_order_modes, public.food_infinitepay_connections;
