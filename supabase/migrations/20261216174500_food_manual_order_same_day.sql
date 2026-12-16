-- Retain the live order procedure and change only its manual scheduling guard.
do $migration$
declare
  definition text := pg_get_functiondef('public.food_create_admin_order_v1(jsonb)'::regprocedure);
  previous_rule constant text := $rule$if v_scheduled_for <= now() or (v_scheduled_for at time zone v_timezone)::date < ((now() at time zone v_timezone)::date + 1) then raise exception 'O lançamento futuro precisa ser agendado a partir de amanhã.'; end if;$rule$;
  current_rule constant text := $rule$if v_scheduled_for <= now() then raise exception 'Escolha um horário futuro para agendar o pedido.'; end if;$rule$;
begin
  if strpos(definition, current_rule) > 0 and strpos(definition, previous_rule) = 0 then
    return;
  end if;
  if (length(definition) - length(replace(definition, previous_rule, ''))) <> length(previous_rule) then
    raise exception 'Regra de agendamento manual diferente da esperada.';
  end if;
  execute replace(definition, previous_rule, current_rule);
end $migration$;
