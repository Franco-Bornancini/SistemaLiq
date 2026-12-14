# Despliegue de prueba en Cloudflare

Objetivo: que tus compañeros prueben VETRIA desde un link, sin tocar el modo local.
**Estado: nada está publicado ni creado en Cloudflare.** Esto es la decisión y los archivos listos.

## Resumen

- **Frontend**: un Worker con la app (archivos estáticos) que además reenvía todo lo que empiece con `/api` al backend.
- **Backend**: el mismo backend Node de hoy, sin reescribir, dentro de un **contenedor de Cloudflare** (Containers).
- **Base de datos**: sigue en Supabase.
- Para el navegador todo vive en **un solo dominio** (`/` = pantallas, `/api/...` = servidor). Eso evita los problemas de cookies entre dominios y de CORS.

## Backend: las dos opciones

| | A) Workers + Hyperdrive + Prisma | B) Contenedor con el backend actual (**recomendada**) |
|---|---|---|
| Qué hay que hacer | Adaptar el backend a Workers | Empaquetarlo tal cual (un Dockerfile) |
| Código a tocar | Prisma (cambiar a otro motor/adaptador), subida de archivos, PDF, Excel, arranque de Express | Casi nada (las variables de entorno) |
| Riesgo | Alto: `pdfkit` (recibos PDF) lee archivos de fuentes del disco, `exceljs` es pesado, `multer` y `express` dependen de APIs de Node que en Workers están a medias | Bajo: es el mismo Node que ya corre en tu máquina |
| Límites | Memoria 128 MB por pedido; tiempo de CPU 10 ms en plan gratis (30 s por defecto en pago): una liquidación grande no entra en gratis | Instancia propia (ej. 1 GiB de memoria), sin esos límites |
| Plan de Cloudflare | Gratis alcanza para empezar | **Workers Paid** (desde USD 5/mes) |
| Esfuerzo | Días, con idas y vueltas | Horas |
| Cuándo | Futuro, si hay muchos clientes y el costo importa | **Ahora**, para la prueba |

Datos de la documentación oficial que respaldan esto: Containers está disponible solo en el plan Workers Paid; los Workers tienen 128 MB de memoria por instancia y 10 ms de CPU por pedido en el plan gratis; Hyperdrive funciona con Postgres y exige crear un cliente por pedido (el backend actual usa un cliente compartido). Prisma sobre Hyperdrive hoy se documenta con otro paquete (`@prisma/orm-postgres`), no con el Prisma 6 que usamos.

**Contras de la opción B:** el contenedor se duerme sin uso (configurado a 30 min) y el primer pedido después tarda unos segundos; el contenedor corre lejos de la base (Supabase está en us-east-2), así que cada consulta suma latencia (ver "Base de datos" abajo).

**Opción futura (A):** cuando haya que bajar costos o latencia, migrar a Workers + Hyperdrive. No hace falta decidirlo ahora.

## Cookies, CORS y CSRF (qué se cambió)

Antes: en producción las cookies salían `SameSite=None` (pensadas para frontend y backend en dominios distintos). `*.workers.dev` no sirve para eso: los navegadores bloquean cookies de terceros.

Ahora, con `/api` en el mismo origen:

- La cookie de sesión y la de CSRF son de primera parte, con `SameSite=Lax`, `Secure` y `HttpOnly` (la de CSRF no es HttpOnly porque el frontend la lee).
- Cambios en el código (los tres controlados por variables; sin ellas, el modo local es idéntico a antes):
  - `COOKIE_SAMESITE` (`lax`/`strict`/`none`) en `backend/src/utils/cookies.ts` y en el CSRF. Sin la variable: `none` en producción y `lax` en local, como antes.
  - `TRUST_PROXY` (cantidad de saltos de confianza) en `backend/src/app.ts`: para que el límite de intentos de login y la auditoría vean la IP real del usuario y no la del proxy.
  - `VITE_API_URL=/api` en el build del frontend (el cliente ya usaba esa variable).
- CORS sigue activo: `FRONTEND_URL` debe ser exactamente la URL pública del frontend (el navegador manda ese `Origin` en los POST aunque sea el mismo sitio).
- Si más adelante se prefiere frontend y backend en subdominios del mismo dominio propio (`app.midominio.com` / `api.midominio.com`), también funciona: `COOKIE_SAMESITE=lax` sigue valiendo (mismo sitio) y `VITE_API_URL` pasa a ser la URL de la API. Pero la variante `/api` es más simple y no depende de tener dominio.

## Seguridad de la prueba

1. **Cerrar la URL con Cloudflare Access** (login por email):
   - Zero Trust → Access → Applications → *Add an application* → *Self-hosted*.
   - Hostname: el del frontend. Política *Allow* con los emails de tus compañeros (login con código de un solo uso por email).
   - Como `/api` está en el mismo hostname, queda protegido con la misma regla.
   - Ojo: según la documentación, Access exige un hostname de una zona (dominio) de tu cuenta de Cloudflare. **Con un dominio propio es el camino seguro.** Para `*.workers.dev` hay una opción de Access en la configuración del Worker que no pude verificar; confirmarla en el panel antes de contar con ella.
   - Mientras Access no esté activo, **no compartas el link**.
2. **Contraseñas propias**: las cuentas demo comparten una sola contraseña. Para la prueba compartida:
   - Correr `npm run accesos:local` en `backend/` apuntando a la base que se va a usar. Genera contraseñas al azar y las guarda en `backend/.env.demo` (ignorado por git, no se imprimen). Si querés una contraseña por persona, hay que ajustar el script o crear las cuentas desde la pantalla Equipo/Usuarios; decidirlo antes de compartir.
   - Pasales a cada compañero su contraseña por un canal privado.
   - Idealmente, base de datos de prueba aparte de la de trabajo real.
3. Nunca subir `.env`, `.env.demo`, `.dev.vars` (ya están en `.gitignore`).

## Variables y secretos a cargar en Cloudflare

**Secretos del Worker de la API** (`wrangler secret put NOMBRE` en `cloudflare/api`, o el panel):

| Nombre | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión de la app a Supabase (pooler) |
| `DIRECT_URL` | Conexión directa, solo para migraciones (el contenedor no migra, pero Prisma la declara) |
| `CSRF_SECRET` | Firma de los tokens CSRF |
| `SUPABASE_SERVICE_ROLE_KEY` | Crear cuentas y cerrar sesión global en Supabase Auth |
| `SUPABASE_ANON_KEY` | Clave pública de Supabase (verificaciones) |
| `VETRIA_CLAVE_CIFRADO_K1` | Clave que cifra CBU/alias. **Si se pierde, esos datos no se recuperan**; debe ser la misma que usa la base |

**Variables normales** (en `cloudflare/api/wrangler.jsonc`):

| Nombre | Para qué sirve |
|---|---|
| `FRONTEND_URL` | URL pública del frontend (para CORS) |
| `COOKIE_SAMESITE` | `lax` |
| `TRUST_PROXY` | `1` |
| `VETRIA_CLAVE_CIFRADO_ACTIVA` | Qué clave cifra lo nuevo (`K1`) |
| `SUPABASE_URL` | URL del proyecto Supabase |

**Build del frontend:** `VITE_API_URL=/api`.

Base de datos: en producción el backend usa `DATABASE_URL` tal cual. Con el pooler en modo transacción (puerto 6543) cada consulta hace varios viajes y, con el contenedor lejos de us-east-2, se nota. Recomendado para la prueba: en `DATABASE_URL` usar el pooler en modo sesión (puerto 5432) con `connection_limit=5`. Es un valor a ajustar, no un cambio de código.

## Archivos listos

- `backend/Dockerfile` y `backend/.dockerignore`: imagen del backend (no corre migraciones).
- `cloudflare/api/`: Worker de la API (`wrangler.jsonc`, `src/index.js`, `package.json`).
- `frontend/wrangler.jsonc` y `frontend/worker/index.js`: Worker del frontend con fallback de la SPA a `index.html` y proxy `/api`.
- `frontend/.env.production.example`.
- `.gitignore` revisado (`.env*`, `.dev.vars`, `.wrangler/`).

## Pasos en orden

| # | Paso | Quién | ¿Reversible? |
|---|---|---|---|
| 1 | Decidir: ¿pagar Workers Paid? ¿dominio propio? ¿cuenta de Cloudflare a usar? | Vos | — |
| 2 | Crear/confirmar la base de la prueba y correr `accesos:local` con contraseñas propias | Yo, con tu OK | Sí |
| 3 | Crear el repo remoto y hacer el primer push (`SistemaLiq`) | Vos (o yo con tu OK explícito) | Parcial: lo subido queda en el historial |
| 4 | Instalar Docker Desktop en tu PC (Wrangler construye la imagen del contenedor; no está instalado) y entrar con `wrangler login` | Vos | Sí |
| 5 | `npm install` en `cloudflare/api`, cargar los secretos y `wrangler deploy` (crea el Worker y el contenedor) | Yo, con tu OK | Sí (se borra el Worker) |
| 6 | En `frontend`: `npm run build` con `VITE_API_URL=/api` y `wrangler deploy` | Yo, con tu OK | Sí |
| 7 | Ajustar `FRONTEND_URL` con la URL real y volver a desplegar la API | Yo | Sí |
| 8 | Configurar Cloudflare Access con los emails | Vos (panel) o yo si conectás el conector | Sí |
| 9 | Probar login, un legajo, una liquidación y un recibo PDF; compartir el link | Vos | — |

## Qué falta probar

Nada se desplegó. `tsc` y el build pasan, pero no se verificó contra Cloudflare real: arranque del contenedor con `@cloudflare/containers`, paso de secretos al contenedor, tiempo de despertar, el proxy `/api` y la protección con Access en `workers.dev`. Tampoco se confirmó que `wrangler deploy` construya la imagen sin Docker local (suponemos que lo necesita).
