alter table public.notification_events drop constraint if exists notification_events_type_check;
alter table public.notification_events add constraint notification_events_type_check check (type in ('assigned','comment','status_changed','due_soon'));
