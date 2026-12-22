insert into public.app_settings(key, value)
select 'email_inbound_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where not exists (select 1 from public.app_settings where key = 'email_inbound_secret');

create or replace function public.comment_from_email(p_secret text, p_item uuid, p_email text, p_body text)
returns text language plpgsql security definer set search_path = public as $$
declare v_secret text; v_user uuid; v_board uuid; v_ok boolean;
begin
  select value into v_secret from app_settings where key = 'email_inbound_secret';
  if v_secret is null or p_secret is distinct from v_secret then return 'forbidden'; end if;
  if p_body is null or length(trim(p_body)) = 0 then return 'empty'; end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return 'unknown_user'; end if;
  select board_id into v_board from items where id = p_item;
  if v_board is null then return 'unknown_item'; end if;
  select exists (select 1 from boards where id = v_board and owner_id = v_user)
      or exists (select 1 from board_members where board_id = v_board and user_id = v_user and role in ('editor','admin'))
    into v_ok;
  if not v_ok then return 'no_permission'; end if;
  insert into item_comments(item_id, author_id, body) values (p_item, v_user, left(trim(p_body), 4000));
  return 'ok';
end $$;
revoke all on function public.comment_from_email(text, uuid, text, text) from public;
grant execute on function public.comment_from_email(text, uuid, text, text) to anon, authenticated;

create or replace function public.notify_event(p_type text, p_item uuid, p_recipient uuid, p_actor uuid, p_detail text)
returns void language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_email text; v_actor_name text; v_item_name text; v_board text; v_payload jsonb; v_url text;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then return; end if;
  select email into v_email from profiles where id = p_recipient;
  if v_email is null then return; end if;
  select coalesce(full_name, email) into v_actor_name from profiles where id = p_actor;
  select i.name, b.name into v_item_name, v_board from items i join boards b on b.id = i.board_id where i.id = p_item;
  v_payload := jsonb_build_object('type', p_type, 'to', v_email, 'actor', v_actor_name,
    'item', v_item_name, 'board', v_board, 'detail', p_detail, 'item_id', p_item);
  insert into notification_events (type, item_id, recipient_email, payload) values (p_type, p_item, v_email, v_payload);
  select value into v_url from app_settings where key = 'n8n_webhook_url';
  if v_url is not null and v_url <> '' then
    begin
      perform net.http_post(url := v_url, body := v_payload, headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
end $$;
