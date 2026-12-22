create table if not exists public.board_columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null,
  type text not null,
  field text,
  settings jsonb not null default '{}'::jsonb,
  position int not null default 0,
  width int not null default 140,
  created_at timestamptz not null default now()
);
create index if not exists board_columns_board_idx on public.board_columns(board_id, position);
alter table public.board_columns enable row level security;
drop policy if exists board_columns_all on public.board_columns;
create policy board_columns_all on public.board_columns for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));

alter table public.items add column if not exists values jsonb not null default '{}'::jsonb;
alter table public.items add column if not exists updated_by uuid;

create or replace function public.seed_board_columns(b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from board_columns where board_id = b) then return; end if;
  insert into board_columns(board_id, title, type, field, settings, position, width) values
   (b, 'Persona', 'person', 'assignee_id', '{}', 1, 110),
   (b, 'Estado', 'status', 'status', '{"labels":[{"id":"pendiente","label":"Sin empezar","color":"#c4c4c4"},{"id":"en_proceso","label":"En curso","color":"#fdab3d"},{"id":"bloqueado","label":"Bloqueado","color":"#df2f4a"},{"id":"hecho","label":"Listo","color":"#00c875"}]}', 2, 140),
   (b, 'Prioridad', 'status', 'priority', '{"labels":[{"id":"critica","label":"Crítica","color":"#333333"},{"id":"alta","label":"Alta","color":"#401694"},{"id":"media","label":"Media","color":"#5559df"},{"id":"baja","label":"Baja","color":"#579bfc"}]}', 3, 130),
   (b, 'Tipo', 'text', 'tipo', '{}', 4, 130),
   (b, 'Cronograma', 'timeline', 'timeline', '{}', 5, 170),
   (b, 'Presupuesto', 'numbers', 'amount', '{}', 6, 120),
   (b, 'Notas', 'text', 'notes', '{}', 7, 220);
end $$;

create or replace function public.trg_boards_seed() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform seed_board_columns(new.id); return new; end $$;
drop trigger if exists boards_seed_columns on public.boards;
create trigger boards_seed_columns after insert on public.boards for each row execute function public.trg_boards_seed();

do $$ declare r record; begin for r in select id from boards loop perform seed_board_columns(r.id); end loop; end $$;

create or replace function public.label_name(p_board uuid, p_field text, p_id text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select l->>'label' from board_columns c, jsonb_array_elements(c.settings->'labels') l
                   where c.board_id = p_board and c.field = p_field and l->>'id' = p_id limit 1), p_id);
$$;

create or replace function public.trg_items_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    perform notify_event('assigned', new.id, new.assignee_id, auth.uid(), new.name);
  else
    new.updated_at := now();
    new.updated_by := auth.uid();
    if new.assignee_id is distinct from old.assignee_id then
      perform notify_event('assigned', new.id, new.assignee_id, auth.uid(), new.name);
    end if;
    if new.status is distinct from old.status then
      perform notify_event('status_changed', new.id, new.created_by, auth.uid(), label_name(new.board_id,'status',old.status) || ' → ' || label_name(new.board_id,'status',new.status));
      if new.assignee_id is distinct from new.created_by then
        perform notify_event('status_changed', new.id, new.assignee_id, auth.uid(), label_name(new.board_id,'status',old.status) || ' → ' || label_name(new.board_id,'status',new.status));
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.mcp_label_id(p_board uuid, p_field text, p_v text) returns text
language sql stable security definer set search_path = public as $$
  select l->>'id' from board_columns c, jsonb_array_elements(c.settings->'labels') l
  where c.board_id = p_board and c.field = p_field and (lower(l->>'label') = lower(p_v) or l->>'id' = p_v) limit 1;
$$;

do $$ begin
  begin alter publication supabase_realtime add table public.board_columns; exception when others then null; end;
end $$;
