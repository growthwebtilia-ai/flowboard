-- Ejecutar UNA vez en el proyecto NUEVO (SQL Editor). Rellena con valores NUEVOS; no reutilices los del proyecto anterior.
-- El secreto de respuestas por correo se genera solo en la migración email_reply_comments.
insert into public.app_settings(key, value) values ('n8n_webhook_url', 'https://TU-N8N/webhook/RUTA-AVISOS') on conflict (key) do update set value = excluded.value;
insert into public.app_settings(key, value) values ('alert_webhook_url', 'https://TU-N8N/webhook/RUTA-ALERTAS') on conflict (key) do update set value = excluded.value;
-- Genera estos dos con: select encode(gen_random_bytes(24), 'hex');
insert into public.app_settings(key, value) values ('alert_secret', 'PEGA-UN-SECRETO-NUEVO') on conflict (key) do update set value = excluded.value;
-- Hash SHA-256 de un token señuelo inventado (no sirve para entrar): select encode(digest('fb_' || encode(gen_random_bytes(20),'hex'), 'sha256'), 'hex');
insert into public.app_settings(key, value) values ('canary_token_hash', 'PEGA-UN-HASH-NUEVO') on conflict (key) do update set value = excluded.value;
-- Lee el email_inbound_secret nuevo para pegarlo en el flujo de n8n "Responder por correo":
-- select value from public.app_settings where key = 'email_inbound_secret';
