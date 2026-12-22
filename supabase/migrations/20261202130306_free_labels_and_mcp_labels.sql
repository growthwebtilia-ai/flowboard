alter table public.items drop constraint if exists items_priority_check;
alter table public.items drop constraint if exists items_status_check;

create or replace function public.mcp_create_item(p_user uuid, p_board uuid, p_group text, p_name text, p_parent uuid default null, p_fields jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare g uuid; it items; pos int; asg uuid; st text; pr text;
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
  st := coalesce(mcp_label_id(p_board,'status',p_fields->>'status'), mcp_norm_status(p_fields->>'status'), 'pendiente');
  pr := coalesce(mcp_label_id(p_board,'priority',p_fields->>'priority'), mcp_norm_priority(p_fields->>'priority'), 'media');
  insert into items(board_id, group_id, parent_id, name, position, created_by, assignee_id, status, priority, tipo, start_date, due_date, notes, amount)
  values (p_board, g, p_parent, p_name, pos, p_user, asg, st, pr,
    p_fields->>'tipo', nullif(p_fields->>'start_date','')::date, nullif(p_fields->>'due_date','')::date,
    p_fields->>'notes', nullif(p_fields->>'amount','')::numeric)
  returning * into it;
  return jsonb_build_object('id', it.id, 'name', it.name, 'status', label_name(p_board,'status',it.status), 'priority', label_name(p_board,'priority',it.priority));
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
  if p_fields ? 'status' then
    st := coalesce(mcp_label_id(it.board_id,'status',p_fields->>'status'), mcp_norm_status(p_fields->>'status'));
    if st is null then raise exception 'Estado no válido. Etiquetas disponibles: %', (select string_agg(l->>'label', ', ') from board_columns c, jsonb_array_elements(c.settings->'labels') l where c.board_id = it.board_id and c.field = 'status'); end if;
  end if;
  pr := it.priority;
  if p_fields ? 'priority' then
    pr := coalesce(mcp_label_id(it.board_id,'priority',p_fields->>'priority'), mcp_norm_priority(p_fields->>'priority'));
    if pr is null then raise exception 'Prioridad no válida. Etiquetas disponibles: %', (select string_agg(l->>'label', ', ') from board_columns c, jsonb_array_elements(c.settings->'labels') l where c.board_id = it.board_id and c.field = 'priority'); end if;
  end if;
  update items set
    name = coalesce(p_fields->>'name', name),
    status = st, priority = pr, assignee_id = asg,
    tipo = case when p_fields ? 'tipo' then p_fields->>'tipo' else tipo end,
    notes = case when p_fields ? 'notes' then p_fields->>'notes' else notes end,
    start_date = case when p_fields ? 'start_date' then nullif(p_fields->>'start_date','')::date else start_date end,
    due_date = case when p_fields ? 'due_date' then nullif(p_fields->>'due_date','')::date else due_date end,
    amount = case when p_fields ? 'amount' then nullif(p_fields->>'amount','')::numeric else amount end
  where id = p_item returning * into it;
  return jsonb_build_object('id', it.id, 'name', it.name, 'status', label_name(it.board_id,'status',it.status), 'priority', label_name(it.board_id,'priority',it.priority),
    'assignee', (select coalesce(full_name, email) from profiles where id = it.assignee_id));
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
    'estados_disponibles', (select coalesce(jsonb_agg(l->>'label'), '[]'::jsonb) from board_columns c, jsonb_array_elements(c.settings->'labels') l where c.board_id = b.id and c.field = 'status'),
    'prioridades_disponibles', (select coalesce(jsonb_agg(l->>'label'), '[]'::jsonb) from board_columns c, jsonb_array_elements(c.settings->'labels') l where c.board_id = b.id and c.field = 'priority'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
        'items', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', i.id, 'name', i.name, 'status', label_name(b.id,'status',i.status), 'priority', label_name(b.id,'priority',i.priority), 'tipo', i.tipo,
            'assignee', (select coalesce(full_name, email) from profiles where id = i.assignee_id),
            'start_date', i.start_date, 'due_date', i.due_date, 'notes', i.notes, 'amount', i.amount,
            'subitems', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'status', label_name(b.id,'status',s.status),
                 'assignee', (select coalesce(full_name, email) from profiles where id = s.assignee_id)) order by s.position), '[]'::jsonb)
               from items s where s.parent_id = i.id)
          ) order by i.position), '[]'::jsonb)
          from items i where i.group_id = g.id and i.parent_id is null)
      ) order by g.position), '[]'::jsonb) from groups g where g.board_id = b.id)
  ) into res from boards b where b.id = p_board;
  return res;
end $$;
