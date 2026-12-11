-- Shared occupancy snapshot. No public grants or changes to booking writes.
begin;
create or replace function food_modules_private.food_rental_window_snapshot(
 p_store uuid,p_offer uuid,p_starts timestamptz,p_ends timestamptz,p_hold boolean,p_now timestamptz
) returns table(occupied integer,reservation_ids jsonb)
language sql stable security invoker set search_path='' as $$
 with intervals as (
   select r.id,r.starts_at as raw_start,
     case when r.checked_out_at is not null then greatest(r.ends_at,p_now) else r.ends_at end as raw_end,
     least(r.starts_at,coalesce(r.checked_out_at,r.starts_at),coalesce(l.delivery_at,r.starts_at)) as starts,
     greatest(r.ends_at,coalesce(l.collection_at,r.ends_at),
       case when r.checked_out_at is not null then p_now else r.ends_at end) as ends
   from public.food_rental_reservations r
   join public.food_module_order_items i on i.id=r.item_id and i.store_id=p_store
   left join public.food_rental_event_logistics l on l.order_id=i.order_id and l.store_id=p_store
   where r.store_id=p_store and r.offer_id=p_offer and r.returned_at is null
     and (r.status='reserved' or (p_hold and r.status='requested') or r.checked_out_at is not null)
 ), occupied_intervals as (
   select * from intervals where starts<p_ends and ends>p_starts
 ), points as (
   select p_starts as at_time
   union select starts from occupied_intervals where starts>p_starts and starts<p_ends
 ), peaks as (
   select max((select count(*) from occupied_intervals o where o.starts<=p.at_time and o.ends>p.at_time)) as peak from points p
 )
 -- Both legacy raw-window counting guard and new peak logistics guard must accept a booking.
 select greatest((select count(*) from intervals where raw_start<p_ends and raw_end>p_starts),
   coalesce((select peak from peaks),0))::integer,
   coalesce((select jsonb_agg(id order by starts,id) from occupied_intervals),'[]'::jsonb);
$$;
revoke all on function food_modules_private.food_rental_window_snapshot(uuid,uuid,timestamptz,timestamptz,boolean,timestamptz) from public,anon,authenticated,service_role;
commit;
