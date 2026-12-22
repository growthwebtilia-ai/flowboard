alter table public.item_comments add column if not exists via_email boolean not null default false;

create or replace function public.clean_email_body(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(
    regexp_replace(
      coalesce(t,''),
      '(^|\n)[ \t]*(Obtener Outlook para|Get Outlook for|Enviado desde mi |Enviado desde Outlook|Enviado desde Yahoo|Enviado desde Gmail|Sent from my |Sent from Outlook|Sent from Yahoo).*$',
      '', 'is'),
    '[\s_\-=]+$', '', 'g'));
$$;

create or replace function public.comment_from_email(p_secret text, p_item uuid, p_email text, p_body text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_secret text; v_user uuid; v_board uuid; v_ok boolean; v_body text;
begin
  select value into v_secret from app_settings where key = 'email_inbound_secret';
  if v_secret is null or p_secret is distinct from v_secret then return 'forbidden'; end if;
  v_body := public.clean_email_body(p_body);
  if length(v_body) = 0 then return 'empty'; end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return 'unknown_user'; end if;
  select board_id into v_board from items where id = p_item;
  if v_board is null then return 'unknown_item'; end if;
  select exists (select 1 from boards where id = v_board and owner_id = v_user)
      or exists (select 1 from board_members where board_id = v_board and user_id = v_user and role in ('editor','admin'))
    into v_ok;
  if not v_ok then return 'no_permission'; end if;
  insert into item_comments(item_id, author_id, body, via_email) values (p_item, v_user, left(v_body, 4000), true);
  return 'ok';
end $$;

-- comentarios ya guardados con firma de correo
update public.item_comments
   set body = public.clean_email_body(body), via_email = true
 where body ~* '(^|\n)[ \t]*(Obtener Outlook para|Get Outlook for|Enviado desde mi |Sent from my )';
