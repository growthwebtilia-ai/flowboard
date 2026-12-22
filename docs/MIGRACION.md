# Guía de migración de Flowboard

Objetivo: instalar Flowboard en un Supabase, un Vercel y un GitHub nuevos, sin depender del Claude ni de las cuentas anteriores.

Orden de trabajo: GitHub, Supabase, funciones, n8n, Vercel, pruebas y cierre. No saltes pasos.

## 0. Antes de empezar
- [ ] Autorización de la empresa para alojar Flowboard y los datos de los usuarios.
- [ ] Cuentas de la empresa listas: GitHub (organización), Supabase (organización), Vercel (equipo), n8n y un correo para enviar avisos.
- [ ] Herramientas locales: Node 18+, Git y la CLI de Supabase (`npm i -g supabase`).
- [ ] Decidir el dominio (por ejemplo `flowboard.tu-empresa.com`) y un correo de soporte.
- [ ] Un responsable técnico nombrado para el mantenimiento.

## 1. GitHub
1. Crea el repositorio privado `flowboard` en la organización.
2. Desde esta carpeta: `git init`, `git add .`, `git commit -m "Flowboard: versión inicial"`, y sube a `main`.
3. Comprueba que no se subió `.env.local` ni ninguna clave: `git log -p | grep -iE "service_role|eyJ"` no debe mostrar nada.

## 2. Supabase (base de datos)
1. Crea el proyecto nuevo en la organización de la empresa. Región cercana a tus usuarios. Guarda la contraseña de la base en un gestor de contraseñas.
2. Vincúlalo: `supabase link --project-ref <REF-NUEVO>`.
3. Aplica el esquema: `supabase db push`. Las migraciones están en `supabase/migrations/` y deben correr en orden sin errores.
   - Si falla `pg_cron`, actívalo en Database, Extensions y repite.
4. Comprueba: Database, Tables muestra 19 tablas y el asesor de seguridad (Advisors) no marca tablas sin RLS.
5. Ejecuta `supabase/seed_settings.sql` en el editor SQL con valores NUEVOS (rutas de n8n y secretos nuevos). Anota el `email_inbound_secret` que genera la migración.
6. Authentication, Providers, Email: cierra el registro abierto ("Allow new users to sign up" apagado) y activa la protección contra contraseñas filtradas.
7. Authentication, URL Configuration: pon como "Site URL" el dominio final y agrégalo a las URL de redirección.
8. Configura SMTP propio (Authentication, SMTP) con un remitente de la empresa para las invitaciones.
9. Comprueba que existe el bucket privado `item-files` (límite de 25 MB).

## 3. Funciones de servidor
1. En Edge Functions, Secrets no hace falta crear `SUPABASE_URL`, `SUPABASE_ANON_KEY` ni `SUPABASE_SERVICE_ROLE_KEY`: Supabase las inyecta.
2. Despliega: `supabase functions deploy admin-users` y `supabase functions deploy mcp`. El archivo `supabase/config.toml` fija `verify_jwt`.
3. Comprueba que `admin-users` aparece con JWT activado y `mcp` sin JWT.

## 4. n8n
1. Importa los tres archivos de `n8n/` (Workflows, Import from file).
2. En cada flujo reemplaza los textos `REEMPLAZAR_...`:
   - `REEMPLAZAR_RUTA_AVISOS` y `REEMPLAZAR_RUTA_ALERTAS`: rutas del webhook. Deben coincidir con las de `app_settings`.
   - `REEMPLAZAR_ALERT_SECRET`: el mismo valor de `alert_secret` en `app_settings`.
   - `REEMPLAZAR_EMAIL_INBOUND_SECRET`: el valor de `email_inbound_secret`.
   - `REEMPLAZAR_CLAVE_PUBLICA` y `TU-PROYECTO`: clave anon y URL del proyecto nuevo.
3. Conecta una credencial de Gmail (u otro correo) de la empresa en los nodos de envío.
4. Publica los tres flujos.

## 5. Vercel
1. Importa el repositorio de GitHub en el equipo de Vercel. Framework: Vite.
2. Variables de entorno (Production y Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPPORT_EMAIL`.
3. Despliega. Si la app debe abrirse sin cuenta de Vercel, desactiva Vercel Authentication en Settings.
4. Agrega el dominio y espera el certificado.

## 6. Primer administrador y usuarios
1. Invita al primer administrador desde Authentication, Users, Invite user.
2. Entra, define su contraseña y ejecuta `supabase/seed_admin.sql` con su correo.
3. Desde Perfil, Roles de cuenta, invita al resto del equipo y asigna roles.

## 7. Datos anteriores (opcional)
Hoy hay 6 usuarios, 7 tableros, 39 elementos y 10 comentarios. Opciones:
- **Empezar limpio** (recomendado si los datos son de prueba): no copies nada y recrea los tableros.
- **Copiar los datos**: con `pg_dump --data-only` de las tablas de `public` del proyecto anterior hacia el nuevo, después de crear los usuarios nuevos. Los identificadores de usuario cambian, así que los tableros, comentarios y miembros deben reasignarse. Pide ayuda antes de hacerlo.
- **Archivos adjuntos**: cópialos del bucket `item-files` del proyecto anterior al nuevo con la CLI de Supabase o desde el panel.
Los datos personales (nombres y correos) solo se mueven con autorización de la empresa.

## 8. Pruebas de aceptación
- [ ] Iniciar sesión con la cuenta de administrador.
- [ ] Crear un tablero, un grupo y una tarea.
- [ ] Invitar a una persona de prueba y verificar que llega el correo.
- [ ] Asignar una tarea a esa persona y verificar el aviso por correo.
- [ ] Mencionar con @ y responder desde la app y desde el correo.
- [ ] Subir y descargar un adjunto.
- [ ] Probar los roles: un Usuario no puede abrir Roles de cuenta ni crear tableros.
- [ ] Cambiar un rol y verificar que llega la alerta de seguridad.
- [ ] Conectar Claude con un token nuevo desde Perfil, Conectar con Claude.
- [ ] Ejecutar la prueba de carga (`loadtest/LEEME.md`) en un proyecto de prueba aparte.

## 9. Cierre
- [ ] Rotar o revocar todo lo del entorno anterior: tokens del conector, claves del proyecto y de n8n, credencial de Gmail.
- [ ] Guardar las claves nuevas en un gestor de contraseñas de la empresa.
- [ ] Mantener el entorno anterior una semana en paralelo y apagarlo después.
- [ ] Dejar el manual de uso y el informe de auditoría en el repositorio o en la unidad de la empresa.

## Problemas conocidos al migrar
- La librería `xlsx` tiene una vulnerabilidad sin corrección en npm. Úsala solo con archivos de confianza.
- Las respuestas por correo no se han probado de extremo a extremo con correos reales.
- El importador de monday no se ha probado con una exportación real.
