alter table public.items
  add column if not exists parent_id uuid references public.items(id) on delete cascade,
  add column if not exists tipo text,
  add column if not exists extra jsonb not null default '{}'::jsonb;
create index if not exists items_parent_idx on public.items(parent_id);
