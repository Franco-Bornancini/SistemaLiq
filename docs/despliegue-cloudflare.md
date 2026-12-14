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

**Secretos del Worker `vetria-api`** (panel de Cloudflare > Worker > Settings > Variables and Secrets, tipo *Secret*; no van al repo):

| Nombre | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión de la app a Supabase (pooler) |
| `DIRECT_URL` | Conexión directa, solo para migraciones (el contenedor no migra, pero Prisma la declara) |
| `CSRF_SECRET` | Firma de los tokens CSRF |
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_ANON_KEY` | Clave pública de Supabase (verificaciones) |
| `SUPABASE_SERVICE_ROLE_KEY` | Crear cuentas y cerrar sesión global en Supabase Auth |
| `VETRIA_CLAVE_CIFRADO_K1` | Clave que cifra CBU/alias. **Si se pierde, esos datos no se recuperan**; debe ser la misma que usa la base |
| `FRONTEND_URL` | URL pública exacta del frontend (para CORS), ej. `https://vetria-web.<tu-cuenta>.workers.dev` |

**Variables fijas** (ya en `cloudflare/api/wrangler.jsonc`, sin valores sensibles): `COOKIE_SAMESITE=lax`, `TRUST_PROXY=1`, `VETRIA_CLAVE_CIFRADO_ACTIVA=K1`.

**Build del frontend** (Worker `vetria-web` > Settings > Build > *Build variables*): `VITE_API_URL=/api`. Es una variable de *build*, distinta de las de ejecución.

Por qué `FRONTEND_URL` y `SUPABASE_URL` van como secretos: un deploy desde GitHub reaplica las `vars` del `wrangler.jsonc` y puede pisar las variables comunes cargadas a mano en el panel; los secretos no se pisan (la documentación no lo dice de forma explícita; confirmarlo en el primer deploy).

Base de datos: en producción el backend usa `DATABASE_URL` tal cual. Con el pooler en modo transacción (puerto 6543) cada consulta hace varios viajes y, con el contenedor lejos de us-east-2, se nota. Recomendado para la prueba: en `DATABASE_URL` usar el pooler en modo sesión (puerto 5432) con `connection_limit=5`. Es un valor a ajustar, no un cambio de código.

## Despliegue automático desde GitHub (Workers Builds)

Cloudflare, conectado a tu GitHub, construye y despliega cada vez que se sube al repo. **Un solo repo (monorepo), dos Workers**, cada uno conectado al mismo repo con su propia carpeta raíz. En el panel: Workers & Pages > *Create* > *Import a repository*.

| | Worker `vetria-api` | Worker `vetria-web` |
|---|---|---|
| Nombre en el panel | `vetria-api` (debe ser **idéntico** al `name` del `wrangler.jsonc`, si no el build falla) | `vetria-web` (idem) |
| Root directory | `cloudflare/api` | `frontend` |
| Build command | *(vacío)* | `npm run build` |
| Deploy command | `npx wrangler deploy` (por defecto) | `npx wrangler deploy` (por defecto) |
| Build watch paths (incluir) | `cloudflare/api/*`, `backend/*` | `frontend/*` |
| Build variables | — | `VITE_API_URL=/api` |
| Preview builds (Branch control) | **Desactivar** | Desactivar para la prueba |
| Rama de producción | la que elijas (ver abajo) | la misma |

Notas:
- **Orden:** primero `vetria-api`; el frontend tiene un enlace a ese Worker y necesita que ya exista.
- **Rama de producción:** la local se llama `master` y el repo remoto vacío no tiene rama. Elegir una (recomiendo `main`: `git push -u origin master:main`) y poner esa misma en *Branch control*. Cada push a ella despliega; las demás ramas no hacen nada con previews desactivados.
- Los Workers con contenedor no generan URL de vista previa y las ramas que no son de producción no actualizan la imagen, por eso se desactivan los previews de `vetria-api`.
- Node: `.nvmrc` con `22` en `frontend/` y `cloudflare/api/` (Workers Builds lo lee). `wrangler` está en el `package.json` de ambos para fijar la versión.
- `backend/Dockerfile` se construye dentro del propio build de Cloudflare: **no hace falta Docker en tu PC**. La documentación indica que los builds de Dockerfile pueden correr en Workers Builds; no encontré límites de tamaño o tiempo publicados.
- Migraciones de base: el deploy **no** las corre (ni `prisma migrate`). Se aplican aparte, a mano, cuando cambie el esquema.

## Archivos listos

- `backend/Dockerfile` y `backend/.dockerignore`: imagen del backend.
- `cloudflare/api/`: Worker de la API (`wrangler.jsonc`, `src/index.js`, `package.json` + lock, `.nvmrc`).
- `frontend/wrangler.jsonc`, `frontend/worker/index.js`, `frontend/.nvmrc`: Worker del frontend (SPA con fallback a `index.html` + proxy `/api`).
- `frontend/.env.production.example`: referencia; en Cloudflare la variable va en el panel.
- `.gitignore`: ignora todo `.env*` (salvo los `*.example`), `.env.demo`, `.dev.vars` y `.wrangler/`. Antes del primer push conviene correr `git ls-files | grep -i env`: solo deben aparecer los `.example`.

## Pasos en orden

| # | Paso | Quién | ¿Reversible? |
|---|---|---|---|
| 1 | Decidir: Workers Paid (hace falta para contenedores), dominio propio, rama de producción | Vos | — |
| 2 | Revisar que ningún `.env` esté versionado y crear el repo `SistemaLiq` (vacío ya existe) | Yo verifico; vos aprobás | — |
| 3 | `git remote add` y primer `git push` | Yo, solo con tu OK explícito (o vos) | Parcial: lo subido queda en el historial |
| 4 | Crear la base de prueba y correr `accesos:local` con contraseñas propias | Yo, con tu OK | Sí |
| 5 | En Cloudflare: importar el repo como Worker `vetria-api` con los datos de la tabla, y **cargar los secretos antes del primer deploy** | Vos en el panel (o yo si autorizás el conector) | Sí |
| 6 | Primer deploy de `vetria-api` (push o *Retry build*); mirar el log | Vos | Sí (se borra el Worker) |
| 7 | Importar el mismo repo como `vetria-web` con la `VITE_API_URL` y primer deploy | Vos | Sí |
| 8 | Cargar `FRONTEND_URL` con la URL real de `vetria-web` y reintentar el deploy de la API | Vos | Sí |
| 9 | Configurar Cloudflare Access con los emails de tus compañeros | Vos (panel) | Sí |
| 10 | Probar login, un legajo, una liquidación y un recibo PDF; recién ahí compartir el link | Vos | — |

## Qué falta probar

Nada se desplegó. `tsc` y el build pasan, pero no se verificó contra Cloudflare real: el build del contenedor dentro de Workers Builds, el arranque con `@cloudflare/containers`, el paso de secretos al contenedor, que los secretos sobrevivan a cada deploy, el tiempo de despertar, el proxy `/api` y la protección con Access en `workers.dev`. Tampoco se confirmó que Workers Builds instale solo las dependencias de la carpeta raíz (se espera que sí).
