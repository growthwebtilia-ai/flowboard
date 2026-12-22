alter table public.profiles add column if not exists presence text not null default 'active';
alter table public.profiles drop constraint if exists profiles_presence_check;
alter table public.profiles add constraint profiles_presence_check check (presence in ('active','away','dnd'));
alter table public.boards add column if not exists archived_at timestamptz;
alter table public.boards add column if not exists deleted_at timestamptz;

create or replace function public.notify_event(p_type text, p_item uuid, p_recipient uuid, p_actor uuid, p_detail text)
 returns void language plpgsql security definer set search_path to 'public','extensions'
as $function$
declare v_email text; v_presence text; v_actor_name text; v_item_name text; v_board text; v_payload jsonb; v_url text;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then return; end if;
  select email, presence into v_email, v_presence from profiles where id = p_recipient;
  if v_email is null then return; end if;
  select coalesce(full_name, email) into v_actor_name from profiles where id = p_actor;
  select i.name, b.name into v_item_name, v_board from items i join boards b on b.id = i.board_id where i.id = p_item;
  v_payload := jsonb_build_object('type', p_type, 'to', v_email, 'actor', v_actor_name,
    'item', v_item_name, 'board', v_board, 'detail', p_detail, 'item_id', p_item);
  insert into notification_events (type, item_id, recipient_email, payload) values (p_type, p_item, v_email, v_payload);
  -- No molestar: el aviso queda en la campanita pero no se envía correo
  if v_presence = 'dnd' then return; end if;
  select value into v_url from app_settings where key = 'n8n_webhook_url';
  if v_url is not null and v_url <> '' then
    begin
      perform net.http_post(url := v_url, body := v_payload, headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
end $function$;

create or replace function public.mcp_list_boards(p_user uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'description', b.description,
      'items', (select count(*) from items i where i.board_id = b.id and i.parent_id is null)) order by b.created_at)
    from boards b where b.deleted_at is null and mcp_is_member(p_user, b.id)), '[]'::jsonb);
end $function$;

-- vaciado automático de la papelera a los 30 días
select cron.unschedule('flowboard-purge-trash') where exists (select 1 from cron.job where jobname='flowboard-purge-trash');
select cron.schedule('flowboard-purge-trash', '30 7 * * *', $$delete from public.boards where deleted_at is not null and deleted_at < now() - interval '30 days'$$);
