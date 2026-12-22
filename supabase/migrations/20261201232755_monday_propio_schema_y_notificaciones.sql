create extension if not exists pg_net with schema extensions;

-- Perfiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Tableros
create table public.boards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.board_members (
  board_id uuid references public.boards(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (board_id, user_id)
);
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  position int not null default 0
);
create table public.items (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  name text not null,
  status text not null default 'pendiente' check (status in ('pendiente','en_proceso','bloqueado','hecho')),
  assignee_id uuid references public.profiles(id),
  due_date date,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.item_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.items (board_id);
create index on public.items (assignee_id);
create index on public.item_comments (item_id);

-- Configuración (URL del webhook de n8n) y bandeja de eventos
create table public.app_settings (key text primary key, value text);
create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('assigned','comment','status_changed')),
  item_id uuid references public.items(id) on delete cascade,
  recipient_email text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Helper de pertenencia
create or replace function public.is_board_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from boards where id = b and owner_id = auth.uid())
      or exists (select 1 from board_members where board_id = b and user_id = auth.uid());
$$;

-- Notificación: registra el evento y avisa a n8n
create or replace function public.notify_event(p_type text, p_item uuid, p_recipient uuid, p_actor uuid, p_detail text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text; v_actor_name text; v_item_name text; v_board text; v_payload jsonb; v_url text;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then return; end if;
  select email into v_email from profiles where id = p_recipient;
  if v_email is null then return; end if;
  select coalesce(full_name, email) into v_actor_name from profiles where id = p_actor;
  select i.name, b.name into v_item_name, v_board
    from items i join boards b on b.id = i.board_id where i.id = p_item;
  v_payload := jsonb_build_object('type', p_type, 'to', v_email, 'actor', v_actor_name,
    'item', v_item_name, 'board', v_board, 'detail', p_detail);
  insert into notification_events (type, item_id, recipient_email, payload)
    values (p_type, p_item, v_email, v_payload);
  select value into v_url from app_settings where key = 'n8n_webhook_url';
  if v_url is not null and v_url <> '' then
    begin
      perform net.http_post(url := v_url, body := v_payload,
        headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null; -- un fallo de correo nunca bloquea la tarea
    end;
  end if;
end $$;

create or replace function public.trg_items_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_event('assigned', new.id, new.assignee_id, auth.uid(), new.name);
  else
    new.updated_at := now();
    if new.assignee_id is distinct from old.assignee_id then
      perform notify_event('assigned', new.id, new.assignee_id, auth.uid(), new.name);
    end if;
    if new.status is distinct from old.status then
      perform notify_event('status_changed', new.id, new.created_by, auth.uid(), old.status || ' → ' || new.status);
      if new.assignee_id is distinct from new.created_by then
        perform notify_event('status_changed', new.id, new.assignee_id, auth.uid(), old.status || ' → ' || new.status);
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger items_notify_ins after insert on public.items
  for each row execute function public.trg_items_notify();
create trigger items_notify_upd before update on public.items
  for each row execute function public.trg_items_notify();

create or replace function public.trg_comments_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_assignee uuid; v_creator uuid;
begin
  select assignee_id, created_by into v_assignee, v_creator from items where id = new.item_id;
  perform notify_event('comment', new.item_id, v_assignee, new.author_id, new.body);
  if v_creator is distinct from v_assignee then
    perform notify_event('comment', new.item_id, v_creator, new.author_id, new.body);
  end if;
  return new;
end $$;
create trigger comments_notify after insert on public.item_comments
  for each row execute function public.trg_comments_notify();

-- RLS
alter table public.profiles enable row level security;
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.groups enable row level security;
alter table public.items enable row level security;
alter table public.item_comments enable row level security;
alter table public.app_settings enable row level security;
alter table public.notification_events enable row level security;

create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid());

create policy boards_select on public.boards for select to authenticated using (public.is_board_member(id));
create policy boards_insert on public.boards for insert to authenticated with check (owner_id = auth.uid());
create policy boards_update on public.boards for update to authenticated using (owner_id = auth.uid());
create policy boards_delete on public.boards for delete to authenticated using (owner_id = auth.uid());

create policy members_select on public.board_members for select to authenticated using (public.is_board_member(board_id));
create policy members_write on public.board_members for all to authenticated
  using (exists (select 1 from boards where id = board_id and owner_id = auth.uid()))
  with check (exists (select 1 from boards where id = board_id and owner_id = auth.uid()));

create policy groups_all on public.groups for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));
create policy items_all on public.items for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));
create policy comments_select on public.item_comments for select to authenticated
  using (exists (select 1 from items i where i.id = item_id and public.is_board_member(i.board_id)));
create policy comments_insert on public.item_comments for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from items i where i.id = item_id and public.is_board_member(i.board_id)));
-- app_settings y notification_events: sin políticas = solo service role
