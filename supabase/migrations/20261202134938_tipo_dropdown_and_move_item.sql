-- 1) Tipo pasa a menú desplegable con etiquetas
do $$
declare
  c record; pal text[] := array['#579bfc','#a25ddc','#00c875','#fdab3d','#ff158a','#66ccff','#cab641','#df2f4a'];
  labels jsonb; r record; ids jsonb; i int;
begin
  for c in select * from board_columns where field = 'tipo' loop
    labels := '[]'::jsonb; i := 0;
    for r in select distinct trim(x) as t from items it, unnest(string_to_array(coalesce(it.tipo,''), ',')) x
             where it.board_id = c.board_id and trim(x) <> '' loop
      labels := labels || jsonb_build_array(jsonb_build_object('id','l'||substr(md5(c.id::text||r.t),1,6),'label',r.t,'color',pal[(i % 8)+1]));
      i := i + 1;
    end loop;
    update board_columns set type='dropdown', field=null, settings=jsonb_build_object('labels', labels), width=180 where id = c.id;
    update items it set values = coalesce(it.values,'{}'::jsonb) || jsonb_build_object(c.id::text,
      (select coalesce(jsonb_agg('l'||substr(md5(c.id::text||trim(x)),1,6)), '[]'::jsonb) from unnest(string_to_array(it.tipo, ',')) x where trim(x) <> ''))
    where it.board_id = c.board_id and coalesce(trim(it.tipo),'') <> '';
  end loop;
end $$;

create or replace function public.seed_board_columns(b uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if exists (select 1 from board_columns where board_id = b) then return; end if;
  insert into board_columns(board_id, title, type, field, settings, position, width) values
   (b, 'Persona', 'person', 'assignee_id', '{}', 1, 110),
   (b, 'Estado', 'status', 'status', '{"labels":[{"id":"pendiente","label":"Sin empezar","color":"#c4c4c4"},{"id":"en_proceso","label":"En curso","color":"#fdab3d"},{"id":"bloqueado","label":"Bloqueado","color":"#df2f4a"},{"id":"hecho","label":"Listo","color":"#00c875"}]}', 2, 140),
   (b, 'Prioridad', 'status', 'priority', '{"labels":[{"id":"critica","label":"Crítica","color":"#333333"},{"id":"alta","label":"Alta","color":"#401694"},{"id":"media","label":"Media","color":"#5559df"},{"id":"baja","label":"Baja","color":"#579bfc"}]}', 3, 130),
   (b, 'Tipo', 'dropdown', null, '{"labels":[]}', 4, 180),
   (b, 'Cronograma', 'timeline', 'timeline', '{}', 5, 170),
   (b, 'Presupuesto', 'numbers', 'amount', '{}', 6, 120),
   (b, 'Notas', 'text', 'notes', '{}', 7, 220);
end $function$;

-- 2) Tablero "Tareas terminadas" por usuario
create or replace function public.get_or_create_done_board() returns uuid
language plpgsql security definer set search_path = public as $$
declare bid uuid;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select id into bid from boards where owner_id = auth.uid() and name = 'Tareas terminadas' order by created_at limit 1;
  if bid is null then
    insert into boards(name, owner_id, description) values ('Tareas terminadas', auth.uid(), 'Aquí llegan las tareas al pulsar el botón "¡Terminar tarea!"') returning id into bid;
  end if;
  return bid;
end $$;
grant execute on function public.get_or_create_done_board() to authenticated;

-- 3) Mover un elemento (y sus subelementos) a otro tablero conservando sus valores
create or replace function public.move_item_to_board(p_item uuid, p_board uuid, p_group uuid default null, p_status text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  it items%rowtype; src uuid; g uuid; sc board_columns%rowtype; tc board_columns%rowtype;
  cmap jsonb := '{}'::jsonb; merged jsonb; r items%rowtype; nv jsonb; kv record; pos int; srcname text;
begin
  select * into it from items where id = p_item;
  if not found then raise exception 'Elemento no encontrado'; end if;
  src := it.board_id;
  if not (is_board_member(src) or exists (select 1 from boards where id = src and owner_id = auth.uid())) then raise exception 'Sin acceso al tablero de origen'; end if;
  if not (is_board_member(p_board) or exists (select 1 from boards where id = p_board and owner_id = auth.uid())) then raise exception 'Sin acceso al tablero de destino'; end if;
  if src = p_board then return p_item; end if;

  select name into srcname from boards where id = src;
  g := p_group;
  if g is null then
    select id into g from groups where board_id = p_board and name = srcname order by position limit 1;
    if g is null then
      insert into groups(board_id, name, color, position)
      values (p_board, srcname, '#00c875', coalesce((select max(position) from groups where board_id = p_board), 0) + 1) returning id into g;
    end if;
  end if;

  -- columnas: localizar o crear equivalentes en el destino y fusionar etiquetas
  for sc in select * from board_columns where board_id = src loop
    select * into tc from board_columns where board_id = p_board
      and ((sc.field is not null and field = sc.field) or (sc.field is null and field is null and title = sc.title and type = sc.type)) limit 1;
    if not found then
      insert into board_columns(board_id, title, type, field, settings, position, width)
      values (p_board, sc.title, sc.type, sc.field, sc.settings, coalesce((select max(position) from board_columns where board_id = p_board), 0) + 1, sc.width) returning * into tc;
    elsif sc.type in ('status','dropdown') and sc.settings ? 'labels' then
      merged := coalesce(tc.settings->'labels','[]'::jsonb) || coalesce((
        select jsonb_agg(l) from jsonb_array_elements(sc.settings->'labels') l
        where not exists (select 1 from jsonb_array_elements(coalesce(tc.settings->'labels','[]'::jsonb)) t where t->>'id' = l->>'id')), '[]'::jsonb);
      update board_columns set settings = jsonb_set(coalesce(settings,'{}'::jsonb), '{labels}', merged) where id = tc.id;
    end if;
    cmap := cmap || jsonb_build_object(sc.id::text, tc.id::text);
  end loop;

  select coalesce(max(position), 0) + 1 into pos from items where group_id = g;
  for r in select * from items where id = p_item or parent_id = p_item loop
    nv := '{}'::jsonb;
    for kv in select key, value from jsonb_each(coalesce(r.values,'{}'::jsonb)) loop
      if cmap ? kv.key then nv := nv || jsonb_build_object(cmap->>kv.key, kv.value); end if;
    end loop;
    update items set board_id = p_board, group_id = g, values = nv,
      position = case when r.id = p_item then pos else r.position end,
      status = case when r.id = p_item and p_status is not null then p_status else r.status end,
      updated_by = auth.uid()
    where id = r.id;
  end loop;
  return p_item;
end $$;
grant execute on function public.move_item_to_board(uuid, uuid, uuid, text) to authenticated;
