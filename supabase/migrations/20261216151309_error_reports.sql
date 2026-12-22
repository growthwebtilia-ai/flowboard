create table if not exists public.error_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  kind text not null default 'auto' check (kind in ('auto','manual')),
  message text not null check (char_length(message) <= 2000),
  stack text check (char_length(stack) <= 2000),
  url text check (char_length(url) <= 300),
  ua text check (char_length(ua) <= 300),
  note text check (char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists error_reports_created_idx on public.error_reports(created_at desc);
alter table public.error_reports enable row level security;
create policy error_reports_insert on public.error_reports for insert to authenticated with check (user_id = (select auth.uid()));
create policy error_reports_select on public.error_reports for select to authenticated using ((select public.account_role()) = 'admin');
create policy error_reports_delete on public.error_reports for delete to authenticated using ((select public.account_role()) = 'admin');
revoke all on public.error_reports from anon;
grant select, insert, delete on public.error_reports to authenticated;
