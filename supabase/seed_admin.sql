-- Ejecutar UNA vez, después de que la primera persona administradora se haya registrado o invitado.
-- Cambia el correo por el del administrador principal de la empresa.
update public.profiles set account_role = 'admin' where lower(email) = lower('admin@tu-empresa.com');
