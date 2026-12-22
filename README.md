# Flowboard

Tableros de tareas tipo monday.com. Frontend React + Vite, base de datos Supabase (Postgres), avisos por correo con n8n.

## Estructura
| Carpeta | Contenido |
| --- | --- |
| `src/` | Aplicación web (React 18, JavaScript) |
| `supabase/migrations/` | Esquema completo, en orden: tablas, funciones, triggers, políticas RLS, tareas programadas y bucket |
| `supabase/functions/` | Funciones de servidor: `admin-users` (invitar y administrar usuarios) y `mcp` (conector con Claude) |
| `supabase/seed_*.sql` | Ajustes que se ejecutan una vez en cada proyecto nuevo |
| `n8n/` | Flujos de n8n listos para importar (avisos, responder por correo, alertas) |
| `loadtest/` | Pruebas de carga con k6 (solo contra un proyecto de prueba) |
| `docs/MIGRACION.md` | Guía paso a paso para instalar o migrar |

## Desarrollo local
    cp .env.example .env.local   # y completa los valores
    npm install
    npm run dev
    npm run build

## Seguridad
- Nunca subas `.env.local` ni claves `service_role` al repositorio.
- La clave `anon` es pública por diseño; los permisos reales los dan las políticas RLS.
- Los roles de cuenta (administrador, supervisor, usuario, espectador) se hacen cumplir en la base de datos.
