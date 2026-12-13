# VETRIA: backend base (sesión S2)

Express 5 + Prisma 6.19.3 + Zod 4. Capas `routes / services` (sin `controllers`: los handlers son de una línea y validan con Zod; ver "Diferencias con FixFlota"). El modelo de datos está en `modelo-de-datos.md`.

## Cómo correrlo

```
cd backend
npm run dev            # ts-node-dev en http://localhost:3000
npm test               # unitarias (vitest): módulos, diff de auditoría, CUIT
npm run db:acceso      # acceso, aislamiento y borde HTTP contra la base real (necesita el demo)
npm run db:soporte     # las dos ramas: equipo de Vetria (cartera, módulos, altas, panel) y empresas cliente, con login real; borra lo que crea
npm run db:sesion      # 59 verificaciones con cuentas REALES de Supabase Auth (necesita SUPABASE_SERVICE_ROLE_KEY); borra todo lo que crea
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
| `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | sesión | `/auth/me` devuelve empresas con **permisos, módulos y `modalidad` ya resueltos**, y por grupo los permisos del rol en el grupo |
| `GET /empresas`, `GET /empresas/:id` | por membresía | Superadmin todas, admin de grupo las de su holding, usuario de empresa la suya. Ajena = 404 |
| `POST/PUT /empresas` | superadmin, o `empresas.crear` / `empresas.editar` **en el grupo** (`usuario_grupo`) | Acepta `modalidad`. Grupo o empresa ajenos = 404. Alta clona los roles plantilla; CUIT con dígito verificador |
| `PATCH /empresas/:id/estado`, `DELETE /empresas/:id` | superadmin | Baja bloqueada si tiene legajos |
| `GET /grupos`, `POST/PUT /grupos` | lectura por membresía, escritura superadmin | |
| `GET /modulos`, `GET /modulos/activos` | sesión (+ empresa activa) | |
| `GET /modulos/grupos/:id/activaciones` | grupos que el usuario ve | Otro grupo = 404 |
| `PUT /modulos/activaciones` | superadmin | Grupo **o** empresa, nunca ambos |
| `GET /usuarios`, `GET /usuarios/:id` | `usuarios.ver` | De la empresa activa: membresía directa (`origen: 'empresa'`) y quienes entran por el grupo (`origen: 'grupo'`, p. ej. el equipo de Vetria). Los superadmin no figuran |
| `POST /usuarios` | `usuarios.crear` | Crea la cuenta de Supabase Auth y la fila en `usuarios` (contraseña inicial de 10+ caracteres que fija quien da el alta). Un admin no puede adoptar una cuenta existente (409); solo el superadmin vincula una cuenta existente |
| `PUT /usuarios/:id` | `usuarios.editar` | Nombre, teléfono y rol. Cambiar de rol descongela al usuario. Nadie se cambia el rol a sí mismo |
| `DELETE /usuarios/:id` | `usuarios.eliminar` | Saca al usuario **de la empresa activa**, no del sistema. Nadie se quita a sí mismo |
| `PATCH /usuarios/:id/estado` | superadmin | Activa o desactiva la cuenta completa (afecta a todas sus empresas) |
| `GET/PUT /usuarios/:id/permisos` | `usuarios.ver` / `usuarios.editar` | Excepciones ALLOW/DENY (`tipo: null` la quita). ALLOW exige tener ese permiso |
| `GET /roles`, `GET /permisos` | `roles.ver` | Roles de la empresa activa (copias de plantilla) |
| `POST/PUT/DELETE /roles` | `roles.crear` / `roles.editar` / `roles.eliminar` | `PUT` con `aplicarACascada` (ver abajo). No se borra un rol asignado (409) |
| `GET /auditoria` | `auditoria.ver` | Filtrada a la empresa activa, paginada por cursor. Incluye `ACCESO_EQUIPO` |

Errores: `ServiceError`/`AuthError` con `statusCode` se traducen en el manejador global; `ZodError` da 400 con detalles; CSRF inválido da 403. Los ids BigInt salen como string.

## Decisiones

- **Permisos por `clave`** (`legajos.ver`), no por nombre visible.
- **Camino rápido de permisos:** membresía, rol, empresa suspendida y permisos salen de **una** consulta SQL (cada consulta es un viaje al pooler). Replica la regla de FixFlota: directa gana sobre la de grupo, congelado usa el snapshot, ALLOW suma y DENY resta.
- **403 vs 404:** una empresa a la que no pertenecés responde 403 (la elegiste vos en el selector); un recurso de otra empresa pedido por id responde 404 desde los services, para no revelar que existe.
- **Activar módulos y la baja/suspensión de empresas son solo del superadmin.** El alta y la edición de empresas y grupos las hace también un miembro del equipo de Vetria con `puedeGestionarEmpresas` / `puedeGestionarGrupos` y el grupo en su cartera (`equipo.service.ts`). Un admin de empresa no puede cambiar lo que tiene contratado ni tocar otras empresas.
- **Dos ramas:** el equipo de Vetria entra por **cartera** (`equipo_cartera`) con módulos propios (`equipo_modulos`) y no es miembro de las empresas del cliente; las empresas cliente usan membresías y roles, dentro de los módulos habilitados. Ver `modelo-dos-ramas.md`.
- **Equipo y modalidad:** `empresas.modalidad` decide si el equipo opera (tercerizada) o solo mira (autogestión). Cada entrada a una empresa sin ser miembro deja `ACCESO_EQUIPO` (`accesoEquipo.service.ts`, llamado desde `resolveEmpresaActiva`). Todo en `soporte.md`.
- **Auditoría:** `registrarActividad` recibe `idempresa`; el diff compara valores normalizados (vacío = null, fechas por valor) para no inventar cambios.
- **Cliente de Supabase perezoso:** los scripts y tests que no tocan Auth no necesitan las variables.

## Rendimiento

Medir antes de tocar: `npx ts-node scripts/medir-rendimiento.ts` (usa las cuentas demo, no escribe datos de negocio) da por request el tiempo, las sentencias SQL y las llamadas a Supabase Auth. Con `--transaccion` mide como producción.

Desde Argentina contra `us-east-2` cada viaje a la base cuesta ~0,2 s.

- **Pooler:** en modo transacción (6543, `pgbouncer=true`) Prisma gasta 4 viajes por consulta (`BEGIN`, `DEALLOCATE ALL`, consulta, `COMMIT`). Fuera de producción `urlDeBase()` usa el modo sesión (5432) con `connection_limit=5`; `VETRIA_POOLER=transaccion` lo desactiva. El pooler de sesión admite pocas conexiones en total (15 por defecto): con varios procesos a la vez puede dar `MaxClientsInSessionMode`.
- **Consultas fijas:** `/auth/me` hace la misma cantidad con 1 o 50 empresas (`resolverPermisosDeEmpresas`, `modulosActivosDeEmpresas`). Nada de permisos ni módulos se cachea entre requests.
- **Sesión:** `getUser` (Supabase) y la lectura del usuario corren en paralelo; se confía solo en `getUser`. Validar el JWT localmente o cachear sesiones ahorraría ~0,2 s por request, pero un logout, una baja o un cambio de contraseña seguirían valiendo hasta que venza el token (1 h). No está hecho: requiere decisión.
- **Pendiente:** cada `include` de Prisma es una consulta más (legajos, detalle de legajo). Se puede bajar con la preview `relationJoins` o con SQL a mano.

El demo cargado antes de este cambio se completa con `npm run demo:completar` (idempotente).

## Diferencias con FixFlota

- Sin capa `controllers`: handlers de una línea en `routes/`. Si algún endpoint crece, se extrae.
- `requireModulo` no existe en FixFlota.
- `/grupos` en lugar de `/empresas_grupos`; las rutas de la empresa activa (`/usuarios`, `/roles`, `/auditoria`) cuelgan de la raíz.
- Auditoría con `idempresa` y las acciones `CONSULTA_SENSIBLE`, `CIERRE`, `REAPERTURA`, `IMPORTACION` y `ACCESO_EQUIPO`.
- Sin `serverTiming` ni portal de proveedores.

## Reglas de administración de usuarios y roles

- **Anti-escalada:** nadie puede dar, por rol o por excepción ALLOW, un permiso que no tiene en esa empresa. Un superadmin no está limitado.
- **El rol tiene que ser una copia de la empresa activa:** nunca una plantilla ni un rol de otra empresa (400).
- **Un superadmin es de la plataforma:** ningún admin de empresa lo ve ni lo toca (404).
- **Cascada de roles** (`PUT /roles/:id`, `aplicarACascada`, por defecto `true`):
  - `true`: la nueva versión llega a todos los usuarios con ese rol, incluso a los que habían quedado congelados en una edición anterior.
  - `false`: antes de pisar los permisos se fotografía la versión **vieja** para cada usuario en vivo y se lo marca congelado; los ya congelados conservan su foto. Un usuario nuevo del rol arranca siempre en vivo.
- **Un admin no puede sacarle `roles.editar` al rol que él usa** (se quedaría sin poder arreglarlo).
- **Transacciones:** el cliente de Prisma se crea con `timeout` de 30 s y `maxWait` de 15 s. El valor por defecto (5 s) vencía en un alta de empresa con la base lejos (P2028).

## Pendiente

- **Cambio de contraseña, recuperación y desactivación de sesiones** (hoy solo login, refresh y logout).
- **Invitación por email** en lugar de contraseña inicial fijada por quien da el alta.
- **Consulta sensible:** falta el helper que registra `CONSULTA_SENSIBLE` al leer datos bancarios o documentos (se usa recién en legajos, S4).
- **Consulta sensible:** falta el helper que registra `CONSULTA_SENSIBLE` al leer datos bancarios o documentos (se usa recién en legajos, S4).
- **Despliegue:** dónde corre este backend en producción sigue abierto (Vercel tiene límites de ejecución).
