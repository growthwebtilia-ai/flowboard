alter table public.profiles add column if not exists account_role text not null default 'member';
alter table public.profiles drop constraint if exists profiles_account_role_chk;
alter table public.profiles add constraint profiles_account_role_chk check (account_role in ('admin','supervisor','member','viewer'));
-- El primer administrador se asigna con supabase/seed_admin.sql (cambia el correo)

create or replace function public.account_role() returns text
language sql stable security definer set search_path = public as
$$ select coalesce((select account_role from public.profiles where id = auth.uid()), 'member') $$;
revoke execute on function public.account_role() from public, anon;
grant execute on function public.account_role() to authenticated;

create or replace function public.guard_account_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.account_role is distinct from old.account_role then
    if auth.uid() is not null and public.account_role() <> 'admin' then
      raise exception 'Solo un administrador puede cambiar roles de cuenta';
    end if;
    if old.account_role = 'admin' and not exists (select 1 from public.profiles where account_role='admin' and id <> old.id) then
      raise exception 'Debe quedar al menos un administrador';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_account_role() from public, anon, authenticated;
drop trigger if exists trg_guard_account_role on public.profiles;
create trigger trg_guard_account_role before update on public.profiles for each row execute function public.guard_account_role();

create or replace function public.set_account_role(uid uuid, r text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.account_role() <> 'admin' then raise exception 'Solo un administrador puede cambiar roles de cuenta'; end if;
  if r not in ('admin','supervisor','member','viewer') then raise exception 'Rol no válido'; end if;
  update public.profiles set account_role = r where id = uid;
end $$;
revoke execute on function public.set_account_role(uuid,text) from public, anon;
grant execute on function public.set_account_role(uuid,text) to authenticated;
