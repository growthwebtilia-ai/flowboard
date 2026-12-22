-- Activa el resumen diario a las 8:00 de Lima (13:00 UTC).
-- Reemplaza los recordatorios sueltos por tarea, para no enviar dos correos por lo mismo.
select cron.unschedule('flowboard-due-reminders') where exists (select 1 from cron.job where jobname = 'flowboard-due-reminders');
select cron.schedule('flowboard-daily-summary', '0 13 * * *', $$select public.send_daily_summary()$$);
