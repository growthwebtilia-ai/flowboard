# Prueba de carga de Flowboard (150 usuarios y 50 % más)

Importante: no la corras contra producción. Crea 150 cuentas falsas y escribe cientos de datos.

## 1. Proyecto de prueba
Crea un proyecto de Supabase aparte (o una rama del actual) con el mismo esquema.
En su tabla `app_settings` deja vacío `n8n_webhook_url` y `alert_webhook_url`.
Así los comentarios de la prueba no envían correos reales.

## 2. Cuentas y datos
    npm i @supabase/supabase-js
    SUPABASE_URL=... SERVICE_KEY=... TEST_PASSWORD=<clave de prueba> N=150 CONFIRM_TEST_PROJECT=si node seed.mjs

Guarda el `tablero:` que imprime. La clave de servicio nunca se pega en chats ni se guarda en el repositorio.

## 3. Ejecutar
    k6 run -e SUPABASE_URL=... -e ANON_KEY=... -e TEST_PASSWORD=... -e BOARD_ID=... -e USERS=150 flowboard.k6.js

Dura unos 18 minutos: sube a 150, sostiene 10 min, empuja a 225 y baja.

## 3b. Prueba de Realtime (conexiones en vivo)
    k6 run -e SUPABASE_URL=... -e ANON_KEY=... -e TEST_PASSWORD=... -e USERS=150 realtime.k6.js

Mantiene 150 conexiones (y luego 225) como la campanita de cada usuario.
Pasa si el 99 % de los canales se unen bien, unirse tarda menos de 2 s (p95) y se caen menos de 5 conexiones.
En Supabase mira Reports, Realtime: conexiones simultáneas y mensajes por segundo.
Los planes tienen un tope de conexiones simultáneas; si lo superas, los canales fallan.

## 4. Qué mirar
- `http_req_duration p(95)` menor a 800 ms y `errores` menor a 1 %.
- En Supabase, Reports: uso de CPU, conexiones y memoria. Si la CPU pasa de 80 % sostenido, hay que subir de plan o agregar índices.
- Si hay errores 429, es el límite de peticiones del plan.

## 5. Limitaciones
- `flowboard.k6.js` prueba REST y login; `realtime.k6.js` prueba las conexiones en vivo. Ninguno prueba la interfaz en el navegador.
- La prueba de Realtime no genera cambios que se difundan: mide que las conexiones se abran y se mantengan, no el reparto de mensajes.
- Un mismo origen de red puede toparse con límites de IP del proveedor.
- Los resultados valen para ese plan y esa región. Repite la prueba si cambias de plan.

## 6. Limpieza
Elimina el proyecto de prueba al terminar.
