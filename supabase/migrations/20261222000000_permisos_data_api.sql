-- Permisos para la Data API (Supabase ya no los otorga automaticamente)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Tablas internas: cerradas para los usuarios
revoke all on public.app_settings, public.notification_events from authenticated;
revoke insert, update, delete on public.security_alerts from authenticated;

grant select, update on public.notification_events to authenticated;
