create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Claude',
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.api_tokens enable row level security;
create policy api_tokens_select on public.api_tokens for select to authenticated using (user_id = auth.uid());
create policy api_tokens_delete on public.api_tokens for delete to authenticated using (user_id = auth.uid());

create or replace function public.create_api_token(p_name text default 'Claude')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  t := 'fb_' || encode(gen_random_bytes(24), 'hex');
  insert into api_tokens(user_id, name, token_hash) values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Claude'), encode(digest(t, 'sha256'), 'hex'));
  return t;
end $$;
revoke all on function public.create_api_token(text) from public, anon;
grant execute on function public.create_api_token(text) to authenticated;

create or replace function public.mcp_user_from_token(p_hash text)
returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  update api_tokens set last_used_at = now() where token_hash = p_hash returning user_id into u;
  return u;
end $$;

create or replace function public.mcp_is_member(p_user uuid, p_board uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from boards where id = p_board and owner_id = p_user)
      or exists (select 1 from board_members where board_id = p_board and user_id = p_user);
$$;

create or replace function public.mcp_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

create or replace function public.mcp_norm_status(v text) returns text language sql immutable as $$
  select case
    when lower(v) in ('pendiente','sin empezar','not started') then 'pendiente'
    when lower(v) in ('en_proceso','en proceso','en curso','working on it') then 'en_proceso'
    when lower(v) in ('bloqueado','stuck') then 'bloqueado'
    when lower(v) in ('hecho','listo','done') then 'hecho'
    else null end;
$$;
create or replace function public.mcp_norm_priority(v text) returns text language sql immutable as $$
  select case
    when lower(v) in ('critica','crítica','critical') then 'critica'
    when lower(v) in ('alta','high') then 'alta'
    when lower(v) in ('media','medium') then 'media'
    when lower(v) in ('baja','low') then 'baja'
    else null end;
$$;

create or replace function public.mcp_resolve_person(p_board uuid, p_who text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare r uuid;
begin
  select pr.id into r from profiles pr
   where (pr.id in (select owner_id from boards where id = p_board) or pr.id in (select user_id from board_members where board_id = p_board))
     and (lower(pr.email) = lower(p_who) or lower(pr.full_name) = lower(p_who) or pr.id::text = p_who)
   limit 1;
  if r is null then
    select pr.id into r from profiles pr
     where (pr.id in (select owner_id from boards where id = p_board) or pr.id in (select user_id from board_members where board_id = p_board))
       and (lower(pr.full_name) like '%' || lower(p_who) || '%' or lower(pr.email) like lower(p_who) || '%')
     limit 1;
  end if;
  if r is null then raise exception 'No encuentro a "%" entre los miembros del tablero', p_who; end if;
  return r;
end $$;

create or replace function public.mcp_list_boards(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'description', b.description,
      'items', (select count(*) from items i where i.board_id = b.id and i.parent_id is null)) order by b.created_at)
    from boards b where mcp_is_member(p_user, b.id)), '[]'::jsonb);
end $$;

create or replace function public.mcp_get_board(p_user uuid, p_board uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if not mcp_is_member(p_user, p_board) then raise exception 'No tienes acceso a ese tablero'; end if;
  select jsonb_build_object(
    'id', b.id, 'name', b.name,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.full_name, 'email', pr.email)), '[]'::jsonb)
        from profiles pr where pr.id = b.owner_id or pr.id in (select user_id from board_members where board_id = b.id)),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
        'items', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', i.id, 'name', i.name, 'status', i.status, 'priority', i.priority, 'tipo', i.tipo,
            'assignee', (select coalesce(full_name, email) from profiles where id = i.assignee_id),
            'start_date', i.start_date, 'due_date', i.due_date, 'notes', i.notes, 'amount', i.amount,
            'subitems', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'status', s.status,
                 'assignee', (select coalesce(full_name, email) from profiles where id = s.assignee_id)) order by s.position), '[]'::jsonb)
               from items s where s.parent_id = i.id)
          ) order by i.position), '[]'::jsonb)
          from items i where i.group_id = g.id and i.parent_id is null)
      ) order by g.position), '[]'::jsonb) from groups g where g.board_id = b.id)
  ) into res from boards b where b.id = p_board;
  return res;
end $$;

create or replace function public.mcp_create_item(p_user uuid, p_board uuid, p_group text, p_name text, p_parent uuid default null, p_fields jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare g uuid; it items; pos int; asg uuid;
begin
  if not mcp_is_member(p_user, p_board) then raise exception 'No tienes acceso a ese tablero'; end if;
  perform mcp_as(p_user);
  if p_parent is not null then
    select group_id into g from items where id = p_parent and board_id = p_board;
    if g is null then raise exception 'El elemento padre no existe en este tablero'; end if;
  elsif p_group is not null and p_group ~* '^[0-9a-f-]{36}$' then
    select id into g from groups where id = p_group::uuid and board_id = p_board;
  elsif p_group is not null then
    select id into g from groups where board_id = p_board and lower(name) = lower(p_group) limit 1;
  end if;
  if g is null then select id into g from groups where board_id = p_board order by position limit 1; end if;
  if g is null then
    insert into groups(board_id, name, position) values (p_board, coalesce(p_group, 'Por hacer'), 1) returning id into g;
  end if;
  select coalesce(max(position), 0) + 1 into pos from items where group_id = g;
  if p_fields ? 'assignee' and p_fields->>'assignee' is not null then asg := mcp_resolve_person(p_board, p_fields->>'assignee'); end if;
  insert into items(board_id, group_id, parent_id, name, position, created_by, assignee_id, status, priority, tipo, start_date, due_date, notes, amount)
  values (p_board, g, p_parent, p_name, pos, p_user, asg,
    coalesce(mcp_norm_status(p_fields->>'status'), 'pendiente'),
    coalesce(mcp_norm_priority(p_fields->>'priority'), 'media'),
    p_fields->>'tipo', nullif(p_fields->>'start_date','')::date, nullif(p_fields->>'due_date','')::date,
    p_fields->>'notes', nullif(p_fields->>'amount','')::numeric)
  returning * into it;
  return jsonb_build_object('id', it.id, 'name', it.name, 'status', it.status, 'priority', it.priority);
end $$;

create or replace function public.mcp_update_item(p_user uuid, p_item uuid, p_fields jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it items; asg uuid; st text; pr text;
begin
  select * into it from items where id = p_item;
  if it.id is null or not mcp_is_member(p_user, it.board_id) then raise exception 'Elemento no encontrado o sin acceso'; end if;
  perform mcp_as(p_user);
  asg := it.assignee_id;
  if p_fields ? 'assignee' then
    asg := case when p_fields->>'assignee' is null or lower(p_fields->>'assignee') in ('', 'ninguno', 'null') then null
                else mcp_resolve_person(it.board_id, p_fields->>'assignee') end;
  end if;
  st := it.status;
  if p_fields ? 'status' then st := mcp_norm_status(p_fields->>'status'); if st is null then raise exception 'Estado no válido: usa Sin empezar, En curso, Bloqueado o Listo'; end if; end if;
  pr := it.priority;
  if p_fields ? 'priority' then pr := mcp_norm_priority(p_fields->>'priority'); if pr is null then raise exception 'Prioridad no válida: usa Crítica, Alta, Media o Baja'; end if; end if;
  update items set
    name = coalesce(p_fields->>'name', name),
    status = st, priority = pr, assignee_id = asg,
    tipo = case when p_fields ? 'tipo' then p_fields->>'tipo' else tipo end,
    notes = case when p_fields ? 'notes' then p_fields->>'notes' else notes end,
    start_date = case when p_fields ? 'start_date' then nullif(p_fields->>'start_date','')::date else start_date end,
    due_date = case when p_fields ? 'due_date' then nullif(p_fields->>'due_date','')::date else due_date end,
    amount = case when p_fields ? 'amount' then nullif(p_fields->>'amount','')::numeric else amount end
  where id = p_item returning * into it;
  return jsonb_build_object('id', it.id, 'name', it.name, 'status', it.status, 'priority', it.priority,
    'assignee', (select coalesce(full_name, email) from profiles where id = it.assignee_id));
end $$;

create or replace function public.mcp_add_comment(p_user uuid, p_item uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it items; body text := p_body; m record; cid uuid;
begin
  select * into it from items where id = p_item;
  if it.id is null or not mcp_is_member(p_user, it.board_id) then raise exception 'Elemento no encontrado o sin acceso'; end if;
  perform mcp_as(p_user);
  for m in select pr.id, coalesce(pr.full_name, pr.email) as nm from profiles pr
           where pr.id = (select owner_id from boards where id = it.board_id)
              or pr.id in (select user_id from board_members where board_id = it.board_id)
           order by length(coalesce(pr.full_name, pr.email)) desc loop
    body := replace(body, '@' || m.nm, '@[' || m.nm || '|' || m.id || ']');
  end loop;
  insert into item_comments(item_id, author_id, body) values (p_item, p_user, body) returning id into cid;
  return jsonb_build_object('id', cid, 'ok', true);
end $$;

create or replace function public.mcp_create_group(p_user uuid, p_board uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare gid uuid; pos int;
begin
  if not mcp_is_member(p_user, p_board) then raise exception 'No tienes acceso a ese tablero'; end if;
  select coalesce(max(position), 0) + 1 into pos from groups where board_id = p_board;
  insert into groups(board_id, name, position) values (p_board, p_name, pos) returning id into gid;
  return jsonb_build_object('id', gid, 'name', p_name);
end $$;

create or replace function public.mcp_search_items(p_user uuid, p_q text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'board', b.name, 'board_id', b.id,
      'status', i.status, 'assignee', (select coalesce(full_name, email) from profiles where id = i.assignee_id), 'due_date', i.due_date))
    from (select * from items where name ilike '%' || p_q || '%' order by updated_at desc limit 25) i
    join boards b on b.id = i.board_id where mcp_is_member(p_user, b.id)), '[]'::jsonb);
end $$;

revoke all on function public.mcp_user_from_token(text), public.mcp_list_boards(uuid), public.mcp_get_board(uuid,uuid),
  public.mcp_create_item(uuid,uuid,text,text,uuid,jsonb), public.mcp_update_item(uuid,uuid,jsonb),
  public.mcp_add_comment(uuid,uuid,text), public.mcp_create_group(uuid,uuid,text), public.mcp_search_items(uuid,text),
  public.mcp_is_member(uuid,uuid), public.mcp_as(uuid), public.mcp_resolve_person(uuid,text) from public, anon, authenticated;
grant execute on function public.mcp_user_from_token(text), public.mcp_list_boards(uuid), public.mcp_get_board(uuid,uuid),
  public.mcp_create_item(uuid,uuid,text,text,uuid,jsonb), public.mcp_update_item(uuid,uuid,jsonb),
  public.mcp_add_comment(uuid,uuid,text), public.mcp_create_group(uuid,uuid,text), public.mcp_search_items(uuid,text) to service_role;
