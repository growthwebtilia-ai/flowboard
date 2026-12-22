-- Funciones internas: solo las ejecutan triggers, pg_cron y otras funciones SECURITY DEFINER
revoke execute on function public.notify_event(text, uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.run_automations() from public, anon, authenticated;
revoke execute on function public.spawn_recurring() from public, anon, authenticated;
revoke execute on function public.send_due_reminders() from public, anon, authenticated;
revoke execute on function public.seed_board_columns(uuid) from public, anon, authenticated;
revoke execute on function public.seed_board_views() from public, anon, authenticated;
revoke execute on function public.trg_boards_seed() from public, anon, authenticated;
revoke execute on function public.log_comment_activity() from public, anon, authenticated;
revoke execute on function public.log_item_activity() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.label_name(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.mcp_label_id(uuid, text, text) from public, anon, authenticated;
-- Funciones que usa la app con sesión: solo usuarios autenticados
revoke execute on function public.add_board_member_by_email(uuid, text, text) from public, anon;
revoke execute on function public.move_item_to_board(uuid, uuid, uuid, text) from public, anon;
revoke execute on function public.get_or_create_done_board() from public, anon;
revoke execute on function public.create_api_token(text) from public, anon;
grant execute on function public.add_board_member_by_email(uuid, text, text) to authenticated;
grant execute on function public.move_item_to_board(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.get_or_create_done_board() to authenticated;
grant execute on function public.create_api_token(text) to authenticated;
-- search_path fijo
alter function public.mcp_as set search_path = public;
alter function public.mcp_norm_priority set search_path = public;
alter function public.mcp_norm_status set search_path = public;
