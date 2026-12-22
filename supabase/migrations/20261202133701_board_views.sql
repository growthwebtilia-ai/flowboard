create table if not exists public.board_views (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  type text not null default 'table' check (type in ('table','kanban','doc')),
  config jsonb not null default '{}'::jsonb,
  position int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists board_views_board_idx on public.board_views(board_id, position);
alter table public.board_views enable row level security;
drop policy if exists board_views_all on public.board_views;
create policy board_views_all on public.board_views for all to authenticated
  using (public.is_board_member(board_id) or exists (select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()))
  with check (public.is_board_member(board_id) or exists (select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()));

create or replace function public.seed_board_views() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.board_views(board_id, name, type, position) values
    (new.id, 'Tabla principal', 'table', 1),
    (new.id, 'Kanban', 'kanban', 2);
  return new;
end $$;
drop trigger if exists boards_seed_views on public.boards;
create trigger boards_seed_views after insert on public.boards for each row execute function public.seed_board_views();

insert into public.board_views(board_id, name, type, position)
select b.id, 'Tabla principal', 'table', 1 from public.boards b where not exists (select 1 from public.board_views v where v.board_id = b.id);
insert into public.board_views(board_id, name, type, position)
select b.id, 'Kanban', 'kanban', 2 from public.boards b where not exists (select 1 from public.board_views v where v.board_id = b.id and v.type = 'kanban');

do $$ begin
  alter publication supabase_realtime add table public.board_views;
exception when duplicate_object then null; end $$;
