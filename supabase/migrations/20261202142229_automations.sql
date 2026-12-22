create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text,
  trigger text not null check (trigger in ('status_is','priority_is','item_created')),
  trigger_value text,
  action text not null check (action in ('move_group','set_status','set_priority','notify_assignee')),
  action_value text,
  enabled boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists automations_board_idx on public.automations(board_id) where enabled;
alter table public.automations enable row level security;
drop policy if exists automations_all on public.automations;
create policy automations_all on public.automations for all
  using (is_board_member(board_id) or exists (select 1 from boards b where b.id = automations.board_id and b.owner_id = auth.uid()))
  with check (is_board_member(board_id) or exists (select 1 from boards b where b.id = automations.board_id and b.owner_id = auth.uid()));
grant select, insert, update, delete on public.automations to authenticated;

create or replace function public.run_automations() returns trigger
language plpgsql security definer set search_path = public as $$
declare a automations%rowtype; hit boolean; g uuid; ins boolean := (tg_op = 'INSERT');
begin
  if new.parent_id is not null then return new; end if;
  for a in select * from automations where board_id = new.board_id and enabled order by created_at loop
    hit := case a.trigger
      when 'status_is'   then new.status = a.trigger_value and (ins or new.status is distinct from old.status)
      when 'priority_is' then new.priority = a.trigger_value and (ins or new.priority is distinct from old.priority)
      when 'item_created' then ins
      else false end;
    continue when not coalesce(hit, false);
    if a.action = 'move_group' and coalesce(a.action_value,'') <> '' then
      select id into g from groups where board_id = new.board_id and name = a.action_value order by position limit 1;
      if g is null then
        insert into groups(board_id, name, color, position)
        values (new.board_id, a.action_value, '#00c875', coalesce((select max(position) from groups where board_id = new.board_id), 0) + 1) returning id into g;
      end if;
      new.group_id := g;
    elsif a.action = 'set_status' and coalesce(a.action_value,'') <> '' then
      new.status := a.action_value;
    elsif a.action = 'set_priority' and coalesce(a.action_value,'') <> '' then
      new.priority := a.action_value;
    elsif a.action = 'notify_assignee' and not ins and new.assignee_id is not null then
      begin
        perform notify_event('status_changed', new.id, new.assignee_id, auth.uid(), coalesce(nullif(a.action_value,''), 'Automatización: ' || coalesce(a.name, 'sin nombre')));
      exception when others then null;
      end;
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists items_auto_ins on public.items;
create trigger items_auto_ins before insert on public.items for each row execute function public.run_automations();
drop trigger if exists items_auto_upd on public.items;
create trigger items_auto_upd before update on public.items for each row execute function public.run_automations();
