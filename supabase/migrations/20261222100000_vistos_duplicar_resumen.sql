-- 1) "Visto por": desde qué dispositivo se leyó cada actualización
alter table public.comment_marks add column if not exists device text;
do $$ begin
  alter publication supabase_realtime add table public.comment_marks;
exception when others then null; end $$;

-- 2) Duplicar una tarea (con sus subelementos). Respeta los permisos de quien la ejecuta.
create or replace function public.duplicate_item(p_item uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare src public.items; r public.items; s public.items; v_new uuid := gen_random_uuid();
begin
  select * into src from items where id = p_item;
  if src.id is null then raise exception 'No se encontró la tarea'; end if;
  r := jsonb_populate_record(src, jsonb_build_object('id', v_new, 'name', src.name || ' (copia)',
         'created_by', auth.uid(), 'created_at', now(), 'updated_at', now()));
  insert into items select (r).*;
  for s in select * from items where parent_id = p_item loop
    s := jsonb_populate_record(s, jsonb_build_object('id', gen_random_uuid(), 'parent_id', v_new,
           'created_by', auth.uid(), 'created_at', now(), 'updated_at', now()));
    insert into items select (s).*;
  end loop;
  return v_new;
end $$;
revoke execute on function public.duplicate_item(uuid) from public, anon;
grant execute on function public.duplicate_item(uuid) to authenticated;

-- 3) Duplicar un tablero: columnas, grupos, vistas y, si se pide, tareas SIN responsables
--    (así nadie recibe correos por la copia). Solo administradores y supervisores.
create or replace function public.duplicate_board(p_board uuid, p_items boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.boards; c public.board_columns; g public.groups; v public.board_views; i public.items;
  v_board uuid := gen_random_uuid(); v_new uuid; ids jsonb := '{}'; people text[] := '{}';
  k text; val text; txt text; vals jsonb;
begin
  if not (public.is_account_manager() and public.is_board_member(p_board)) then
    raise exception 'Solo un administrador o supervisor puede duplicar tableros';
  end if;
  select * into b from boards where id = p_board;
  b := jsonb_populate_record(b, jsonb_build_object('id', v_board, 'name', b.name || ' (copia)',
         'owner_id', auth.uid(), 'created_at', now(), 'archived_at', null, 'deleted_at', null));
  insert into boards select (b).*;
  -- se quitan las columnas y vistas creadas por defecto
  delete from board_columns where board_id = v_board;
  delete from board_views where board_id = v_board;

  for c in select * from board_columns where board_id = p_board order by position loop
    v_new := gen_random_uuid();
    ids := ids || jsonb_build_object(c.id::text, v_new::text);
    if c.type = 'people' then people := people || c.id::text; end if;
    c := jsonb_populate_record(c, jsonb_build_object('id', v_new, 'board_id', v_board));
    insert into board_columns select (c).*;
  end loop;
  -- botones u otras columnas que apuntan a columnas del tablero original
  for c in select * from board_columns where board_id = v_board loop
    txt := c.settings::text;
    for k, val in select * from jsonb_each_text(ids) loop txt := replace(txt, k, val); end loop;
    update board_columns set settings = txt::jsonb where id = c.id;
  end loop;

  for v in select * from board_views where board_id = p_board loop
    txt := v.config::text;
    for k, val in select * from jsonb_each_text(ids) loop txt := replace(txt, k, val); end loop;
    v := jsonb_populate_record(v, jsonb_build_object('id', gen_random_uuid(), 'board_id', v_board,
           'config', txt::jsonb, 'created_by', auth.uid(), 'created_at', now()));
    insert into board_views select (v).*;
  end loop;

  for g in select * from groups where board_id = p_board order by position loop
    v_new := gen_random_uuid();
    ids := ids || jsonb_build_object(g.id::text, v_new::text);
    g := jsonb_populate_record(g, jsonb_build_object('id', v_new, 'board_id', v_board));
    insert into groups select (g).*;
  end loop;

  if p_items then
    -- primero las tareas, luego sus subelementos
    for i in select * from items where board_id = p_board order by (parent_id is not null), position loop
      v_new := gen_random_uuid();
      ids := ids || jsonb_build_object(i.id::text, v_new::text);
      vals := '{}';
      for k, val in select key, value from jsonb_each(i.values) loop
        if not (k = any(people)) then
          vals := vals || jsonb_build_object(coalesce(ids ->> k, k), val::jsonb);
        end if;
      end loop;
      i := jsonb_populate_record(i, jsonb_build_object('id', v_new, 'board_id', v_board,
             'group_id', ids ->> i.group_id::text, 'parent_id', ids ->> i.parent_id::text,
             'assignee_id', null, 'values', vals, 'created_by', auth.uid(),
             'created_at', now(), 'updated_at', now()));
      insert into items select (i).*;
    end loop;
  end if;
  return v_board;
end $$;
revoke execute on function public.duplicate_board(uuid, boolean) from public, anon;
grant execute on function public.duplicate_board(uuid, boolean) to authenticated;

-- 4) Resumen diario (se activa aparte, con supabase/activar_resumen_diario.sql)
alter table public.notification_events drop constraint if exists notification_events_type_check;
alter table public.notification_events add constraint notification_events_type_check
  check (type in ('assigned','comment','status_changed','due_soon','mention','daily_summary'));

create or replace function public.send_daily_summary(p_only_email text default null)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  today date := (now() at time zone 'America/Lima')::date;
  r record; v_url text; v_payload jsonb; n int := 0;
begin
  select value into v_url from app_settings where key = 'n8n_webhook_url';
  for r in
    select p.email, count(*) as total,
      string_agg(case when i.due_date < today then 'ATRASADA (' || to_char(i.due_date, 'DD/MM') || ')' else 'HOY' end
        || ' · ' || i.name || ' — ' || b.name, E'\n' order by i.due_date, b.name, i.name) as lista
    from items i
    join boards b on b.id = i.board_id and b.archived_at is null and b.deleted_at is null
    join profiles p on p.id = i.assignee_id
    where i.status <> 'hecho' and i.due_date <= today
      and (p_only_email is null or lower(p.email) = lower(p_only_email))
    group by p.email
  loop
    v_payload := jsonb_build_object('type', 'daily_summary', 'to', r.email, 'actor', 'Flowboard',
      'item', 'Tus tareas de hoy (' || r.total || ')', 'board', 'Resumen diario', 'detail', r.lista);
    insert into notification_events (type, recipient_email, payload) values ('daily_summary', r.email, v_payload);
    if v_url is not null and v_url <> '' then
      begin
        perform net.http_post(url := v_url, body := v_payload, headers := '{"Content-Type":"application/json"}'::jsonb);
      exception when others then null;
      end;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_daily_summary(text) from public, anon, authenticated;
