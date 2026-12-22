drop policy if exists boards_select on public.boards;
create policy boards_select on public.boards for select to authenticated
  using (owner_id = auth.uid() or public.is_board_member(id));
