begin;

create table public.food_print_capacity_printers (
  store_id uuid not null,
  day date not null,
  printer_key text not null,
  name text not null check (length(name) between 1 and 80),
  hours numeric(4,2) not null check (hours between 0 and 24),
  primary key (store_id, day, printer_key),
  foreign key (store_id, day) references public.food_print_capacity_days(store_id, day)
);
alter table public.food_print_capacity_printers enable row level security;
revoke all on public.food_print_capacity_printers from public, anon, authenticated;

alter table public.food_print_capacity_slots
  add column printer_key text,
  add foreign key (store_id, day, printer_key)
    references public.food_print_capacity_printers(store_id, day, printer_key);

create function food_modules_private.print_check_printer_slot()
returns trigger language plpgsql security definer set search_path = '' as $$
declare capacity numeric; booked numeric;
begin
  if new.printer_key is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text || new.day::text, 182));
  select p.hours into strict capacity from public.food_print_capacity_printers p
    where p.store_id = new.store_id and p.day = new.day and p.printer_key = new.printer_key;
  select coalesce(sum(s.booked_hours), 0) into booked from public.food_print_capacity_slots s
    where s.store_id = new.store_id and s.day = new.day and s.printer_key = new.printer_key and s.job_id <> new.job_id;
  if booked + new.booked_hours > capacity then
    raise exception 'O lote não cabe nas horas disponíveis desta impressora.';
  end if;
  return new;
end $$;

revoke all on function food_modules_private.print_check_printer_slot() from public, anon, authenticated;
create trigger food_print_check_printer_slot
  before insert or update of printer_key, booked_hours on public.food_print_capacity_slots
  for each row execute function food_modules_private.print_check_printer_slot();

create function public.food_print_capacity_v2(
  p_store uuid, p_action text, p_day date,
  p_hours numeric default null, p_job uuid default null, p_printer text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  printer_name text := btrim(p_printer);
  printer text := lower(btrim(p_printer));
  booked numeric;
  printers jsonb;
begin
  -- V1 validates access to this workshop and locks the store/day, including reads.
  snapshot := public.food_print_capacity_v1(p_store, 'get', p_day);
  case p_action
    when 'set_printer' then
      if printer is null or length(printer_name) not between 1 and 80 then
        raise exception 'Informe o nome da impressora, com até 80 caracteres.';
      end if;
      if snapshot->>'hours' is null then
        raise exception 'Defina primeiro a capacidade da oficina para o dia.';
      end if;
      select coalesce(sum(s.booked_hours), 0) into booked from public.food_print_capacity_slots s
        where s.store_id = p_store and s.day = p_day and s.printer_key = printer;
      if p_hours is null or not (p_hours between 0 and 24) or round(p_hours, 2) < booked then
        raise exception 'Informe até 24 horas e mantenha o tempo dos lotes já alocados.';
      end if;
      insert into public.food_print_capacity_printers (store_id, day, printer_key, name, hours)
        values (p_store, p_day, printer, printer_name, round(p_hours, 2))
        on conflict (store_id, day, printer_key) do update set name = excluded.name, hours = excluded.hours;
    when 'schedule' then
      if printer is not null and not exists (
        select 1 from public.food_print_capacity_printers p
         where p.store_id = p_store and p.day = p_day and p.printer_key = printer
      ) then
        raise exception 'Escolha uma impressora cadastrada para este dia.';
      end if;
      perform public.food_print_capacity_v1(p_store, 'schedule', p_day, p_hours, p_job);
      update public.food_print_capacity_slots set printer_key = printer
        where store_id = p_store and day = p_day and job_id = p_job
          and printer_key is distinct from printer;
      snapshot := public.food_print_capacity_v1(p_store, 'get', p_day);
    when 'get' then null;
    else
      snapshot := public.food_print_capacity_v1(p_store, p_action, p_day, p_hours, p_job);
  end case;

  select coalesce(jsonb_agg(jsonb_build_object(
    'key', p.printer_key, 'name', p.name, 'hours', p.hours,
    'used_hours', coalesce((
      select sum(s.booked_hours) from public.food_print_capacity_slots s
      where s.store_id = p.store_id and s.day = p.day and s.printer_key = p.printer_key
    ), 0)
  ) order by p.name), '[]'::jsonb)
    into printers from public.food_print_capacity_printers p
    where p.store_id = p_store and p.day = p_day;
  return snapshot || jsonb_build_object('printers', printers);
end $$;

revoke all on function public.food_print_capacity_v2(uuid, text, date, numeric, uuid, text) from public, anon;
grant execute on function public.food_print_capacity_v2(uuid, text, date, numeric, uuid, text) to authenticated;

commit;
