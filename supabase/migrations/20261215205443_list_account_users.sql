create or replace function public.list_account_users()
returns table(id uuid, email text, full_name text, account_role text, invited_at timestamptz, last_sign_in_at timestamptz, pending_invite boolean)
language plpgsql stable security definer set search_path to 'public','auth' as $$
begin
  if coalesce((select p.account_role from public.profiles p where p.id = auth.uid()), '') <> 'admin' then
    raise exception 'Solo un administrador puede ver esto';
  end if;
  return query
    select p.id, p.email, p.full_name, p.account_role, u.invited_at, u.last_sign_in_at,
           (u.invited_at is not null and u.last_sign_in_at is null)
    from public.profiles p join auth.users u on u.id = p.id
    order by p.email;
end $$;
revoke execute on function public.list_account_users() from public, anon;
grant execute on function public.list_account_users() to authenticated;
