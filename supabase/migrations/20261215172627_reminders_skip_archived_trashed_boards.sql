create or replace function public.send_due_reminders()
 returns integer language plpgsql security definer set search_path to 'public','extensions'
as $function$
declare today date := (now() at time zone 'America/Lima')::date; r record; k text; msg text; n int := 0; ins int;
begin
  for r in
    select i.id, i.assignee_id, i.due_date, i.name
    from items i join boards b on b.id = i.board_id
    where i.parent_id is null and i.assignee_id is not null and i.status <> 'hecho'
      and b.deleted_at is null and b.archived_at is null
      and i.due_date between today - 1 and today + 1
  loop
    k := case when r.due_date = today + 1 then 'tomorrow' when r.due_date = today then 'today' else 'overdue' end;
    msg := case k when 'tomorrow' then 'Vence mañana (' || to_char(r.due_date, 'DD/MM/YYYY') || ')'
                  when 'today' then 'Vence hoy (' || to_char(r.due_date, 'DD/MM/YYYY') || ')'
                  else 'Venció el ' || to_char(r.due_date, 'DD/MM/YYYY') || ' y sigue pendiente' end;
    insert into due_reminders(item_id, due_date, kind) values (r.id, r.due_date, k) on conflict do nothing;
    get diagnostics ins = row_count;
    if ins > 0 then
      perform notify_event('due_soon', r.id, r.assignee_id, null, msg);
      n := n + 1;
    end if;
  end loop;
  return n;
end $function$;
