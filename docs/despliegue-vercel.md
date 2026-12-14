# Prueba rápida en Vercel

Esto es **solo para que los compañeros prueben la app**, gratis y en pocos minutos. El destino de producción sigue siendo Cloudflare (`docs/despliegue-cloudflare.md`); nada de lo de Cloudflare se tocó.

## Cómo queda armado

**Un solo proyecto de Vercel, un solo sitio.** El frontend se sirve en `/` y la API corre como función Node en `/api/*`. Como el navegador ve un único dominio, las cookies de sesión, CORS y CSRF andan igual que en el plan de Cloudflare (cookie `SameSite=Lax`, sin CORS cruzado).

Se eligió un proyecto y no dos (uno por frontend y otro por backend) porque con dos habría dos dominios: haría falta `SameSite=None`, CORS con credenciales y dos juegos de variables. Con uno, el frontend ya usa `VITE_API_URL=/api` y alcanza.

### Qué se agregó al repo

| Archivo | Para qué |
|---|---|
| `vercel.json` | Dice cómo instalar y construir, qué carpeta publicar (`frontend/dist`) y los rewrites: `/api/*` va a la función; todo lo demás va a `index.html` (así andan las rutas de la SPA al recargar). |
| `api/index.ts` | La función. Usa la misma app de Express (`crearApp()`), sin `listen`, y le saca el prefijo `/api` al pedido. Si no están cargadas, pone por defecto `NODE_ENV=production`, `COOKIE_SAMESITE=lax`, `TRUST_PROXY=1` y `VETRIA_POOLER=transaccion`. |
| `package.json` + `package-lock.json` (raíz) | Solo lista lo que necesita la función (mismas versiones que `backend/package.json`) y el comando de build. Si se actualiza una dependencia del backend, hay que repetirla acá. Local y Cloudflare no lo usan. |
| `tsconfig.json` (raíz) | Solo para chequear tipos de `api/index.ts`. Usa `module: Node16`, igual que `backend/tsconfig.json`, para que los `import()` dinámicos no se conviertan en `require`. |
| `.nvmrc` y `engines.node = "22.x"` (raíz) | Fijan Node 22 en Vercel (según su documentación, `engines.node` pisa el valor del panel y Vercel usa la última 22.x). Node 22.12 o más puede cargar paquetes ESM con `require`. Es la misma versión mayor del Dockerfile de Cloudflare. Si en Vercel el error persiste, revisar en Settings > General > Node.js Version que diga 22.x. |
| `backend/prisma/schema.prisma` | Se agregó `binaryTargets = ["native", "rhel-openssl-3.0.x"]` para que el motor de consultas de Prisma para Linux viaje dentro de la función. En local no cambia nada. |
| `backend/src/app.ts` | Si falta `FRONTEND_URL`, usa la URL de producción del proyecto (`VERCEL_PROJECT_PRODUCTION_URL`) para CORS. Con `FRONTEND_URL` cargada, se comporta como siempre. |

### Por qué la API se cayó al arrancar y cómo se evitó

`pdfkit` usa `fontkit`, que es un paquete ESM. En CommonJS, un `require()` de un paquete ESM falla en versiones de Node viejas (`ERR_REQUIRE_ESM`), y como el backend importaba `pdfkit` al arrancar, caía toda la API, no solo el PDF. Ahora:
- `backend/src/liquidacion/reciboPdf.ts` carga `pdfkit` **recién al generar un recibo**, y lo hace con `new Function("url", "return import(url)")` sobre el archivo ESM de pdfkit (`pdfkit.node.mjs`). Así ningún compilador (el de Vercel incluido) puede convertir ese `import()` en `require()`. Si el PDF fallara, el resto de la app sigue andando.
- `vercel.json` incluye en la función a `pdfkit` y todas sus dependencias (`fontkit`, `linebreak`, `png-js`, `restructure`, `brotli`, `dfa`, `fflate`, `unicode-properties`, `unicode-trie`, `base64-js`, `@noble/*`) para que estén en `/var/task` aunque el rastreo automático no las vea.
- Los dos `tsconfig` usan `module: Node16` (con `CommonJS` TypeScript convertía `import()` en `require`).
- Node queda fijado en 22.x (ver tabla de arriba).
- Se revisaron las demás dependencias del backend (`exceljs`, `csv-parse`, `zod`, `csrf-csrf`, `express-rate-limit`, `@supabase/supabase-js`, `ws`, `multer`, `decimal.js`, `@prisma/client`): todas traen versión CommonJS y se cargan con `require`; solo `pdfkit` dependía de ESM puro.

### Cómo se conecta a la base

La función usa el pooler de Supabase en **modo transacción** (puerto 6543, `pgbouncer=true`, `connection_limit=1`). `urlDeBase()` ya respeta `NODE_ENV=production` y `VETRIA_POOLER=transaccion`, así que no cambia nada ahí. La función no corre migraciones: la base ya está migrada.

### Límites de Vercel (plan gratuito) y qué significan

- **Tamaño de la función: 250 MB descomprimida** (lo indica la página de limitaciones de la documentación). Prisma + exceljs + pdfkit entran holgados. Si el build falla por tamaño, se avisa en el log.
- **Tiempo máximo:** se fijó en 60 segundos por pedido (`maxDuration`). Alcanza para liquidar y exportar; una liquidación enorme podría pasarse.
- **Archivos subidos: 4,5 MB como máximo por pedido** (límite de Vercel para el cuerpo del pedido). La app acepta hasta 5 MB, así que un Excel/CSV de entre 4,5 y 5 MB falla en Vercel con error 413. Para la prueba no debería importar.
- **Disco:** no se usa. Las importaciones se leen en memoria (multer) y los PDF/Excel se arman en memoria y se devuelven al instante. `ws` solo es el transporte de Supabase y anda en Node.
- **Región:** por defecto la función corre en `iad1` (Virginia), cerca de la base en Supabase us-east-2. Conviene no cambiarla.
- Primer pedido tras un rato sin uso: tarda un poco más (arranque en frío).

Pendiente de confirmar en la práctica: que el motor de Prisma y los datos de pdfkit queden dentro de la función (se pidió incluirlos con `includeFiles`). Se ve en el primer despliegue: si falla, el log lo dice claro.

## Variables de entorno que carga Franco en Vercel

Se cargan en el proyecto > Settings > Environment Variables (marcar **Production**). Solo los nombres; los valores salen de `backend/.env`.

| Variable | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión a la base. Tiene que ser la del **pooler en modo transacción**: puerto `6543`, con `?pgbouncer=true&connection_limit=1`. |
| `SUPABASE_URL` | Dirección del proyecto de Supabase (login). |
| `SUPABASE_ANON_KEY` | Clave pública de Supabase para el login. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave de administración de Supabase (cerrar sesión global, crear cuentas). **Secreta.** |
| `CSRF_SECRET` | Secreto que firma los tokens anti-CSRF. Puede ser el mismo que en local o uno nuevo. **Secreta.** |
| `VETRIA_CLAVE_CIFRADO_K1` | Clave que cifra CBU y alias. **Tiene que ser la misma que ya usa la base**, si no los datos cifrados no se pueden leer. **Secreta.** |
| `VETRIA_CLAVE_CIFRADO_ACTIVA` | Cuál clave usa para cifrar: `K1`. |

Opcionales: `FRONTEND_URL` (URL del sitio, ej. `https://<proyecto>.vercel.app`; si falta se usa la del proyecto) y `DIRECT_URL` (no hace falta en Vercel: solo la usan las migraciones).

Marcar como **Sensitive** las tres secretas y la URL de la base.

## Pasos, en orden

1. **Claude (cuando Franco apruebe):** crea el proyecto en Vercel conectado al repo `SistemaLiq`, rama `main`, con la raíz del repo como carpeta del proyecto. Los comandos de build salen de `vercel.json`.
2. **Franco:** sube a GitHub los cambios (`git push`) cuando valide en local; Vercel despliega solo por cada push a `main`.
3. **Franco:** carga las variables de arriba (los valores secretos los carga él; Claude no los ve).
4. **Franco:** en el proyecto, **Settings > Deployment Protection**, deja activa **Vercel Authentication** (ver riesgos).
5. **Franco:** vuelve a desplegar (Deployments > ⋯ > Redeploy) para que tome las variables.
6. **Franco:** abre `https://<proyecto>.vercel.app/api/health/db`: debe mostrar `{"status":"ok","db":"connected"}`. Después entra a la app y prueba el login.
7. **Franco:** crea las cuentas de los compañeros (ver abajo).

## Riesgos y cuidados

- **La URL es pública.** Cualquiera que la conozca llega a la pantalla de login. Activar **Vercel Authentication** (viene activada por defecto en proyectos nuevos): solo entran personas con cuenta de Vercel invitadas al equipo. Es lo mínimo recomendable. La **contraseña de despliegue** (Password Protection) de Vercel requiere un plan que no es el gratuito (según la CLI, "requiere un plan elegible"): si no aparece en Settings, no insistir. Si los compañeros no tienen cuenta de Vercel, la alternativa es dejar la protección desactivada solo mientras se prueba y desplegar sin datos reales.
- **La base tiene datos demo y cuentas con contraseña común** (las que crea `npm run accesos:local`, con una sola contraseña guardada en `backend/.env.demo`). Con la URL abierta, esas cuentas son un riesgo. **No compartir esa contraseña.** Los datos son de demostración: no cargar datos reales de personas en esta prueba.
- **Cada compañero con su cuenta y su contraseña.** Franco entra como Superadmin (con la contraseña de `backend/.env.demo`, que lee él), abre **Equipo** y da de alta a cada compañero con su email y una contraseña inicial propia (la pantalla pide mínimo 10 caracteres), y se la pasa por un canal privado. Los permisos se dan según lo que cada uno tenga que probar. Cuando todos tengan cuenta propia, conviene dar de baja las cuentas demo que no se usen. `accesos:local` solo se usa para recrear las cuentas demo en la base; no genera ni muestra contraseñas.
- **Hay un solo entorno:** esta prueba usa la misma base de Supabase que el trabajo local. Lo que los compañeros carguen queda ahí.
- Los **despliegues de vista previa** (ramas distintas de `main`) tienen otra URL y no tienen `FRONTEND_URL` propia: para la prueba se usa solo el de producción.
- Cuando se pase a Cloudflare, este despliegue se puede borrar sin afectar nada: borrar el proyecto en Vercel.
