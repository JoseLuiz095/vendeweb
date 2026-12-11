-- Preserve authentication and response shape; expose counts as additive fields.
begin;
create or replace function public.food_rental_availability_v1(p_store uuid,p_starts timestamptz,p_ends timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare org uuid; hold boolean; checked timestamptz:=now();
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or not coalesce(food_modules_private.food_modules_access(org,p_store),false) then
   raise exception 'Acesso negado.' using errcode='42501';
 end if;
 if p_starts is null or p_ends is null or p_ends<=p_starts then raise exception 'Informe início e término válidos.'; end if;
 select rental_hold_until_decision into hold from public.food_module_settings where store_id=p_store;
 return jsonb_build_object('checked_at',checked,'assets',coalesce((
   select jsonb_agg(jsonb_build_object('offer_id',a.offer_id,'equipment_name',o.name,'maintenance',a.maintenance,
     'units',a.units,'free_units',case when a.maintenance then 0 else greatest(a.units-s.occupied,0) end,
     'in_use',exists(select 1 from public.food_rental_reservations u where u.store_id=p_store and u.offer_id=a.offer_id and u.checked_out_at is not null and u.returned_at is null),
     'status',case when a.maintenance then 'maintenance' when s.occupied>=a.units then 'reserved' else 'available' end,
     'reservation_ids',s.reservation_ids) order by o.name,a.offer_id)
   from public.food_rental_assets a join public.food_module_offers o on o.id=a.offer_id
   cross join lateral food_modules_private.food_rental_window_snapshot(p_store,a.offer_id,p_starts,p_ends,coalesce(hold,false),checked) s
   where a.store_id=p_store and o.active),'[]'::jsonb));
end $$;
-- Existing ACL preserved by CREATE OR REPLACE; reinforce no anonymous access.
revoke execute on function public.food_rental_availability_v1(uuid,timestamptz,timestamptz) from public,anon;
commit;
