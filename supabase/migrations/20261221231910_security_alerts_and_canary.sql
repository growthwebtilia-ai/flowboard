create table if not exists public.security_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  detail text not null,
  created_at timestamptz not null default now()
);
alter table public.security_alerts enable row level security;
drop policy if exists security_alerts_admin_read on public.security_alerts;
create policy security_alerts_admin_read on public.security_alerts for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'admin'));
revoke all on public.security_alerts from anon, authenticated;
grant select on public.security_alerts to authenticated;

-- Los valores se configuran con supabase/seed_settings.sql (nunca se guardan en el repositorio)
insert into public.app_settings(key, value) values
  ('alert_webhook_url', ''),
  ('alert_secret', ''),
  ('canary_token_hash', '')
on conflict (key) do nothing;

create or replace function public.security_alert(p_kind text, p_detail text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text; a record;
begin
  insert into security_alerts(kind, detail) values (p_kind, left(p_detail, 500));
  select value into v_url from app_settings where key = 'alert_webhook_url';
  select value into v_secret from app_settings where key = 'alert_secret';
  if coalesce(v_url, '') = '' then return; end if;
  for a in select email from profiles where account_role = 'admin' and email is not null loop
    begin
      perform net.http_post(url := v_url,
        body := jsonb_build_object('secret', v_secret, 'to', a.email, 'kind', p_kind, 'detail', left(p_detail, 500)),
        headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end loop;
end $$;
revoke execute on function public.security_alert(text, text) from public, anon, authenticated;
grant execute on function public.security_alert(text, text) to service_role;

create or replace function public.security_canary_check(p_hash text, p_ip text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_hash = (select value from app_settings where key = 'canary_token_hash') then
    perform security_alert('CLAVE TRAMPA USADA', 'Alguien usó la clave señuelo contra el conector de Flowboard. IP: ' || coalesce(left(p_ip, 100), '?'));
  end if;
end $$;
revoke execute on function public.security_canary_check(text, text) from public, anon, authenticated;
grant execute on function public.security_canary_check(text, text) to service_role;

create or replace function public.trg_alert_profiles() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'UPDATE' and old.account_role is distinct from new.account_role then
    perform security_alert('Cambio de rol', coalesce(new.email, '?') || ': ' || coalesce(old.account_role, '-') || ' -> ' || coalesce(new.account_role, '-'));
  elsif tg_op = 'DELETE' then
    perform security_alert('Usuario eliminado', coalesce(old.email, '?') || ' (rol ' || coalesce(old.account_role, '-') || ')');
  elsif tg_op = 'INSERT' then
    perform security_alert('Nuevo usuario registrado', coalesce(new.email, '?'));
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.trg_alert_profiles() from public, anon, authenticated;

drop trigger if exists trg_alert_profiles on public.profiles;
create trigger trg_alert_profiles after insert or delete or update of account_role on public.profiles
  for each row execute function public.trg_alert_profiles();
