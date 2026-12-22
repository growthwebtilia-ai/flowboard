alter table public.items
  add column priority text not null default 'media' check (priority in ('baja','media','alta','critica')),
  add column notes text,
  add column amount numeric,
  add column start_date date,
  add column position int not null default 0;

alter table public.groups add column color text not null default '#579bfc';
alter table public.boards add column description text;

create or replace function public.add_board_member_by_email(p_board uuid, p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not exists (select 1 from boards where id = p_board and owner_id = auth.uid()) then
    raise exception 'Solo el dueño del tablero puede invitar';
  end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No existe un usuario con ese correo. Pídele que cree su cuenta primero.';
  end if;
  insert into board_members (board_id, user_id) values (p_board, v_user) on conflict do nothing;
end $$;
revoke all on function public.add_board_member_by_email(uuid, text) from public, anon;
grant execute on function public.add_board_member_by_email(uuid, text) to authenticated;

create policy comments_delete_own on public.item_comments for delete to authenticated using (author_id = auth.uid());

alter publication supabase_realtime add table public.items, public.item_comments, public.groups, public.boards;
