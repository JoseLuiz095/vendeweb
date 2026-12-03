begin;

create function public.food_segment_renewal_status_v1(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare selection food_segment_billing_private.store_selection%rowtype;
begin
  if auth.uid() is null or not coalesce(public.food_is_store_admin(p_store_id),false) then
    raise exception 'Sem permissão para consultar esta assinatura.' using errcode='42501';
  end if;
  select * into selection from food_segment_billing_private.store_selection where store_id=p_store_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'activeSegments',selection.active_segments,
    'nextSegments',selection.next_segments,
    'monthlyCents',food_segment_billing_private.monthly_cents(coalesce(selection.next_segments,selection.active_segments))
  );
end $$;

revoke all on function public.food_segment_renewal_status_v1(uuid) from public,anon;
grant execute on function public.food_segment_renewal_status_v1(uuid) to authenticated;

commit;
