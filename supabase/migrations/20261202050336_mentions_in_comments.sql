create or replace function public.trg_comments_notify()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_assignee uuid; v_creator uuid; v_board uuid; m text[]; v_uid uuid; v_done uuid[] := '{}';
begin
  select assignee_id, created_by, board_id into v_assignee, v_creator, v_board from items where id = new.item_id;

  -- etiquetas @[Nombre|uuid]: aviso de mención a miembros del tablero
  for m in select regexp_matches(new.body, '@\[[^|\]]*\|([0-9a-fA-F-]{36})\]', 'g') loop
    v_uid := m[1]::uuid;
    if v_uid = any(v_done) then continue; end if;
    if exists (select 1 from boards where id = v_board and owner_id = v_uid)
       or exists (select 1 from board_members where board_id = v_board and user_id = v_uid) then
      perform notify_event('mention', new.item_id, v_uid, new.author_id, regexp_replace(new.body, '@\[([^|\]]*)\|[0-9a-fA-F-]{36}\]', '@\1', 'g'));
      v_done := v_done || v_uid;
    end if;
  end loop;

  if v_assignee is not null and not (v_assignee = any(v_done)) then
    perform notify_event('comment', new.item_id, v_assignee, new.author_id, regexp_replace(new.body, '@\[([^|\]]*)\|[0-9a-fA-F-]{36}\]', '@\1', 'g'));
    v_done := v_done || v_assignee;
  end if;
  if v_creator is not null and not (v_creator = any(v_done)) then
    perform notify_event('comment', new.item_id, v_creator, new.author_id, regexp_replace(new.body, '@\[([^|\]]*)\|[0-9a-fA-F-]{36}\]', '@\1', 'g'));
  end if;
  return new;
end $$;
