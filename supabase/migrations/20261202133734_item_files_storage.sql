insert into storage.buckets (id, name, public, file_size_limit) values ('item-files','item-files', false, 26214400) on conflict (id) do nothing;

create table if not exists public.item_files (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  path text not null,
  size bigint,
  mime text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists item_files_item_idx on public.item_files(item_id);
alter table public.item_files enable row level security;
drop policy if exists item_files_all on public.item_files;
create policy item_files_all on public.item_files for all to authenticated
  using (public.is_board_member(board_id) or exists (select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()))
  with check (public.is_board_member(board_id) or exists (select 1 from public.boards b where b.id = board_id and b.owner_id = auth.uid()));

drop policy if exists item_files_storage_rw on storage.objects;
create policy item_files_storage_rw on storage.objects for all to authenticated
  using (bucket_id = 'item-files' and (public.is_board_member(((storage.foldername(name))[1])::uuid) or exists (select 1 from public.boards b where b.id = ((storage.foldername(name))[1])::uuid and b.owner_id = auth.uid())))
  with check (bucket_id = 'item-files' and (public.is_board_member(((storage.foldername(name))[1])::uuid) or exists (select 1 from public.boards b where b.id = ((storage.foldername(name))[1])::uuid and b.owner_id = auth.uid())));
