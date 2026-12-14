# VETRIA: soporte, modalidades de venta y acceso del equipo

Backend. Es la referencia operativa de `modelo-dos-ramas.md` (el diseño y las preguntas abiertas están ahí). Complementa `modelo-de-datos.md` (§4.1) y `backend-base.md`. La prueba que lo cubre es `npm run db:soporte`; los dos recorridos también están en `db:acceso`, `db:sesion`, `db:liquidacion` y `db:legajos`.

> Reemplaza la versión anterior (perfiles "Soporte de liquidación" y "Administrador de cuenta"). **Ya no hay un perfil de soporte**: soporte es lo que hace el mismo equipo de Vetria con las empresas en autogestión.

## 1. Las dos formas de venta

`empresas.modalidad` (`TERCERIZADA` | `AUTOGESTION`, por defecto `AUTOGESTION`) dice cómo se opera cada empresa. Desde el modelo de dos ramas **también decide qué puede hacer el equipo de Vetria** en ella:

| | Tercerizada | Autogestión |
|---|---|---|
| Quién liquida | El equipo de Vetria | La empresa cliente |
| El equipo en la empresa | **Opera**: todos los permisos de su rol (limitados a sus módulos) | **Soporte, solo lectura**: explica, enseña, mira datos si hubo un problema |
| El cliente | Si se le da acceso, por ejemplo para cargar novedades | Administrador y usuarios propios |
| Aislamiento | Cada empresa ve solo lo suyo (`X-Empresa-Id` ajeno = 403, `/empresas/:id` ajeno = 404) | Igual |

Quién la cambia: el superadmin, o un miembro del equipo con `puedeGestionarEmpresas` y la empresa en su cartera (`PUT /empresas/:id` con `modalidad`). Queda en la auditoría. Un administrador de la empresa cliente **no** la cambia.

## 2. El equipo de Vetria (rama 1)

- **Superadmin**: 1 o 2 (el dueño). Ve y opera todo. `usuarios.es_superadmin = true` (sin endpoint: se hace en la base).
- **Miembro del equipo**: usuario con una fila en `equipo_miembros`, con
  - **cartera** (`equipo_cartera`): grupos (cubre todas sus empresas, también las futuras) y/o empresas sueltas;
  - **módulos** (`equipo_modulos`): los que puede ver;
  - rol **"Equipo de Vetria"** (plantilla 7, ámbito EQUIPO, no se clona en las empresas);
  - dos permisos de alta: `puedeGestionarEmpresas`, `puedeGestionarGrupos`.

No es miembro de la empresa del cliente: no figura en `GET /usuarios` del cliente y su acceso se resuelve **por cartera**. Lo que no está en su cartera es invisible (403 con `X-Empresa-Id`, 404 por id, ausente de `GET /empresas` y `GET /grupos`). Una fila de **empresa** no cubre al resto de su grupo.

Lo que puede hacer en una empresa de su cartera:

- **Módulos** = los de la empresa ∩ los suyos (`requireModulo`, `GET /modulos/activos` y `/auth/me`).
- **Permisos** = los del rol, sin los de módulos que no tiene, y en **autogestión** solo lectura (`.ver` y `legajos.ver_remuneracion`; sin recibos, auditoría, CBU en claro, documentos ni exportar).
- **Alcance «todas las empresas»** (`equipo_miembros.alcance_empresas = TODAS_LECTURA`, lo asigna el superadmin): además ve cualquier otra empresa o grupo y actúa según su rol y módulos (tercerizada opera, autogestión solo mira), registrando `ACCESO_EQUIPO` (`via: lectura_global`). Editar datos de empresas y grupos sigue exigiendo cartera. Ver `modelo-dos-ramas.md` §3.
- Anti-escalada: no puede dar a un usuario del cliente un rol con permisos que él mismo no tiene en esa empresa.

### Administración (solo superadmin)

`GET /equipo`, `GET /equipo/:idusuario`, `POST /equipo` (crea la cuenta de Auth y el usuario y los configura), `PUT /equipo/:idusuario` (reemplaza módulos, cartera, rol y permisos de alta), `DELETE /equipo/:idusuario` (lo saca del equipo; el usuario sigue existiendo). Auditoría módulo `Equipo`.

Cuerpo de `POST` y `PUT`: `{ modulos: ["LIQUIDACION", ...], cartera: { grupos: [ids], empresas: [ids] }, puedeGestionarEmpresas?, puedeGestionarGrupos?, idrol? }` (el `POST` suma `nmusuario`, `nombreCompleto`, `email`, `dni?`, `telefono?`, `password` de 10+ caracteres).

### Altas sin ser superadmin

- `POST /empresas` y `POST /empresas/resumen`: `puedeGestionarEmpresas` y **grupo en su cartera por fila de grupo** (si no, 404). Los módulos que marque no pueden exceder los suyos (403).
- `PUT /empresas/:id`: `puedeGestionarEmpresas` y la empresa en su cartera. Mudarla a otro grupo exige también ese grupo en su cartera.
- `POST /grupos`: `puedeGestionarGrupos`. El grupo creado entra solo en la cartera de quien lo creó. `PUT /grupos/:id` exige además el grupo en su cartera.
- Siguen siendo solo del superadmin: baja y suspensión de empresas, `PUT /modulos/activaciones`, administrar el equipo.

## 3. Auditoría: `ACCESO_EQUIPO`

Antes `ACCESO_SOPORTE` (se renombró con `ALTER TYPE ... RENAME VALUE`: las filas históricas no se tocaron, solo cambia cómo se leen).

**Cada entrada del equipo a una empresa en la que no es miembro queda registrada** en la auditoría de esa empresa (módulo `Empresas`, `idRegistro` = id de la empresa): quién (`actorNombre`, `actorEmail`, `idusuarioActor`), cuándo, a qué empresa y desde qué `ip`. `cambios` lleva `{ modalidad, via }` con `via` = `cartera` (miembro del equipo) o `superadmin`. Ningún dato de la empresa.

- **Una por usuario + empresa por hora**, con memoria del proceso y, si no está, la base.
- **Registrar es parte del acceso:** si la escritura falla, la request falla (500).
- Un superadmin que además es miembro real de la empresa no genera registro.
- El cliente lo ve con `GET /auditoria?accion=ACCESO_EQUIPO` (`auditoria.ver`, que tiene el administrador de empresa).

## 4. Empresas cliente (rama 2)

- Vetria da de alta empresa o grupo y marca los **módulos habilitados**.
- El administrador de la empresa arma roles y asigna a su gente **solo dentro de lo habilitado**: `POST /roles` y `PUT /roles/:id` devuelven 400 si el rol suma permisos de un módulo que la empresa no tiene (los permisos que el rol ya traía no se tocan).
- Roles plantilla de empresa (se copian al crear la empresa): Administrador de empresa, Liquidador, Operador de novedades, Consulta y **Colaborador** (reservado para el portal: `portal.ver_recibo`, `portal.ver_perfil`; todavía sin pantallas).

### Alta de empresa con módulos y chequeo previo

- `POST /empresas/resumen`: mismas validaciones que el alta, **no guarda nada**, devuelve:
  `{ empresa: {idgrupo, nmgrupo, nmempresa, razonSocial, cuit, modalidad, telefono, email}, rolesPlantilla: [...], modulos: { definidos, habilitados: [{codigo, nmmodulo}], heredadosDelGrupo: [...], apagados: [...], activosResultantes: [codigos] }, avisos: [...] }`.
- `POST /empresas`: crea y devuelve la empresa (campos de siempre) **más `resumen`** con ese mismo formato. Cuerpo: los campos de siempre y `modulos?: ["LIQUIDACION", ...]`.
- Con `modulos`: esa lista es la verdad. Se activan para la empresa y los que el grupo tenga activos y no estén en la lista quedan apagados para ella. Sin `modulos`: hereda lo del grupo (aviso en el resumen).

## 5. Panel de cartera

`GET /cartera?idgrupo=&modalidad=` (superadmin y equipo; el resto 403). Una fila por empresa de la cartera y totales. Solo agregados: `idempresa`, `nmempresa`, `idgrupo`, `nmgrupo`, `modalidad`, `activa`, `modulos`, `usuariosActivos`, `ultimoIngreso`, `ultimoPeriodoLiquidado` (`{anio, mes}`: la última liquidación cerrada), `liquidacionesAbiertas` (preliquidadas o reabiertas), `liquidacionesConError` (abiertas con algún legajo con error), `novedadesSinAprobar` (de períodos abiertos). Los campos de liquidación son `null` si el miembro no tiene el módulo LIQUIDACION; `novedadesSinAprobar`, si no tiene PRESENTISMO ni IMPORTACION.

## 6. Qué cambia para el frontend

Ver la lista completa en el reporte de la sesión; resumen:

- `GET /auth/me`: `equipo` (null salvo miembros del equipo; trae `modulos`, `cartera`, `puedeGestionarEmpresas`, `puedeGestionarGrupos`); cada empresa trae `acceso` (`'membresia'` | `'equipo'`) y `soloLectura`; `modulos` ya viene recortado para el equipo.
- Rutas nuevas: `/equipo`, `/cartera`, `POST /empresas/resumen`. `POST /empresas` acepta `modulos` y devuelve `resumen`.
- Auditoría: `ACCESO_SOPORTE` pasó a `ACCESO_EQUIPO`; `cambios` ahora trae `{modalidad, via}`.
- Retirados los roles "Soporte de liquidación" y "Administrador de cuenta"; nuevos "Equipo de Vetria" (no aparece en `GET /roles` de las empresas) y "Colaborador".
- `POST /empresas` y `PUT /empresas/:id` dejaron de ser de quien tenía `empresas.crear/editar` por grupo: ahora son del superadmin y del equipo con `puedeGestionarEmpresas`. `POST/PUT /grupos`, del superadmin y del equipo con `puedeGestionarGrupos`.

## 7. Procedimientos

**Alta de un cliente tercerizado.** Superadmin, o un miembro con `puedeGestionarEmpresas`, hace `POST /empresas/resumen` y, tras confirmar, `POST /empresas` con `modalidad: "TERCERIZADA"` y los módulos. El equipo liquida; si el cliente debe cargar novedades, se le crea un usuario "Operador de novedades".

**Alta de un cliente en autogestión.** Igual con `modalidad: "AUTOGESTION"`, y se crea al administrador del cliente con "Administrador de empresa". El cliente arma su equipo dentro de lo habilitado. El equipo de Vetria lo acompaña en solo lectura.

**Sumar a alguien al equipo.** `POST /equipo` (o `PUT` si ya existe) con sus módulos y su cartera. Surte efecto en la siguiente request: los permisos no se cachean.

**Atender un problema de datos en autogestión.** El miembro entra a la empresa (debe tenerla en su cartera). Queda `ACCESO_EQUIPO`. Si hace falta algo que la lectura no alcanza, lo resuelve el superadmin (pregunta abierta 1 de `modelo-dos-ramas.md`).

## 8. Datos de ejemplo (`npm run accesos:local`)

- `superadmin.local@vetria-demo.invalid`: superadmin.
- `equipo.vetria@vetria-demo.invalid`: miembro del equipo. Cartera: "Transporte Norte DEMO" (tercerizada) y toda la cuenta "Comercio Directo Demo" (autogestión); **no ve "Transporte Sur DEMO"**. Módulos: liquidación, importación, legajos y presentismo (sin reportes).
- `admin.estudio@vetria-demo.invalid`: administrador de la cuenta "Estudio Demo" (tercerizada).
- `admin.comercio@vetria-demo.invalid`: administrador de "Comercio DEMO" (autogestión).
- `liquidador.norte@vetria-demo.invalid`: usuario operativo (Liquidador) de "Transporte Norte DEMO".

Las contraseñas están en `backend/.env.demo` (no se imprimen ni se commitean). El script borra las cuentas de la estructura anterior (`admin.cuenta`, `soporte.liquidacion`), también de Supabase Auth.

## 9. Qué no cubre

- No hay endpoint para marcar a alguien como superadmin ni para administrar `usuario_grupo`: se hacen en la base.
- Un superadmin que entra a una empresa **suspendida** también queda registrado, pero la suspensión no lo frena. Un miembro del equipo sí queda frenado (como cualquier no superadmin).
- La deduplicación de una hora es por (usuario, empresa): una sesión de más de una hora deja un segundo registro, a propósito.
- El portal del colaborador no existe: el rol y sus permisos (`portal.*`) están reservados.
