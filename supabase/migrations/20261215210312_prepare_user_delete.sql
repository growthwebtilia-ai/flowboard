create or replace function public.prepare_user_delete(uid uuid, new_owner uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare nb int; na int; nc int; nm int;
begin
  if uid = new_owner then raise exception 'No puedes traspasar a la misma persona'; end if;
  update boards set owner_id = new_owner where owner_id = uid;            get diagnostics nb = row_count;
  update items set assignee_id = null where assignee_id = uid;            get diagnostics na = row_count;
  update items set created_by = new_owner where created_by = uid;
  update item_comments set author_id = new_owner where author_id = uid;   get diagnostics nc = row_count;
  return jsonb_build_object('boards', nb, 'unassigned', na, 'comments', nc);
end $$;
revoke execute on function public.prepare_user_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prepare_user_delete(uuid, uuid) to service_role;
