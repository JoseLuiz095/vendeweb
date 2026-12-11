-- VendeWeb: enlarge the reservation interval to include planned logistics.
-- Additive, private triggers. Existing payment, reservation and checkout guards remain unchanged.
-- Review against the installed schema before deployment; do not apply historical migrations in bulk.
begin;
create or replace function food_modules_private.food_rental_assert_logistics_capacity(
 p_store uuid,p_offer uuid,p_reservation uuid,p_order uuid,p_start timestamptz,p_end timestamptz,
 p_delivery timestamptz,p_collection timestamptz,p_hold boolean
) returns void language plpgsql security definer set search_path='' as $$
declare capacity integer; window_start timestamptz; window_end timestamptz; conflict boolean;
begin
 -- Same lock as the existing reservation guard; serializes logistics edits with bookings.
 select units into strict capacity from public.food_rental_assets
 where offer_id=p_offer and store_id=p_store for update;
 window_start:=least(p_start,coalesce(p_delivery,p_start));
 window_end:=greatest(p_end,coalesce(p_collection,p_end));
 if window_end<=window_start then raise exception 'Período logístico inválido.'; end if;
 -- At each start point count simultaneous reservations, not the total number that
 -- happen to intersect the window at different times. Endpoints are half-open.
 with intervals as (
  select least(r.starts_at,coalesce(r.checked_out_at,r.starts_at),
    coalesce(case when i.order_id=p_order then p_delivery else l.delivery_at end,r.starts_at)) as starts,
   greatest(r.ends_at,
    coalesce(case when i.order_id=p_order then p_collection else l.collection_at end,r.ends_at),
    case when r.checked_out_at is not null then clock_timestamp() else r.ends_at end) as ends
  from public.food_rental_reservations r
  join public.food_module_order_items i on i.id=r.item_id and i.store_id=p_store
  left join public.food_rental_event_logistics l on l.order_id=i.order_id and l.store_id=p_store
  where r.store_id=p_store and r.offer_id=p_offer and r.id<>p_reservation and r.returned_at is null
   and (r.status='reserved' or (p_hold and r.status='requested') or r.checked_out_at is not null)
 ), points as (
  select window_start as at_time
  union select starts from intervals where starts>window_start and starts<window_end
 )
 select exists(select 1 from points p where
   (select count(*) from intervals x where x.starts<=p.at_time and x.ends>p.at_time)>=capacity)
 into conflict;
 if conflict then raise exception 'Equipamento sem capacidade no período de montagem, locação ou retirada.'; end if;
end $$;
revoke all on function food_modules_private.food_rental_assert_logistics_capacity(uuid,uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,timestamptz,boolean) from public,anon,authenticated;

create or replace function food_modules_private.food_rental_logistics_reservation_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare hold boolean; order_key uuid; delivery timestamptz; collection timestamptz;
begin
 if new.returned_at is not null then return new; end if;
 if tg_op='UPDATE' then
  -- Do not obstruct cancellations, notes, or returns of legacy bookings.
  if new.checked_out_at is not distinct from old.checked_out_at and new.starts_at is not distinct from old.starts_at
    and new.ends_at is not distinct from old.ends_at
    and (new.status is not distinct from old.status or new.status not in ('requested','reserved')) then return new; end if;
 end if;
 select coalesce(rental_hold_until_decision,false) into hold from public.food_module_settings where store_id=new.store_id;
 if not (new.status='reserved' or (coalesce(hold,false) and new.status='requested') or new.checked_out_at is not null) then return new; end if;
 perform a.offer_id from public.food_rental_assets a where a.offer_id=new.offer_id and a.store_id=new.store_id for update;
 select i.order_id into strict order_key from public.food_module_order_items i where i.id=new.item_id and i.store_id=new.store_id;
 select l.delivery_at,l.collection_at into delivery,collection from public.food_rental_event_logistics l where l.store_id=new.store_id and l.order_id=order_key;
 perform food_modules_private.food_rental_assert_logistics_capacity(new.store_id,new.offer_id,new.id,order_key,
  least(new.starts_at,coalesce(new.checked_out_at,new.starts_at)),
  greatest(new.ends_at,case when new.checked_out_at is not null then clock_timestamp() else new.ends_at end),
  delivery,collection,coalesce(hold,false));
 return new;
end $$;
revoke all on function food_modules_private.food_rental_logistics_reservation_guard() from public,anon,authenticated;
-- Alphabetical order: the existing food_rental_guard normalizes requested/reserved first.
drop trigger if exists food_rental_logistics_reservation_guard on public.food_rental_reservations;
create trigger food_rental_logistics_reservation_guard before insert or update on public.food_rental_reservations
for each row execute function food_modules_private.food_rental_logistics_reservation_guard();

create or replace function food_modules_private.food_rental_logistics_schedule_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare hold boolean; reservation record;
begin
 if tg_op='UPDATE' then
  if new.store_id is distinct from old.store_id or new.order_id is distinct from old.order_id then raise exception 'A loja e o evento da logística são preservados.'; end if;
  if new.delivery_at is not distinct from old.delivery_at and new.collection_at is not distinct from old.collection_at then return new; end if;
 end if;
 if new.delivery_at is not null and new.collection_at is not null and new.collection_at<=new.delivery_at then
  raise exception 'A retirada precisa ocorrer depois da montagem.'; end if;
 select coalesce(rental_hold_until_decision,false) into hold from public.food_module_settings where store_id=new.store_id;
 -- Lock all affected assets in deterministic order before checking the event.
 perform a.offer_id from public.food_rental_assets a
 where a.store_id=new.store_id and exists(
  select 1 from public.food_rental_reservations r join public.food_module_order_items i on i.id=r.item_id and i.store_id=new.store_id
  where r.store_id=new.store_id and r.offer_id=a.offer_id and i.order_id=new.order_id
 ) order by a.offer_id for update;
 for reservation in
  select r.* from public.food_rental_reservations r
  join public.food_module_order_items i on i.id=r.item_id and i.store_id=new.store_id
  where r.store_id=new.store_id and i.order_id=new.order_id and r.returned_at is null
   and (r.status='reserved' or (coalesce(hold,false) and r.status='requested') or r.checked_out_at is not null)
  order by r.offer_id,r.id
 loop
  perform food_modules_private.food_rental_assert_logistics_capacity(new.store_id,reservation.offer_id,reservation.id,new.order_id,
   least(reservation.starts_at,coalesce(reservation.checked_out_at,reservation.starts_at)),
   greatest(reservation.ends_at,case when reservation.checked_out_at is not null then clock_timestamp() else reservation.ends_at end),
   new.delivery_at,new.collection_at,coalesce(hold,false));
 end loop;
 return new;
end $$;
revoke all on function food_modules_private.food_rental_logistics_schedule_guard() from public,anon,authenticated;
drop trigger if exists food_rental_logistics_schedule_guard on public.food_rental_event_logistics;
create trigger food_rental_logistics_schedule_guard before insert or update on public.food_rental_event_logistics
for each row execute function food_modules_private.food_rental_logistics_schedule_guard();
commit;
