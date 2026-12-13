# VETRIA: modelo de acceso en dos ramas

Propuesta de diseño y, a la vez, referencia del backend. Reemplaza a "Soporte de liquidación" y "Administrador de cuenta" de `soporte.md` (§2 y §3). Las pruebas que lo cubren son `npm run db:soporte`, `db:acceso`, `db:sesion`, `db:liquidacion` y `db:legajos`.

## 1. Las dos ramas

| | Rama 1: equipo de Vetria | Rama 2: empresas cliente |
|---|---|---|
| Quiénes | 1 o 2 superadmin (el dueño) y los miembros del equipo | Las personas de cada empresa o grupo |
| Qué ven | Solo su **cartera** (grupos y empresas asignados), con **los módulos** que el superadmin les dio | Su empresa (o las de su grupo) |
| Cómo entran | `equipo_miembros` + `equipo_cartera` + `equipo_modulos`. **No son miembros** de la empresa del cliente | `usuario_empresa` / `usuario_grupo` con un rol de la empresa |
| Auditoría | Cada entrada a una empresa en la que no son miembros queda como `ACCESO_EQUIPO` | La actividad normal de siempre |
| Quién los administra | El superadmin | El administrador de la empresa, **solo dentro de lo que Vetria habilitó** |

No existe un perfil de "soporte". Soporte es lo que hace el mismo equipo según la modalidad de la empresa:

| Modalidad | Qué hace el equipo con su cartera |
|---|---|
| `TERCERIZADA` | **Liquida**: todos los permisos operativos de su rol, limitados a sus módulos |
| `AUTOGESTION` | **Mira**: solo lectura (explicar, enseñar, ver datos si hubo un problema); sin CBU, documentos, recibos ni auditoría del cliente |

El superadmin sigue sin límites (ve todo, opera todo), y lo registrado en auditoría también lo alcanza.

## 2. Roles plantilla (ids estables, nunca se renumeran)

| id | Rol | Ámbito | Qué es |
|---|---|---|---|
| 1 | Administrador de empresa | EMPRESA | Todo menos plataforma (`empresas.crear/editar/eliminar`, `grupos.crear/editar/eliminar`, `modulos.editar`) |
| 2 | Liquidador | EMPRESA | Operativo de liquidación (sin cambios) |
| 3 | Operador de novedades | EMPRESA | Carga de novedades (sin cambios) |
| 4 | Consulta | EMPRESA | Solo lectura básica (sin cambios) |
| ~~5~~ | ~~Soporte de liquidación~~ | | **Retirado** (soft delete de la plantilla y de sus copias) |
| ~~6~~ | ~~Administrador de cuenta~~ | | **Retirado** |
| 7 | **Equipo de Vetria** | EQUIPO | Permisos operativos completos del equipo. No se clona en las empresas: se aplica por cartera |
| 8 | **Colaborador** | EMPRESA | Reservado para el portal del colaborador. Solo `portal.ver_recibo` y `portal.ver_perfil`. Sin pantallas todavía |

Los roles operativos (1 a 4 y los que la empresa cree) viven como **copias por empresa**: la empresa los edita a gusto, pero un rol solo puede llevar permisos de módulos que la empresa tiene habilitados (§4).

Permisos nuevos: `portal.ver_recibo` (75), `portal.ver_perfil` (76). Módulos nuevos del catálogo (reservados, sin rutas): `PORTAL` (7), `BENEFICIOS` (8), `DOCUMENTOS` (9).

### 2.1 Permisos del rol "Equipo de Vetria"

Todo lo del Liquidador, más lo necesario para acompañar a un cliente: `usuarios.ver/crear/editar`, `roles.ver`, `empresas.ver`, `grupos.ver`, `modulos.ver`, `auditoria.ver`, `recibos.*`, `periodos.reabrir`, `liquidaciones.reabrir/anular`.

En una empresa `AUTOGESTION` se reduce a lectura: solo claves `.ver` y `legajos.ver_remuneracion`, y se quitan `recibos.ver` y `auditoria.ver` (además de lo que el rol ya no tiene en claro: `legajos.ver_datos_bancarios`, `legajos.ver_documentos`, todo `.exportar`).

## 3. Cartera y módulos del equipo

Tres tablas nuevas, todas con RLS y baja lógica:

- `equipo_miembros (idusuario PK, idrol, puede_gestionar_empresas, puede_gestionar_grupos)`: quién es del equipo y qué altas puede hacer.
- `equipo_cartera (idusuario, idgrupo | idempresa)`: qué tiene asignado. Una fila de **grupo** cubre todas sus empresas, también las futuras. Una fila de **empresa** cubre solo esa.
- `equipo_modulos (idusuario, idmodulo)`: qué módulos puede ver.

Acceso efectivo de un miembro a una empresa:

- **Empresas visibles**: las de su cartera. Cualquier otra: 403 con `X-Empresa-Id`, 404 por id.
- **Módulos efectivos** = módulos activos de la empresa ∩ módulos del miembro. Lo aplican `requireModulo`, `GET /modulos/activos` y `/auth/me`.
- **Permisos efectivos** = permisos del rol, recortados por modalidad (§1) y sin las claves exclusivas de un módulo que no tiene (`liquidaciones.*` y `recibos.*` sin LIQUIDACION, `importaciones.*` sin IMPORTACION, `reportes.*` sin REPORTES).
- Si además es miembro real de la empresa (`usuario_empresa` / `usuario_grupo`), esa membresía gana y no hay recorte ni `ACCESO_EQUIPO`.

Altas del equipo sin ser superadmin:

- `puede_gestionar_empresas`: `POST /empresas` y `PUT /empresas/:id` **dentro de un grupo que tiene en cartera** (fila de grupo). Los módulos que marque no pueden exceder los suyos.
- `puede_gestionar_grupos`: `POST /grupos` y `PUT /grupos/:id`. El grupo nuevo entra solo en su cartera.
- Siguen siendo solo del superadmin: dar de baja o suspender empresas, activar o desactivar módulos de una empresa ya creada (`PUT /modulos/activaciones`), administrar el equipo.

## 4. Empresas cliente y módulos habilitados

- Vetria (superadmin o equipo con permiso) da de alta la empresa o el grupo y **marca los módulos** (`POST /empresas` con `modulos`).
- La empresa arma sus roles y asigna a su gente **solo dentro de lo habilitado**: `POST /roles` y `PUT /roles/:id` rechazan permisos de módulos no habilitados (400). La verificación de anti-escalada (nadie da lo que no tiene) sigue igual.
- Mapa permiso → módulo (cualquiera de la lista alcanza): `liquidaciones.*`, `recibos.*` → LIQUIDACION; `importaciones.*` → IMPORTACION; `reportes.*` → REPORTES; `novedades.*` → PRESENTISMO o IMPORTACION; `periodos.*` → PRESENTISMO, IMPORTACION o LIQUIDACION; `portal.*` → PORTAL.

## 5. Alta de empresa con módulos y verificación previa

"Todo siempre con un chequeo antes" se interpretó así: **el frontend pide un resumen y recién después crea**.

- `POST /empresas/resumen`: mismo cuerpo que el alta. Corre las mismas validaciones (permiso, grupo, CUIT duplicado, módulos permitidos) y **no guarda nada**. Devuelve qué se va a crear: la empresa, el grupo, los roles que se copian, los módulos que quedan activos (con su origen: `empresa` o `grupo`) y avisos.
- `POST /empresas`: crea y devuelve la empresa más el mismo `resumen`.
- `modulos` omitido = no se tocan activaciones (la empresa hereda las de su grupo, como antes). Con lista: se activan esos módulos para la empresa y los que el grupo tenga activos y no estén en la lista quedan **apagados para esa empresa** (fila de empresa con `activo: false`): la lista es la verdad.

## 6. Panel de cartera

`GET /cartera` (superadmin y equipo; el resto 403). Una fila por empresa de la cartera, solo datos agregados:

`idempresa`, `nmempresa`, `idgrupo`, `nmgrupo`, `modalidad`, `activa`, `modulos` (efectivos para quien mira), `usuariosActivos`, `ultimoIngreso`, `ultimoPeriodoLiquidado` (`{anio, mes}`), `liquidacionesAbiertas`, `liquidacionesConError`, `novedadesSinAprobar`.

Sin LIQUIDACION en sus módulos, el miembro no recibe los campos de liquidación (`null`); sin PRESENTISMO ni IMPORTACION, tampoco `novedadesSinAprobar`. Nunca hay nombres, documentos ni importes de empleados.

## 7. Administración del equipo (solo superadmin)

| Ruta | Qué hace |
|---|---|
| `GET /equipo` | Miembros con cartera y módulos |
| `POST /equipo` | Crea la cuenta (Auth + usuario) y la configura |
| `PUT /equipo/:idusuario` | Cambia módulos, cartera y permisos de altas (reemplaza lo anterior) |
| `DELETE /equipo/:idusuario` | Lo saca del equipo (el usuario no se borra) |

Todo queda en la auditoría (módulo `Equipo`).

## 8. Qué pasa con lo existente

- `AccionAuditoria.ACCESO_SOPORTE` → **`ACCESO_EQUIPO`** (`ALTER TYPE ... RENAME VALUE`: el historial no se toca, los registros viejos pasan a leerse con el nombre nuevo). Ahora lleva `cambios: {modalidad, via}` (`via`: `superadmin` o `cartera`).
- Roles 5 y 6 y todas sus copias: baja lógica. Quien tenía "Administrador de cuenta" pasa a "Administrador de empresa"; quien tenía "Soporte de liquidación" pierde ese acceso (se vuelve a dar por cartera). `usuario_grupo` de rol 6 pasa a rol 1.
- Seed idempotente: crea 7 y 8, los permisos y módulos nuevos, y agrega la copia de "Colaborador" a cada empresa existente.
- Cuentas demo: `admin.cuenta` y `soporte.liquidacion` se borran (usuario y Supabase Auth). Ver `soporte.md` §6.

## 9. Preguntas abiertas (no frenan la implementación)

1. **Autogestión: ¿solo lectura o puede operar?** Quedó en solo lectura (lo más seguro). Si el equipo tiene que cargar o corregir en nombre del cliente, hay que agregar un permiso por cartera ("operar en autogestión") o un modo temporal con vencimiento.
2. **¿El miembro del equipo puede crear usuarios de la empresa cliente?** Hoy sí (`usuarios.crear/editar` en su rol), por ejemplo para dar de alta al administrador del cliente. Confirmar.
3. **¿Se audita también el trabajo normal en una tercerizada?** Hoy sí: `ACCESO_EQUIPO` una vez por hora por usuario y empresa, en las dos modalidades. Podría limitarse a autogestión.
4. **¿Un grupo nuevo creado por el equipo lo ven otros miembros?** No: solo quien lo creó (y el superadmin). Se agrega a otros desde `PUT /equipo/:id`.
5. **Colaborador**: ¿en la misma empresa o con cuenta propia por persona (DNI)? Está reservado como rol de empresa; el vínculo con el legajo se define cuando se haga el portal.
6. **Superadmin que además es del equipo**: no hace falta; el superadmin ya ve todo.
