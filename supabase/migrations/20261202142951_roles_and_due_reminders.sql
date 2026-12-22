-- ===== ROLES =====
alter table public.board_members add column if not exists role text not null default 'editor';
alter table public.board_members drop constraint if exists board_members_role_check;
alter table public.board_members add constraint board_members_role_check check (role in ('viewer','editor','admin'));

create or replace function public.board_role(b uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from boards where id = b and owner_id = auth.uid()) then 'admin'
    else (select role from board_members where board_id = b and user_id = auth.uid())
  end;
$$;
create or replace function public.can_edit_board(b uuid) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.board_role(b) in ('admin','editor'), false); $$;
create or replace function public.is_board_admin(b uuid) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public.board_role(b) = 'admin', false); $$;
grant execute on function public.board_role(uuid), public.can_edit_board(uuid), public.is_board_admin(uuid) to authenticated;

do $$
declare t text; adm boolean;
begin
  foreach t in array array['items','groups','board_columns','board_views','item_files','automations'] loop
    adm := (t = 'automations');
    execute format('drop policy if exists %I on public.%I', t || '_all', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('drop policy if exists %I on public.%I', t || '_ins', t);
    execute format('drop policy if exists %I on public.%I', t || '_upd', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for select using (public.is_board_member(board_id))', t || '_sel', t);
    execute format('create policy %I on public.%I for insert with check (%s)', t || '_ins', t, case when adm then 'public.is_board_admin(board_id)' else 'public.can_edit_board(board_id)' end);
    execute format('create policy %I on public.%I for update using (%s) with check (%s)', t || '_upd', t, case when adm then 'public.is_board_admin(board_id)' else 'public.can_edit_board(board_id)' end, case when adm then 'public.is_board_admin(board_id)' else 'public.can_edit_board(board_id)' end);
    execute format('create policy %I on public.%I for delete using (%s)', t || '_del', t, case when adm then 'public.is_board_admin(board_id)' else 'public.can_edit_board(board_id)' end);
  end loop;
end $$;

drop policy if exists comments_insert on public.item_comments;
create policy comments_insert on public.item_comments for insert
  with check (author_id = auth.uid() and exists (select 1 from items i where i.id = item_comments.item_id and public.can_edit_board(i.board_id)));

drop policy if exists members_write on public.board_members;
create policy members_write on public.board_members for all
  using (public.is_board_admin(board_id)) with check (public.is_board_admin(board_id));

drop policy if exists boards_update on public.boards;
create policy boards_update on public.boards for update using (public.is_board_admin(id)) with check (public.is_board_admin(id));

drop function if exists public.add_board_member_by_email(uuid, text);
create or replace function public.add_board_member_by_email(p_board uuid, p_email text, p_role text default 'editor')
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not public.is_board_admin(p_board) then raise exception 'Solo un administrador del tablero puede invitar'; end if;
  if p_role not in ('viewer','editor','admin') then raise exception 'Rol no válido'; end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'No existe un usuario con ese correo. Pídele que cree su cuenta primero.'; end if;
  if exists (select 1 from boards where id = p_board and owner_id = v_user) then raise exception 'Esa persona ya es la dueña del tablero'; end if;
  insert into board_members (board_id, user_id, role) values (p_board, v_user, p_role)
  on conflict (board_id, user_id) do update set role = excluded.role;
end $$;
grant execute on function public.add_board_member_by_email(uuid, text, text) to authenticated;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.move_item_to_board(uuid,uuid,uuid,text)'::regprocedure);
  d := replace(d, 'is_board_member(src)', 'can_edit_board(src)');
  d := replace(d, 'is_board_member(p_board)', 'can_edit_board(p_board)');
  execute d;
end $$;

-- ===== RECORDATORIOS DE VENCIMIENTO =====
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.due_reminders (
  item_id uuid not null references public.items(id) on delete cascade,
  due_date date not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (item_id, due_date, kind)
);
alter table public.due_reminders enable row level security;

create or replace function public.send_due_reminders() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare today date := (now() at time zone 'America/Lima')::date; r record; k text; msg text; n int := 0; ins int;
begin
  for r in
    select i.id, i.assignee_id, i.due_date, i.name
    from items i
    where i.parent_id is null and i.assignee_id is not null and i.status <> 'hecho'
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
end $$;

select cron.unschedule('flowboard-due-reminders') where exists (select 1 from cron.job where jobname = 'flowboard-due-reminders');
select cron.schedule('flowboard-due-reminders', '0 13 * * *', $$select public.send_due_reminders()$$);
