create table if not exists public.comment_marks (
  user_id uuid not null references auth.users(id) on delete cascade,
  comment_id uuid not null references public.item_comments(id) on delete cascade,
  kind text not null check (kind in ('read','like','fav')),
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id, kind)
);
create index if not exists comment_marks_comment_idx on public.comment_marks(comment_id);
alter table public.comment_marks enable row level security;
create policy comment_marks_select on public.comment_marks for select to authenticated using (user_id = (select auth.uid()));
create policy comment_marks_insert on public.comment_marks for insert to authenticated with check (user_id = (select auth.uid()));
create policy comment_marks_delete on public.comment_marks for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.comment_marks from anon;
grant select, insert, delete on public.comment_marks to authenticated;
