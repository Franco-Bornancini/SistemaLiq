# VETRIA: backend base (sesión S2)

Express 5 + Prisma 6.19.3 + Zod 4. Capas `routes / services` (sin `controllers`: los handlers son de una línea y validan con Zod; ver "Diferencias con FixFlota"). El modelo de datos está en `modelo-de-datos.md`.

## Cómo correrlo

```
cd backend
npm run dev            # ts-node-dev en http://localhost:3000
npm test               # unitarias (vitest): módulos, diff de auditoría, CUIT
npm run db:acceso      # acceso, aislamiento y borde HTTP contra la base real (necesita el demo)
npx tsc --noEmit
```

Variables (`.env.example`): `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FRONTEND_URL` (orígenes separados por coma, para CORS con credentials), `CSRF_SECRET`, y `SUPABASE_SERVICE_ROLE_KEY` (solo para el logout global; en la próxima sesión, para crear cuentas de Auth).

## Cadena de middlewares

```
requireAuth                → cookie httpOnly sb-access-token → Supabase getUser → req.usuario
resolveEmpresaActiva       → header X-Empresa-Id, valida MEMBRESÍA real (nunca confía en el id) → req.empresaActiva
requireEmpresaActiva       → exige que haya una empresa (un superadmin sin header tiene que elegir)
requirePermiso("clave")    → permisos ya resueltos en una sola consulta; DENY gana; superadmin bypassea
requireModulo("CODIGO")    → módulo activo para la empresa (empresa > grupo > apagado); aplica también a superadmin
```

`csrfProtection` (doble envío, header `X-CSRF-Token`) corre globalmente antes de las rutas; GET, HEAD y OPTIONS pasan solos. Sin sesión de CSRF aleatoria (ver wiki `fixflota-csrf-race-condition-psid`).

## Endpoints

| Ruta | Quién | Notas |
|------|-------|-------|
| `GET /health`, `GET /health/db`, `GET /csrf-token` | público | |
| `POST /auth/login` | público (rate limit 10 / 15 min) | `identificador` = DNI o email. Mismo mensaje si falla el usuario o la contraseña |
| `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | sesión | `/auth/me` devuelve empresas con **permisos y módulos ya resueltos** |
| `GET /empresas`, `GET /empresas/:id` | por membresía | Superadmin todas, admin de grupo las de su holding, usuario de empresa la suya. Ajena = 404 |
| `POST/PUT /empresas`, `PATCH /empresas/:id/estado`, `DELETE /empresas/:id` | superadmin | Alta clona los roles plantilla; CUIT con dígito verificador; baja bloqueada si tiene legajos |
| `GET /grupos`, `POST/PUT /grupos` | lectura por membresía, escritura superadmin | |
| `GET /modulos`, `GET /modulos/activos` | sesión (+ empresa activa) | |
| `GET /modulos/grupos/:id/activaciones` | grupos que el usuario ve | Otro grupo = 404 |
| `PUT /modulos/activaciones` | superadmin | Grupo **o** empresa, nunca ambos |
| `GET /usuarios`, `GET /usuarios/:id` | `usuarios.ver` | Solo de la empresa activa |
| `GET /roles`, `GET /permisos` | `roles.ver` | Roles de la empresa activa (copias de plantilla) |
| `GET /auditoria` | `auditoria.ver` | Filtrada a la empresa activa, paginada por cursor |

Errores: `ServiceError`/`AuthError` con `statusCode` se traducen en el manejador global; `ZodError` da 400 con detalles; CSRF inválido da 403. Los ids BigInt salen como string.

## Decisiones

- **Permisos por `clave`** (`legajos.ver`), no por nombre visible.
- **Camino rápido de permisos:** membresía, rol, empresa suspendida y permisos salen de **una** consulta SQL (cada consulta es un viaje al pooler). Replica la regla de FixFlota: directa gana sobre la de grupo, congelado usa el snapshot, ALLOW suma y DENY resta.
- **403 vs 404:** una empresa a la que no pertenecés responde 403 (la elegiste vos en el selector); un recurso de otra empresa pedido por id responde 404 desde los services, para no revelar que existe.
- **Activar módulos y alta/baja de empresas son solo del superadmin.** Un admin de empresa no puede cambiar lo que tiene contratado ni tocar otras empresas.
- **Auditoría:** `registrarActividad` recibe `idempresa`; el diff compara valores normalizados (vacío = null, fechas por valor) para no inventar cambios.
- **Cliente de Supabase perezoso:** los scripts y tests que no tocan Auth no necesitan las variables.

## Diferencias con FixFlota

- Sin capa `controllers`: handlers de una línea en `routes/`. Si algún endpoint crece, se extrae.
- `requireModulo` no existe en FixFlota.
- `/grupos` en lugar de `/empresas_grupos`; las rutas de la empresa activa (`/usuarios`, `/roles`, `/auditoria`) cuelgan de la raíz.
- Auditoría con `idempresa` y las acciones `CONSULTA_SENSIBLE`, `CIERRE`, `REAPERTURA` e `IMPORTACION`.
- Sin `serverTiming` ni portal de proveedores.

## Pendiente (sesión siguiente)

- **Alta y edición de usuarios, edición de roles con cascada** y excepciones ALLOW/DENY: necesitan `SUPABASE_SERVICE_ROLE_KEY` para crear cuentas de Auth. La lectura ya está.
- **Prueba de login real.** El demo no tiene cuentas de Supabase Auth (`usuarios.auth_id` nulo), así que el flujo completo de cookies no se probó con una sesión real. Lo cubierto: 401 sin sesión, 403 sin CSRF, resolución de membresía y permisos a nivel de service contra la base.
- **Consulta sensible:** falta el helper que registra `CONSULTA_SENSIBLE` al leer datos bancarios o documentos (se usa recién en legajos, S4).
- **Despliegue:** dónde corre este backend en producción sigue abierto (Vercel tiene límites de ejecución).
