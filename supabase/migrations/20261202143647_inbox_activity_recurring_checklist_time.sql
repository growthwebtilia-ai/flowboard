-- 1) Bandeja de notificaciones
alter table public.notification_events add column if not exists read_at timestamptz;
drop policy if exists notif_sel on public.notification_events;
drop policy if exists notif_upd on public.notification_events;
create policy notif_sel on public.notification_events for select to authenticated
  using (recipient_email = (select email from public.profiles where id = auth.uid()));
create policy notif_upd on public.notification_events for update to authenticated
  using (recipient_email = (select email from public.profiles where id = auth.uid()))
  with check (recipient_email = (select email from public.profiles where id = auth.uid()));
do $$ begin
  begin alter publication supabase_realtime add table public.notification_events; exception when others then null; end;
  begin alter publication supabase_realtime add table public.activity_log; exception when others then null; end;
end $$;

-- 2) Historial de actividad
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  item_id uuid,
  user_id uuid default auth.uid(),
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_board_idx on public.activity_log(board_id, created_at desc);
create index if not exists activity_log_item_idx on public.activity_log(item_id, created_at desc);
alter table public.activity_log enable row level security;
drop policy if exists activity_sel on public.activity_log;
create policy activity_sel on public.activity_log for select to authenticated using (public.is_board_member(board_id));
do $$ begin begin alter publication supabase_realtime add table public.activity_log; exception when others then null; end; end $$;

create or replace function public.log_item_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into activity_log(board_id,item_id,action,detail)
      values (new.board_id,new.id,'created',jsonb_build_object('name',new.name,'sub',new.parent_id is not null));
    return new;
  end if;
  if new.name is distinct from old.name then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'name',jsonb_build_object('name',new.name,'from',old.name,'to',new.name)); end if;
  if new.status is distinct from old.status then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'status',jsonb_build_object('name',new.name,'from',old.status,'to',new.status)); end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'assignee',jsonb_build_object('name',new.name,'from',old.assignee_id,'to',new.assignee_id)); end if;
  if new.due_date is distinct from old.due_date then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'due_date',jsonb_build_object('name',new.name,'from',old.due_date,'to',new.due_date)); end if;
  if new.priority is distinct from old.priority then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'priority',jsonb_build_object('name',new.name,'from',old.priority,'to',new.priority)); end if;
  if new.group_id is distinct from old.group_id then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'group',jsonb_build_object('name',new.name,'from',old.group_id,'to',new.group_id)); end if;
  if new.values is distinct from old.values then
    insert into activity_log(board_id,item_id,action,detail) values (new.board_id,new.id,'values',jsonb_build_object('name',new.name)); end if;
  return new;
end $$;
drop trigger if exists items_log_ins on public.items;
drop trigger if exists items_log_upd on public.items;
create trigger items_log_ins after insert on public.items for each row execute function public.log_item_activity();
create trigger items_log_upd after update on public.items for each row execute function public.log_item_activity();

create or replace function public.log_comment_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare b uuid; n text;
begin
  select board_id, name into b, n from items where id = new.item_id;
  if b is not null then
    insert into activity_log(board_id,item_id,user_id,action,detail)
      values (b,new.item_id,new.author_id,'comment',jsonb_build_object('name',n,'body',left(new.body,140)));
  end if;
  return new;
end $$;
drop trigger if exists comments_log_ins on public.item_comments;
create trigger comments_log_ins after insert on public.item_comments for each row execute function public.log_comment_activity();

-- 3) Recurrencia, checklist y subtareas
alter table public.items add column if not exists recurrence text check (recurrence in ('daily','weekly','biweekly','monthly'));
alter table public.items add column if not exists checklist jsonb not null default '[]'::jsonb;

create or replace function public.spawn_recurring() returns trigger
language plpgsql security definer set search_path = public as $$
declare iv interval;
begin
  if new.recurrence is null or new.parent_id is not null then return new; end if;
  if new.status = 'hecho' and old.status is distinct from 'hecho' then
    iv := case new.recurrence when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
                              when 'biweekly' then interval '14 days' else interval '1 month' end;
    insert into items(board_id,group_id,name,assignee_id,due_date,start_date,priority,notes,amount,tipo,values,recurrence,checklist,created_by)
    values (new.board_id, old.group_id, new.name, new.assignee_id,
      coalesce(new.due_date, (now() at time zone 'America/Lima')::date) + iv,
      case when new.start_date is null then null else new.start_date + iv end,
      new.priority, new.notes, new.amount, new.tipo, new.values, new.recurrence,
      (select coalesce(jsonb_agg(jsonb_set(c,'{done}','false')),'[]'::jsonb) from jsonb_array_elements(new.checklist) c),
      new.created_by);
  end if;
  return new;
end $$;
drop trigger if exists items_recurring_upd on public.items;
create trigger items_recurring_upd after update on public.items for each row execute function public.spawn_recurring();

-- 4) Registro de tiempo
create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text
);
create index if not exists time_entries_item_idx on public.time_entries(item_id);
alter table public.time_entries enable row level security;
drop policy if exists time_sel on public.time_entries;
drop policy if exists time_ins on public.time_entries;
drop policy if exists time_upd on public.time_entries;
drop policy if exists time_del on public.time_entries;
create policy time_sel on public.time_entries for select to authenticated
  using (exists (select 1 from public.items i where i.id = item_id and public.is_board_member(i.board_id)));
create policy time_ins on public.time_entries for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.items i where i.id = item_id and public.can_edit_board(i.board_id)));
create policy time_upd on public.time_entries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy time_del on public.time_entries for delete to authenticated using (user_id = auth.uid());
