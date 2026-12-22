create or replace function public.is_account_manager()
returns boolean language sql stable security definer set search_path to 'public' as
$$ select coalesce((select account_role in ('admin','supervisor') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.board_role(b uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select case
    when (select account_role from profiles where id = auth.uid()) = 'viewer' then
      case when exists (select 1 from boards where id = b and owner_id = auth.uid())
             or exists (select 1 from board_members where board_id = b and user_id = auth.uid())
           then 'viewer' else null end
    when exists (select 1 from boards where id = b and owner_id = auth.uid()) then 'admin'
    when public.is_account_manager() and exists (select 1 from boards where id = b) then 'admin'
    else (select role from board_members where board_id = b and user_id = auth.uid())
  end;
$$;

create or replace function public.is_board_member(b uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from boards where id = b and owner_id = auth.uid())
      or exists (select 1 from board_members where board_id = b and user_id = auth.uid())
      or (public.is_account_manager() and exists (select 1 from boards where id = b));
$$;

revoke execute on function public.is_account_manager() from public, anon;
grant execute on function public.is_account_manager() to authenticated;

-- boards: crear/borrar solo admin/supervisor; ver: dueño, miembro o gestor
drop policy if exists boards_insert on public.boards;
create policy boards_insert on public.boards for insert to authenticated
  with check (owner_id = auth.uid() and public.is_account_manager());
drop policy if exists boards_delete on public.boards;
create policy boards_delete on public.boards for delete to authenticated
  using (public.is_account_manager() and (owner_id = auth.uid() or public.is_board_admin(id)));
drop policy if exists boards_select on public.boards;
create policy boards_select on public.boards for select to authenticated
  using (owner_id = auth.uid() or public.is_board_member(id));

-- estructura (columnas y vistas): crear/borrar solo gestores
drop policy if exists board_columns_ins on public.board_columns;
create policy board_columns_ins on public.board_columns for insert to authenticated
  with check (public.can_edit_board(board_id) and public.is_account_manager());
drop policy if exists board_columns_del on public.board_columns;
create policy board_columns_del on public.board_columns for delete to authenticated
  using (public.can_edit_board(board_id) and public.is_account_manager());
drop policy if exists board_views_ins on public.board_views;
create policy board_views_ins on public.board_views for insert to authenticated
  with check (public.can_edit_board(board_id) and public.is_account_manager());
drop policy if exists board_views_del on public.board_views;
create policy board_views_del on public.board_views for delete to authenticated
  using (public.can_edit_board(board_id) and public.is_account_manager());
drop policy if exists groups_del on public.groups;
create policy groups_del on public.groups for delete to authenticated
  using (public.can_edit_board(board_id) and public.is_account_manager());
