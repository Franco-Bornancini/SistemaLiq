# VETRIA: soporte y modalidades de venta

Backend. Complementa `modelo-de-datos.md` (§4.1) y `backend-base.md`. La prueba que lo cubre es `npm run db:soporte`.

## 1. Las dos formas de venta

`empresas.modalidad` (enum `TERCERIZADA` | `AUTOGESTION`, por defecto `AUTOGESTION`) dice cómo se opera cada empresa. Es **informativa**: los permisos nunca salen de la modalidad, sino de roles y membresías. Sirve para que la interfaz muestre lo que corresponde y para saber a quién llamar.

| | Tercerizado | Autogestión |
|---|---|---|
| Quién liquida | El equipo de Vetria, con su propio sistema | La empresa cliente |
| Cuenta (grupo) | **Una sola cuenta "Vetria"** con muchas empresas cliente | Una cuenta por cliente (la empresa, o su holding) |
| Equipo de Vetria | `usuario_grupo` en la cuenta Vetria: ve y opera todas las empresas | Soporte (ver §2): lo que se le conceda en la cuenta del cliente |
| El cliente | Si se le da acceso, `usuario_empresa` en **su** empresa (p. ej. para cargar novedades): no ve otra | `usuario_empresa` / `usuario_grupo` propios, administrador de su empresa |
| Aislamiento | Un cliente nunca ve otra empresa de la cuenta Vetria: `X-Empresa-Id` ajeno = 403, `/empresas/:id` ajeno = 404 | Una cuenta nunca ve otra cuenta (403 / 404) |

Quién la cambia: el superadmin, o quien tenga `empresas.editar` **en el grupo** (rol "Administrador de cuenta"), con `PUT /empresas/:id` y el campo `modalidad`. Si se omite, no cambia. El cambio queda en la auditoría.

## 2. Los dos perfiles de soporte

### a) Personal de liquidación: rol plantilla "Soporte de liquidación" (id 5)

Responde consultas y explica cómo se usa una función: necesita **ver las pantallas del cliente**, no modificar nada.

Permisos (16, todos de lectura):

`usuarios.ver`, `roles.ver`, `empresas.ver`, `grupos.ver`, `modulos.ver`, `convenios.ver`, `conceptos.ver`, `parametros.ver`, `catalogos.ver`, `legajos.ver`, `legajos.ver_remuneracion`, `novedades.ver`, `importaciones.ver`, `periodos.ver`, `liquidaciones.ver`, `reportes.ver`.

Lo que **no** tiene, y por qué:

| Falta | Motivo |
|---|---|
| `legajos.ver_datos_bancarios` | El CBU en claro no hace falta para explicar una pantalla (el legajo muestra el CBU enmascarado) |
| `legajos.ver_documentos` | Documentos personales del empleado |
| Todo `.exportar`, `recibos.ver`, `recibos.generar` | No se baja información en masa ni recibos (PDF) |
| `auditoria.ver` | No es su función; la auditoría del cliente es del cliente |
| Cualquier `.crear`, `.editar`, `.eliminar`, `importaciones.importar`, `liquidaciones.calcular`, `periodos.cerrar`, etc. | Solo lectura: no puede modificar nada |

`legajos.ver_remuneracion` **sí** está: `liquidaciones.ver` ya muestra los importes, así que esconderlos en el legajo no protegería nada y rompería las pantallas que va a explicar.

Cómo se concede:
- **Autogestión:** `POST /usuarios` en la empresa del cliente con el rol "Soporte de liquidación" **de esa empresa** (cada empresa tiene su copia de la plantilla), o `usuario_grupo` en la cuenta del cliente con la plantilla 5 (ve todas las empresas del grupo). Lo hace el administrador del cliente, o el equipo de Vetria si el cliente se lo pide.
- **Tercerizado:** no hace falta: el equipo ya está en la cuenta Vetria con el rol que corresponda.

Cómo se revoca: `DELETE /usuarios/:id` en la empresa (lo saca de esa empresa, no del sistema), o borrar su `usuario_grupo`. Surte efecto en la siguiente request (los permisos no se cachean).

Lo ve el cliente: `GET /usuarios` lo lista con `origen: 'empresa'` (membresía directa) o `origen: 'grupo'`.

### b) Personal de sistema: superadmin

Entra a la información cuando la empresa tuvo un problema con sus datos y puede verla (y, como superadmin, operar). No necesita membresía: manda `X-Empresa-Id` y entra.

**Cada entrada a una empresa en la que no es miembro queda registrada** en la auditoría de esa empresa como `ACCESO_SOPORTE` (módulo `Empresas`, `idRegistro` = id de la empresa): quién (`actorNombre`, `actorEmail`, `idusuarioActor`), cuándo (`createdAt`), a qué empresa y desde qué `ip`. No lleva datos (`cambios` es null).

- **Una por usuario + empresa por hora.** Si sigue trabajando dentro de la hora no se vuelve a registrar; pasada la hora, sí. La deduplicación usa una memoria del proceso y, si no está, la base (sobrevive a reinicios y a varias instancias).
- **Registrar es parte del acceso:** si la escritura falla, la request falla (500) en lugar de pasar sin rastro.
- **Un superadmin que además es miembro de la empresa no genera registro** (es su trabajo normal). Un usuario que no es superadmin nunca lo genera.
- El superadmin **no figura** en `GET /usuarios` del cliente (es de la plataforma); su rastro es el `ACCESO_SOPORTE`.

Cómo se concede: `usuarios.es_superadmin = true` (no hay endpoint; es una decisión de Vetria y se hace con acceso a la base). Cómo se revoca: `es_superadmin = false` o `usuarios.activo = false` (`PATCH /usuarios/:id/estado`, superadmin).

Cómo lo ve el cliente: `GET /auditoria?accion=ACCESO_SOPORTE` (permiso `auditoria.ver`, que tiene el administrador de empresa). Cada fila trae el nombre y el email de quien entró, la fecha y la ip.

## 3. Administrador de cuenta: rol plantilla "Administrador de cuenta" (id 6)

Para el equipo de Vetria sobre su **propio** grupo y para el administrador de una cuenta cliente.

Permisos: todos los del "Administrador de empresa" (todo menos plataforma) **más** `empresas.crear` y `empresas.editar`. Sigue sin tener `empresas.eliminar`, `grupos.crear/editar/eliminar` ni `modulos.editar`: la baja, los grupos, la suspensión y la activación de módulos siguen siendo del superadmin.

`empresas.crear` / `empresas.editar` se resuelven **por el grupo** (`usuario_grupo`), nunca por la empresa:

| Acción | Quién | Si no |
|---|---|---|
| `POST /empresas` (con `modalidad`) | Superadmin, o `empresas.crear` en el grupo de `idgrupo` | Grupo ajeno: **404**. Miembro sin el permiso: 403 |
| `PUT /empresas/:id` | Superadmin, o `empresas.editar` en el grupo de la empresa | Empresa ajena: **404**. Miembro sin el permiso: 403 |
| Mover una empresa a otra cuenta (`idgrupo` distinto) | Exige `empresas.editar` también en el grupo de destino | 404 |
| `PATCH /empresas/:id/estado`, `DELETE /empresas/:id`, `/grupos`, `PUT /modulos/activaciones` | Solo superadmin | 403 |

Un usuario cuya membresía es solo de empresa (`usuario_empresa`) no edita empresas aunque su rol incluya `empresas.editar`: el permiso solo cuenta por grupo. Por eso la copia del rol "Administrador de cuenta" que cada empresa recibe es inofensiva ahí.

Se asigna con `usuario_grupo.idrol` apuntando a la plantilla 6 (por ahora no hay endpoint de `usuario_grupo`: lo crea el superadmin en la base).

## 4. Qué cambia para el frontend

- `GET /auth/me`: cada empresa trae `modalidad`; cada grupo trae `permisos` (los del rol en el grupo, p. ej. `empresas.crear`, `empresas.editar`: mostrar el alta y la edición de empresas con eso, no con los permisos de la empresa).
- `GET /empresas`, `GET /empresas/:id`: traen `modalidad`.
- `POST /empresas`, `PUT /empresas/:id`: aceptan `modalidad` (opcional). Ya no son solo del superadmin: ver §3.
- `GET /usuarios`, `GET /usuarios/:id`: cada fila trae `origen` (`'empresa'` | `'grupo'`) y `nmgrupo` (solo si viene por grupo). Los de origen `grupo` tienen `idrol`/`nmrol` de una **plantilla**: no se pueden editar ni sacar desde la empresa (404). Mostrarlos como "Equipo de Vetria / de la cuenta", sin acciones.
- `GET /auditoria`: nueva acción `ACCESO_SOPORTE` (filtro `?accion=`).
- Roles nuevos en `GET /roles` de cada empresa: "Soporte de liquidación" y "Administrador de cuenta".

## 5. Procedimientos

**Dar de alta un cliente tercerizado.** Un administrador de cuenta (o el superadmin) hace `POST /empresas` en la cuenta Vetria con `modalidad: "TERCERIZADA"`; se clonan los roles. Activar módulos: superadmin. Si el cliente debe cargar novedades, se le da un usuario con "Operador de novedades" en su empresa.

**Dar de alta un cliente en autogestión.** Superadmin crea el grupo y la empresa (`AUTOGESTION`), activa módulos y crea al administrador del cliente con "Administrador de empresa". El cliente arma su equipo. Si tiene varias empresas, se le puede dar el rol "Administrador de cuenta" en su grupo para que cree las demás.

**Atender una consulta de uso.** Se le crea al agente de liquidación un usuario "Soporte de liquidación" en la empresa del cliente (o el cliente lo crea). Al terminar, se lo borra de la empresa.

**Atender un problema de datos.** El personal de sistema entra con su cuenta de superadmin eligiendo la empresa. Queda `ACCESO_SOPORTE`. Si necesita ver el CBU o un recibo, esas consultas dejan además `CONSULTA_SENSIBLE`.

## 6. Datos de ejemplo (`npm run accesos:local`)

- `admin.cuenta@vetria-demo.invalid`: Administrador de cuenta de "Estudio Demo" (tercerizado).
- `soporte.liquidacion@vetria-demo.invalid`: Soporte de liquidación de la empresa de "Comercio Directo Demo" (autogestión).
- `superadmin.local@vetria-demo.invalid`: personal de sistema.

Las contraseñas están en `backend/.env.demo` (no se imprimen ni se commitean).

## 7. Qué no cubre

- No hay endpoints para administrar `usuario_grupo` (alta del equipo en una cuenta) ni para marcar a alguien como superadmin: se hacen en la base.
- Un superadmin que entra a una empresa **suspendida** también queda registrado, pero la suspensión no lo frena (es de plataforma).
- La deduplicación de una hora es por (usuario, empresa): una sesión de soporte que dure más de una hora deja un segundo registro, a propósito.
