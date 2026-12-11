-- Public catalog availability: keep the existing calendar contract and count pending requests conservatively.
begin;
create or replace function public.food_rental_public_availability(p_store uuid,p_offer_ids uuid[],p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>92 then raise exception 'Período inválido (máximo 93 dias).'; end if;
 if coalesce(array_length(p_offer_ids,1),0) not between 1 and 50 then raise exception 'Informe de 1 a 50 produtos.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('offer_id',a.offer_id,'name',o.name,'units',a.units,'days',(
   select jsonb_agg(jsonb_build_object('day',d::date,'free',case when a.maintenance then 0 else greatest(a.units-s.occupied,0) end) order by d)
   from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d
   cross join lateral food_modules_private.food_rental_window_snapshot(p_store,a.offer_id,d::timestamptz,(d+interval '1 day')::timestamptz,true,now()) s
 )) order by o.name,a.offer_id)
 from public.food_rental_assets a join public.food_module_offers o on o.id=a.offer_id
 where a.store_id=p_store and a.offer_id=any(p_offer_ids) and o.active and o.published),'[]'::jsonb);
end $$;
-- Same edge-only access as the previous function. Never expose IDs or addresses.
revoke execute on function public.food_rental_public_availability(uuid,uuid[],date,date) from public,anon,authenticated;
commit;
