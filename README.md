# Flowboard

Aplicación web de gestión de trabajo en tableros, inspirada en monday.com. Cada tarea tiene responsable, estado, fechas y conversación, y el equipo la ve en tiempo real. Incluye avisos por correo, respuestas por correo, roles y permisos, y un conector para usar la herramienta desde Claude.

Creado por Emmanuel Galas, supervisado por Daniel Hernández y solicitado por Juan Orillo.

Estado: en producción interna, con 6 usuarios. Última revisión de este documento: 21 de diciembre de 2026.

## Contenido

1. [Qué hace](#1-qué-hace)
2. [Arquitectura](#2-arquitectura)
3. [Cómo se creó](#3-cómo-se-creó)
4. [Infraestructura](#4-infraestructura)
5. [Flujos de n8n](#5-flujos-de-n8n)
6. [Modelo de datos](#6-modelo-de-datos)
7. [Seguridad y permisos](#7-seguridad-y-permisos)
8. [Estructura del repositorio](#8-estructura-del-repositorio)
9. [Instalación y despliegue](#9-instalación-y-despliegue)
10. [Operación y mantenimiento](#10-operación-y-mantenimiento)
11. [Capacidad y pruebas](#11-capacidad-y-pruebas)
12. [Límites conocidos](#12-límites-conocidos)
13. [Responsables](#13-responsables)

## 1. Qué hace

**Tableros y tareas**
- Tableros con grupos, elementos (tareas) y subelementos.
- Columnas: Estado, Menú desplegable, Texto, Números, Fecha, Cronograma, Personas, Enlace, Casilla, Botón, Correo, Teléfono, Creado por y Última actualización. Color condicional, anclar columnas y selección múltiple.
- Seis vistas por tablero: Tabla, Kanban, Calendario, Gantt, Reportes y Documento. Cada vista guarda sus filtros, orden y agrupación.
- Papelera de 30 días y archivo de tableros.
- Importación de tableros desde un Excel o CSV exportado de monday.com.

**Trabajo en equipo**
- Actualizaciones (comentarios) por tarea, con menciones `@`, archivos de hasta 25 MB y emojis.
- Responder a un mensaje, con el nombre de la persona ya escrito.
- Feed de actualizaciones a pantalla completa, con Me gusta, favoritos, marcar como leído y "Visto por".
- Campanita de notificaciones: muestra solo lo pendiente y se vacía al leer.
- Historial de actividad por tarea.

**Productividad**
- Pantalla "Mi trabajo" con las tareas propias de todos los tableros.
- Checklist, cronómetro de tiempo y repetición de tareas.
- Automatizaciones por recetas (por ejemplo, cambiar un estado cuando ocurre algo).
- Pantalla de Inicio con recientes, accesos rápidos y consejos.

**Correo**
- Aviso por correo al asignar una tarea o mencionar a alguien.
- Recordatorio diario de tareas por vencer.
- Respuesta por correo: al contestar un aviso, la respuesta queda como comentario de la tarea.
- Modo "No molestar": pausa el correo y mantiene la campanita.

**Administración**
- Cuatro roles de cuenta: Administrador, Supervisor, Usuario y Espectador. Tres roles por tablero: administrador, editor y solo lectura.
- Invitar personas, cambiar roles, restablecer contraseñas y eliminar usuarios, desde una página de Roles de cuenta pensada para equipos de 100 a 150 personas.
- Alertas de seguridad por correo: usuario nuevo, usuario eliminado, cambio de rol y uso de una llave señuelo.
- Reporte de errores y contacto con soporte desde la app.

**Conector con Claude**
- Un servidor MCP propio permite que Claude liste tableros, cree y actualice elementos y comente, usando tokens personales que empiezan con `fb_`.

## 2. Arquitectura

```mermaid
flowchart LR
  U[Navegador<br/>React + Vite] -->|HTTPS + sesión| S[(Supabase<br/>Postgres, Auth,<br/>Storage, Realtime)]
  U -->|funciones| F[Edge Functions<br/>admin-users, mcp]
  F --> S
  C[Claude<br/>conector MCP] -->|token fb_| F
  S -->|trigger + pg_net| N[n8n<br/>3 flujos]
  N -->|Gmail| M[Correo]
  M -->|respuesta| N
  N -->|RPC con secreto| S
  V[Vercel] -->|sirve la web| U
  G[GitHub] -->|despliegue| V
```

Principio de diseño: no hay servidor de aplicación propio. La web habla directo con Supabase y la seguridad real vive en la base de datos (políticas de seguridad por fila, RLS), no en el navegador.

## 3. Cómo se creó

- **Origen:** ingeniería inversa funcional de monday.com. Se estudió la documentación pública y el comportamiento de la herramienta para replicar sus funciones principales.
- **Método:** desarrollo conversacional y por iteraciones con Claude (Anthropic), usando conectores de Supabase, Vercel y n8n para crear la base, publicar la web y armar los flujos. Cada función se construyó, se desplegó y se corrigió con la retroalimentación del usuario.
- **Historial:** el esquema evolucionó en 33 migraciones, guardadas en `supabase/migrations/` en orden cronológico. Esa carpeta es la fuente de verdad del esquema.
- **Calidad:** el código se escribió con ayuda de IA y no tiene pruebas automáticas. Se revisó con una auditoría estática (ver `docs/`) y debe pasar por la revisión de un desarrollador antes de usarse con datos críticos.
- **Hito de seguridad:** revisión de RLS, roles aplicados en servidor, llave señuelo y alertas, y retiro de permisos anónimos en funciones auxiliares.

## 4. Infraestructura

| Componente | Servicio | Función |
| --- | --- | --- |
| Frontend | Vercel | Sirve la web estática compilada con Vite |
| Base de datos | Supabase, PostgreSQL 17 | Datos, permisos RLS, funciones y triggers |
| Autenticación | Supabase Auth | Correo y contraseña, invitaciones, recuperación de clave |
| Archivos | Supabase Storage | Bucket privado `item-files`, 25 MB por archivo |
| Tiempo real | Supabase Realtime | Campanita y cambios en vivo |
| Lógica de servidor | Supabase Edge Functions (Deno, TypeScript) | `admin-users` y `mcp` |
| Tareas programadas | pg_cron | Recordatorios diarios y purga de papelera |
| Automatización de correo | n8n | Avisos, respuestas y alertas |
| Correo | Gmail (credencial en n8n) y SMTP de Supabase para invitaciones | Envío y recepción |
| Código | GitHub | Repositorio y despliegue continuo hacia Vercel |

**Tecnologías**
- Frontend: JavaScript con React 18 y Vite, iconos con lucide-react, importación de Excel con `xlsx`. Estilos en CSS propio.
- Backend: SQL y PL/pgSQL en la base (46 funciones, triggers y políticas) y TypeScript en dos funciones de servidor.
- Extensiones de Postgres: `pg_net`, `pg_cron`, `pgcrypto`, `supabase_vault`, `uuid-ossp`, `pg_stat_statements`.

**Tareas programadas (pg_cron, hora UTC)**

| Tarea | Horario | Acción |
| --- | --- | --- |
| `flowboard-due-reminders` | 13:00 (8:00 en Perú) | Envía el recordatorio diario de tareas por vencer |
| `flowboard-purge-trash` | 07:30 | Borra definitivamente los tableros con más de 30 días en la papelera |

**Variables de entorno de la web:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_SUPPORT_EMAIL`. Ver `.env.example`.

**Ajustes guardados en la base** (tabla `app_settings`, nunca en el repositorio): `n8n_webhook_url`, `email_inbound_secret`, `alert_webhook_url`, `alert_secret` y `canary_token_hash`.

## 5. Flujos de n8n

Los tres están exportados en `n8n/` y se importan desde el propio n8n. Los textos `REEMPLAZAR_...` se completan con valores propios.

**Flowboard - Avisos por correo**
1. Un trigger de la base llama al webhook cuando se asigna una tarea, hay un comentario o se menciona a alguien.
2. El nodo Gmail envía el correo al destinatario.
3. Si la persona activó "No molestar", la base no llama al webhook y el aviso queda solo en la campanita.

**Flowboard - Responder por correo**
1. Un disparador de Gmail detecta las respuestas a los avisos (asunto que empieza con "Re:").
2. Un nodo de código extrae la tarea, el remitente y el texto nuevo, sin el correo citado.
3. Una llamada a la función `comment_from_email` de la base guarda el comentario. La función exige un secreto compartido y que el remitente sea el dueño del tablero o tenga rol de editor o administrador en él. Los demás intentos se rechazan.

**Flowboard - Alertas de seguridad**
1. La base llama al webhook con un secreto cuando hay un evento sensible.
2. Un nodo comprueba el secreto y descarta las llamadas que no lo traen.
3. El nodo Gmail envía el aviso a los administradores.

## 6. Modelo de datos

19 tablas en el esquema `public`, todas con RLS activada.

| Grupo | Tablas |
| --- | --- |
| Personas | `profiles` (nombre, correo, rol de cuenta, presencia) |
| Tableros | `boards`, `board_members`, `board_columns`, `board_views`, `groups` |
| Tareas | `items` (incluye subelementos), `item_files`, `time_entries` |
| Conversación | `item_comments`, `comment_marks` (leído, Me gusta, favorito) |
| Avisos | `notification_events`, `due_reminders` |
| Automatización | `automations` |
| Administración | `app_settings`, `api_tokens`, `activity_log`, `error_reports`, `security_alerts` |

## 7. Seguridad y permisos

- **RLS en todas las tablas.** Cada consulta se filtra por la identidad de la sesión. `app_settings` y `due_reminders` no tienen políticas y solo las usa el servidor.
- **Roles de cuenta aplicados en la base.** Un trigger impide que alguien se asigne a sí mismo un rol superior, y la función `admin-users` valida que quien invita, cambia contraseñas o elimina sea administrador.
- **Funciones con permisos mínimos.** Las funciones auxiliares de permisos no son ejecutables por usuarios anónimos. La excepción es `comment_from_email`, que n8n necesita y que protege un secreto.
- **Sin secretos en el código.** La clave `anon` es pública por diseño. La clave `service_role` solo existe en el entorno de las funciones de servidor.
- **Archivos privados.** Se descargan con enlaces firmados que duran 5 minutos.
- **Conector con Claude.** Los tokens `fb_` se guardan como hash y se pueden revocar. Un token señuelo avisa por correo si alguien lo prueba.
- **Alertas.** Usuario nuevo, usuario eliminado, cambio de rol y uso del señuelo llegan por correo a los administradores.
- **Pendientes recomendados:** cerrar el registro abierto, activar la protección contra contraseñas filtradas, usar SMTP propio y hacer una prueba de penetración con una segunda cuenta.

## 8. Estructura del repositorio

| Ruta | Contenido |
| --- | --- |
| `src/` | Aplicación web (React) |
| `supabase/migrations/` | Esquema completo, en orden |
| `supabase/functions/` | `admin-users` y `mcp` |
| `supabase/seed_admin.sql` | Asigna al primer administrador |
| `supabase/seed_settings.sql` | Ajustes iniciales de `app_settings` |
| `supabase/config.toml` | Opciones de las funciones de servidor |
| `n8n/` | Flujos importables |
| `loadtest/` | Pruebas de carga con k6 |
| `docs/MIGRACION.md` | Guía paso a paso de instalación o migración |
| `.env.example` | Variables de entorno de la web |

## 9. Instalación y despliegue

Guía completa y con casillas en [`docs/MIGRACION.md`](docs/MIGRACION.md). Resumen:

1. Crear el repositorio en GitHub y subir este código.
2. Crear el proyecto de Supabase, vincularlo y ejecutar `supabase db push`.
3. Desplegar las funciones: `supabase functions deploy admin-users` y `supabase functions deploy mcp`.
4. Importar los flujos de n8n, completar los valores `REEMPLAZAR_...` y publicarlos.
5. Ejecutar `supabase/seed_settings.sql` con valores propios.
6. Importar el repositorio en Vercel y definir las tres variables `VITE_`.
7. Configurar en Supabase la URL del sitio, cerrar el registro abierto y activar la protección de contraseñas.
8. Invitar al primer administrador y ejecutar `supabase/seed_admin.sql`.

**Desarrollo local**

    cp .env.example .env.local
    npm install
    npm run dev
    npm run build

## 10. Operación y mantenimiento

- **Responsable:** nombrar a una persona técnica y a una de respaldo.
- **Revisión periódica:** abrir el asesor de seguridad de Supabase (Advisors) después de cada cambio de esquema.
- **Cambios de base de datos:** siempre como una migración nueva en `supabase/migrations/`, nunca editando el panel a mano.
- **Rotación de claves:** cambiar los secretos de `app_settings` y de n8n cuando una persona con acceso deje la empresa.
- **Dependencias:** ejecutar `npm audit` cada mes. La librería `xlsx` tiene una vulnerabilidad sin corrección en npm; úsala solo con archivos de confianza.
- **Respaldo:** activar las copias de seguridad del plan de Supabase y guardar este repositorio como respaldo del código y del esquema.

## 11. Capacidad y pruebas

- La base pesa 14 MB y tiene 60 conexiones simultáneas disponibles. Con 100 a 150 usuarios, la carga estimada es de 2 a 3 consultas por segundo, que Postgres soporta sin problema. Es una estimación, no una medición.
- El kit `loadtest/` mide 150 usuarios y un 50 % más con k6, tanto en la API como en Realtime. Ejecútalo solo en un proyecto de prueba. Instrucciones en `loadtest/LEEME.md`.
- El plan gratuito de Supabase se pausa tras una semana sin uso. Para un equipo real conviene el plan Pro.

## 12. Límites conocidos

- No hay exportar a Excel, formularios públicos, columnas de fórmula, vista previa de archivos, edición simultánea en vivo ni app móvil propia.
- No hay pruebas automáticas.
- Las respuestas por correo y el importador de monday no se han probado de extremo a extremo con datos reales.
- Los permisos son por tablero, no por columna.
- Las listas se cargan completas; con miles de elementos habría que agregar paginación e índices.

## 13. Responsables

**Creación del servicio**

| Dato | Detalle |
| --- | --- |
| Responsable de la creación | Emmanuel Alfredo Galas Zavaleta |
| Cargo | Especialista en CRM, área de Growth (automatización) |
| Organización | Webtilia |
| Usuario de GitHub | EGalaszav |
| Alcance | Diseño funcional, construcción con asistencia de IA, base de datos, flujos de n8n, publicación y documentación |
| Supervisión | Daniel Hernandez (jefe directo) y Juan Orillo (director del área de Innovación) |
| Fecha de la versión documentada | 21 de diciembre de 2026 |

**Supervisión.** Daniel Hernandez, jefe directo del creador, y Juan Orillo, director del área de Innovación, supervisan el servicio. Las decisiones sobre quién administra la plataforma y sobre los cambios en producción se coordinan con ellos.

**Administración del servicio**

Completar al momento de la entrega a la empresa.

| Rol | Nombre | Correo corporativo | Responsabilidades |
| --- | --- | --- | --- |
| Administrador principal | Por definir | Por definir | Cuentas de Supabase, Vercel y GitHub; altas y bajas de usuarios; asignación de roles; atención de alertas de seguridad |
| Administrador de respaldo | Por definir | Por definir | Reemplaza al principal en su ausencia; custodia de claves en el gestor de contraseñas de la empresa |
| Responsable técnico | Por definir | Por definir | Cambios en el código y en la base de datos; despliegues; revisión de dependencias; copias de seguridad |
| Soporte a usuarios | Por definir | Por definir | Atención de consultas y de los reportes de error que llegan al correo de soporte |

**Reglas de administración**
- Toda cuenta de administración (Supabase, Vercel, GitHub, n8n y el correo de envío) debe pertenecer a la empresa, no a una persona. Cuando alguien deje el puesto, se rotan sus accesos y las claves que conocía.
- Los cambios en la base se hacen como migraciones en `supabase/migrations/`, con revisión de otra persona antes de aplicarse en producción.
- Las claves y secretos se guardan solo en el gestor de contraseñas de la empresa, nunca en el repositorio ni en conversaciones.
- Los administradores reciben las alertas de seguridad por correo. Ante una alerta inesperada (cambio de rol o uso del señuelo), se revisa el usuario afectado y se rotan las claves del conector.
- Los datos personales de los usuarios (nombre y correo) se tratan según la política de datos de la empresa.
