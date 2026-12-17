-- Keep print calibration with the selected printer, separate from reusable monetary rates.
create or replace function public.food_set_print_calculator_favorite_v1(p_store uuid,p_kind text,p_id text,p_costs jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid; allowed text[]; defaults jsonb; favorites jsonb; k text; power jsonb; cost_patch jsonb; calibration jsonb;
begin
 select organization_id into org from public.food_module_stores where store_id=p_store;
 if auth.uid() is null or org is null or not food_modules_private.food_modules_access(org,p_store,true)
   or not public.food_is_store_admin(p_store) or not food_modules_private.food_modules_enabled(p_store,'custom')
   or not exists(select 1 from public.food_business_profiles where store_id=p_store and primary_segment='printing3d') then
   raise exception 'Sem acesso à produção 3D desta loja.' using errcode='42501'; end if;
 allowed:=case p_kind when 'printer' then array['watts','machine_cents_hour'] when 'filament' then array['cents_per_gram']
  when 'energy' then array['energy_cents_kwh'] when 'margin' then array['margin_bps'] else null end;
 if allowed is null or (p_id is not null and p_id !~ '^[a-z0-9_-]{1,80}$') then raise exception 'Favorito inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('printing3d:'||p_store::text,0));
 select coalesce(print_cost_defaults,'{}'::jsonb), print_calculator_favorites into defaults,favorites
  from public.food_module_settings where store_id=p_store for update;
 if not found then raise exception 'Configuração da loja indisponível.'; end if;
 if p_id is null then
   favorites:=favorites-p_kind;
   if p_kind='printer' then favorites:=favorites-'printer_power'-'printer_calibration'; end if;
 else
   if jsonb_typeof(p_costs) is distinct from 'object' or not (p_costs ?& allowed) then raise exception 'Custos inválidos.'; end if;
   cost_patch:=p_costs;
   if p_kind='printer' then
     favorites:=favorites-'printer_power';
     if favorites->>'printer' is distinct from p_id then
       favorites:=favorites-'printer_calibration';
     end if;
     if p_costs ? 'printer_calibration' then
       calibration:=p_costs->'printer_calibration';
       if jsonb_typeof(calibration) is distinct from 'object'
          or (calibration-'filament_bps'-'time_bps') <> '{}'::jsonb
          or jsonb_typeof(calibration->'filament_bps') is distinct from 'number'
          or jsonb_typeof(calibration->'time_bps') is distinct from 'number' then
         raise exception 'Ajustes da impressora inválidos.';
       end if;
       foreach k in array array['filament_bps','time_bps'] loop
         if (calibration->>k)::numeric not between 0 and 10000
            or mod((calibration->>k)::numeric,1) <> 0 then
           raise exception 'Ajustes da impressora devem ficar entre 0 e 100%%.';
         end if;
       end loop;
       favorites:=favorites||jsonb_build_object('printer_calibration',calibration);
       cost_patch:=cost_patch-'printer_calibration';
     end if;
     if p_costs ? 'power_material' or p_costs ? 'power_mode' then
       if jsonb_typeof(p_costs->'power_material') is distinct from 'string'
          or jsonb_typeof(p_costs->'power_mode') is distinct from 'string'
          or (p_costs->>'power_material') not in ('pla','petg','abs-asa','tpu','resin','unknown')
          or (p_costs->>'power_mode') not in ('auto','manual') then raise exception 'Perfil de potência inválido.'; end if;
       power:=jsonb_build_object('material',p_costs->>'power_material','mode',p_costs->>'power_mode','watts',p_costs->'watts');
       cost_patch:=cost_patch-'power_material'-'power_mode';
       favorites:=favorites||jsonb_build_object('printer_power',power);
     end if;
   end if;
   for k in select jsonb_object_keys(cost_patch) loop
     if not (k=any(allowed)) or jsonb_typeof(cost_patch->k) is distinct from 'number' then raise exception 'Custo inválido.'; end if;
   end loop;
   defaults:=food_modules_private.print_cost(defaults||cost_patch,0)-'base_cents'-'suggested_cents'-'urgency_bps';
   favorites:=favorites||jsonb_build_object(p_kind,p_id);
 end if;
 update public.food_module_settings set print_cost_defaults=defaults, print_calculator_favorites=favorites where store_id=p_store;
 perform food_modules_private.food_modules_audit(p_store,'printing3d.favorite',p_store);
 return jsonb_build_object('favorites',favorites,'costs',defaults);
end $$;
revoke all on function public.food_set_print_calculator_favorite_v1(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.food_set_print_calculator_favorite_v1(uuid,text,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
