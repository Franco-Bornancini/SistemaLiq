# VETRIA: API de convenios y reglas

Administración de lo que usa el motor (`motor.md`): convenios, categorías, escalas, parámetros legales, conceptos con sus versiones, conceptos por convenio y sobrescrituras por empresa. Modelo de datos: `modelo-de-datos.md` 4.3, 4.4 y 7.5. Código: `backend/src/routes/reglas.routes.ts`.

No depende de ningún módulo activable. Todas las rutas necesitan sesión y, en las que modifican, `X-CSRF-Token`. Todas necesitan además el header `X-Empresa-Id` (también el superadmin), **salvo** las del catálogo global descritas abajo, que quien tiene `catalogo.ver` / `catalogo.editar` (o el superadmin) puede usar sin empresa.

## Quién puede escribir

| Dato | Alcance | Escribe | Lee |
|------|---------|---------|-----|
| Convenios, categorías, escalas, conceptos del convenio | global | **superadmin o equipo con `catalogo.editar`** | `convenios.ver`, o `catalogo.ver` |
| Parámetros legales | global | **superadmin o equipo con `catalogo.editar`** | `parametros.ver`, o `catalogo.ver` |
| Conceptos `SISTEMA` y `CONVENIO` y sus versiones | global | **superadmin o equipo con `catalogo.editar`** | `conceptos.ver`, o `catalogo.ver` |
| Conceptos `EMPRESA` y sus versiones | la empresa activa | `conceptos.crear` / `.editar` / `.eliminar` | `conceptos.ver` |
| Sobrescrituras (de cualquier concepto visible) | la empresa activa | `conceptos.editar` | `conceptos.ver` |

**Por qué:** lo global lo comparten todas las empresas; si bastara un permiso de rol de empresa, el administrador de un cliente cambiaría las liquidaciones de las demás. El rol "Administrador de empresa" tiene sembrados `convenios.crear/editar/eliminar`, `conceptos.*` y `parametros.*`, pero **no habilitan escribir lo global**.

**Los permisos de catálogo (`catalogo.ver` y `catalogo.editar`):**

- Son permisos de **plataforma**: solo existen en roles de ámbito EQUIPO («Equipo de Vetria (ve el catálogo)», id 101, con `catalogo.ver`; «Equipo de Vetria (con catálogo)», id 100, con `catalogo.ver` + `catalogo.editar`; ambos son el rol «Equipo de Vetria» más eso). No están en ningún rol de empresa y no se ofrecen en el editor de roles (`GET /permisos` no los lista). Editar incluye ver.
- **Solo el superadmin los asigna**, desde **Equipo**: campo «Catálogo general» (sin acceso / ver / ver y mantener) y el atajo «Aplicar perfil Administrador de Vetria» (catálogo en ver y mantener + los módulos de Sueldos). En la API: `catalogo: "NINGUNO" | "VER" | "EDITAR"` en `POST /equipo` y `PUT /equipo/:idusuario` (cambia el rol del miembro entre las plantillas; si el `PUT` no lo manda, conserva el que tenía). Nunca se otorgan a quien no es del equipo: se exige ser miembro activo de `equipo_miembros`.
- **Escribir lo global** (`catalogo.editar` o superadmin): un administrador de empresa, o cualquiera que no sea equipo con ese permiso, recibe **403** aunque tenga `convenios.editar` o `conceptos.editar`.
  - Convenios, categorías, escalas, conceptos del convenio y parámetros legales (`POST/PUT/DELETE`): **no necesitan empresa ni `X-Empresa-Id`** (se montan antes del guard de empresa).
  - Conceptos `SISTEMA` / `CONVENIO` y sus versiones (`/conceptos…`): la ruta pasa con `conceptos.crear/editar/eliminar` de la empresa **o** con `catalogo.editar`; el service decide: lo global solo con `catalogo.editar`; lo propio de la empresa (alcance `EMPRESA`) y las sobrescrituras solo con el permiso de la empresa.
- **Leer el catálogo sin empresa** (`catalogo.ver`, `catalogo.editar` o superadmin): los `GET` de `/convenios…`, `/parametros-legales`, `/conceptos`, `/conceptos/:id`, `/conceptos/ayuda-formulas` y `POST /conceptos/validar-formula`, **sin** `X-Empresa-Id`, devuelven solo el catálogo global (con los datos `esDemo`, como lo ve el superadmin; ningún concepto ni sobrescritura de empresa). **Con** `X-Empresa-Id` todo sigue como siempre (membresía o cartera, permisos y módulos de esa empresa; quien tiene `catalogo.ver` además puede leer el catálogo aunque su rol en esa empresa no traiga el `.ver`). Sin el header y sin permiso de catálogo, se comporta como antes (primera empresa accesible).
- **Datos de una empresa** (legajos, novedades, liquidaciones…): `catalogo.*` no da acceso a ninguno. Siguen valiendo la cartera, los módulos asignados y la modalidad (autogestión = solo lectura).
- Las sobrescrituras por empresa siguen privadas e intactas.
- **Auditoría:** el alta, edición y baja de lo global quedan en `registro_actividad` con el actor (`idusuario_actor`, nombre y email) y sin empresa (`idempresa` null: es una acción de plataforma). El cambio del permiso a un miembro queda en módulo Equipo como cambio de `rol` y `catalogo`.
- `GET /auth/me`: `equipo.catalogo`, `equipo.puedeVerCatalogo` y `equipo.puedeEditarCatalogo` (el superadmin no trae `equipo`).

**Para el frontend:** los botones de alta, edición y baja de lo global se muestran con `puedeCatalogo` (`useAuth()`: `usuario.esSuperadmin || usuario.equipo?.puedeEditarCatalogo`), no con el permiso de la empresa. Las pantallas de convenios, parámetros y conceptos llevan `catalogo: true` en `pantallas.ts`: entra quien tiene `puedeVerCatalogo` aunque no haya empresa activa (el frontend entonces no manda `X-Empresa-Id`). En conceptos: `concepto.alcance === "EMPRESA" ? permisos.includes("conceptos.editar") : puedeCatalogo`. El superadmin no trae empresas en `/auth/me`: se listan con `GET /empresas`.

Los datos `esDemo` solo los ven las empresas demo y el superadmin. Un concepto propio de otra empresa responde **404**.

## Formatos

- Fechas de entrada `AAAA-MM-DD`. En las respuestas vienen como `"2026-01-01T00:00:00.000Z"`.
- Ids `Int` (número): `idconvenio`, `idcategoria`, `idsindicato`, `idempresa`. Ids `BigInt` (**string**): `idescala`, `idparametro`, `idconcepto`, `idconceptoversion`, `idconvenioconcepto`, `idempresaconcepto`.
- Decimales: se envían como string (`"0.050000"`; también se acepta número) y vuelven como string. Porcentajes como fracción: `"0.11"` = 11 %.
- Los cuerpos son estrictos: un campo desconocido da 400.
- Errores: `{ "error": "mensaje" }` (400 de Zod: además `detalles`). 400 validación o fórmula inválida, 403 sin permiso, 404 no existe, 409 duplicado, superposición de vigencias o en uso.

## Vigencias

Extremos inclusive; `vigenteHasta: null` = sin fin. Aplica a escalas, parámetros legales, versiones de concepto, conceptos del convenio y sobrescrituras.

- **`POST` = tramo nuevo.** El tramo anterior que lo cruza se **cierra solo** el día previo a `vigenteDesde`, en la misma transacción. Da 409 si hay un tramo que empieza ese día o después y se superpone, o si el nuevo partiría al medio un tramo con fin.
- **`PUT` = corregir un tramo.** Reemplaza el contenido (mandar todos los campos); `vigenteDesde` no se cambia. `vigenteHasta` omitido lo deja igual, `null` lo abre. Si se superpone, 409.
- **`DELETE` = baja lógica** del tramo. No reabre el anterior: si hace falta, `PUT` con `vigenteHasta: null`.

Las liquidaciones cerradas no cambian: tienen su snapshot de reglas.

## Convenios y categorías

| Ruta | Notas |
|------|-------|
| `GET /convenios` | Lista con `sindicato` y `cantidadCategorias` |
| `POST /convenios`, `PUT /convenios/:id` | `{ codigo, nmconvenio, rubro?, idsindicato?, activo?, esDemo? }` |
| `GET /convenios/:id?fecha=` | Convenio con `categorias[]`, cada una con `escalaVigente` (o `null`) a la fecha (por defecto hoy) |
| `DELETE /convenios/:id` | 409 si algún legajo lo tiene hoy o a futuro |
| `POST /convenios/:id/categorias`, `PUT .../categorias/:idcategoria` | `{ codigo, nmcategoria, orden?, activa? }` |
| `DELETE .../categorias/:idcategoria` | 409 si está en uso |

Respuesta de un convenio: `{ idconvenio, codigo, nmconvenio, rubro, idsindicato, activo, esDemo, ... }`. `idsindicato` sale de `GET /catalogos-generales/sindicatos` (ver la sección siguiente); `GET /catalogos/globales` los sigue ofreciendo, solo los activos, para los formularios de una empresa.

## Catálogos generales (sindicatos, obras sociales, bancos, provincias, motivos de egreso, tipos de novedad)

Maestros **globales** (compartidos por todas las empresas), con administración propia desde la pantalla «Catálogos generales» (Sueldos). **No necesitan empresa activa** (no mandar `X-Empresa-Id`). Leer: superadmin o `catalogo.ver` / `catalogo.editar`. Escribir: superadmin o `catalogo.editar`. Un administrador de empresa cliente no los escribe. Cada alta, cambio, activación/desactivación y baja queda en la auditoría (módulo `Catalogos`, `entidadNombre` «Catálogo general · …», con el actor).

| Ruta | Notas |
|------|-------|
| `GET /catalogos-generales` | Metadatos: por catálogo, sus campos, etiquetas y si se puede activar |
| `GET /catalogos-generales/:tipo` | Lista con `activo` y `enUso` (cuántos registros lo usan). `tipo`: `sindicatos`, `obras-sociales`, `bancos`, `provincias`, `motivos-egreso`, `tipos-novedad` |
| `GET /catalogos-generales/paises` | Países, para el selector de provincias |
| `POST /catalogos-generales/:tipo`, `PUT .../:tipo/:id` | Campos de cada uno (abajo); `activo?` |
| `PATCH .../:tipo/:id/estado` | `{ activo }`: activa o desactiva (lo desactivado no se ofrece en los formularios; lo ya asignado se conserva) |
| `DELETE .../:tipo/:id` | Baja lógica. **409 si está en uso** (en ese caso, desactivar) |

Campos: sindicatos `{ nmsindicato, codigo (obligatorio, único), sigla?, cuit? (11 números) }`; obras sociales `{ nmobrasocial, codigo (RNOS, único), sigla? }`; bancos `{ nmbanco, codigo (3 números del BCRA, único) }`; provincias `{ nmprovincia (única), siglas?, idpais }`; motivos de egreso `{ nmmotivoegreso, codigo (único) }`; tipos de novedad de sistema `{ nmtiponovedad, codigo (único), unidad: DIAS|HORAS|CANTIDAD|IMPORTE, requiereRango? }`. Un código repetido da 409. Quedan fuera por ser listas legales fijas: condiciones de IVA, estados civiles, países y localidades. Los catálogos propios de cada empresa (puestos, centros de costo, establecimientos) siguen en `/catalogos/:tipo` con el permiso de la empresa.

Migración: `20261214120000_catalogos_generales_y_alcance_equipo` agrega `activo` a sindicatos, obras sociales, bancos, provincias y motivos de egreso (por defecto `true`).

## Escalas

Base: `/convenios/:id/categorias/:idcategoria/escalas`

| Ruta | Cuerpo |
|------|--------|
| `GET` | todos los tramos, el más nuevo primero |
| `POST` | `{ vigenteDesde, vigenteHasta?, basico, tipoValor?: "MENSUAL"\|"JORNAL"\|"HORA", origen?, valores?: [...] }` |
| `PUT /:idescala` | igual sin `vigenteDesde`; `valores` reemplaza la lista completa |
| `DELETE /:idescala` | |

`valores[]`: `{ clave, descripcion?, tipoValor: "IMPORTE"\|"PORCENTAJE"\|"CANTIDAD"\|"BOOLEANO", valor }`. En las fórmulas es `escala.<clave>` (`basico` está reservada).

```json
{ "idescala": "12", "idcategoria": 3, "vigenteDesde": "2026-09-01T00:00:00.000Z", "vigenteHasta": null,
  "basico": "1000000", "tipoValor": "MENSUAL", "origen": "Acuerdo X",
  "valores": [{ "idescalavalor": "20", "clave": "valor_viatico", "tipoValor": "IMPORTE", "valor": "5000", "descripcion": null }] }
```

## Parámetros legales

| Ruta | Cuerpo / filtros |
|------|------------------|
| `GET /parametros-legales` | `?clave=` exacta, `?q=` busca en clave y descripción, `?fecha=` solo vigentes. Ordenados por clave y vigencia descendente |
| `POST /parametros-legales` | `{ clave, tipoValor, valorNumerico? \| valorTexto?, descripcion?, fuente?, vigenteDesde, vigenteHasta?, esDemo? }` |
| `PUT /parametros-legales/:idparametro` | igual sin `clave`, `vigenteDesde` ni `esDemo` |
| `DELETE /parametros-legales/:idparametro` | |

`tipoValor`: `IMPORTE`, `PORCENTAJE`, `CANTIDAD`, `BOOLEANO` (usan `valorNumerico`) o `TEXTO` (usa `valorTexto`; el motor no lo lee). La clave admite puntos y en las fórmulas es `legal.<clave>`.

## Conceptos

| Ruta | Permiso | Notas |
|------|---------|-------|
| `GET /conceptos?alcance=&idconvenio=&q=&fecha=` | `conceptos.ver` | Cada uno con `versionVigente` y `sobrescrituraVigente` (de la empresa activa) a la fecha. `idconvenio` trae los propios del convenio y los que aplica |
| `GET /conceptos/:idconcepto` | `conceptos.ver` | Concepto + `versiones[]`, `sobrescrituras[]` (de la empresa activa) y `convenios[]` (dónde se aplica, con parámetros) |
| `POST /conceptos` | `conceptos.crear` | `{ alcance, idconvenio?, codigo, nmconcepto, activo?, esDemo?, version? }`. Devuelve el detalle + `advertencias[]` |
| `PUT /conceptos/:idconcepto` | `conceptos.editar` | `{ nmconcepto, activo? }`. Código y alcance no se cambian |
| `DELETE /conceptos/:idconcepto` | `conceptos.eliminar` | 409 si está vigente en un convenio o si otra fórmula usa `c<codigo>` |

- `codigo`: empieza con un número; letras, números o `_` (máx. 20). No puede repetirse entre conceptos que puedan coincidir en un mismo legajo (409).
- `idconvenio` solo (y obligatorio) con alcance `CONVENIO`. Un concepto `EMPRESA` es de la empresa activa.
- Un concepto `SISTEMA` **no se liquida** hasta agregarlo a un convenio. Los `CONVENIO` y `EMPRESA` entran solos.
- `activo: false` lo saca de las liquidaciones nuevas (si otra fórmula lo usa, esos legajos quedan con error).

### Versiones

| Ruta | Permiso (además de la regla de alcance) |
|------|---------|
| `POST /conceptos/:id/versiones` | `conceptos.editar` |
| `PUT /conceptos/:id/versiones/:idconceptoversion` | `conceptos.editar` |
| `DELETE /conceptos/:id/versiones/:idconceptoversion` | `conceptos.eliminar` |

Cuerpo (el mismo de `version` en `POST /conceptos`, con `vigenteDesde`; en `PUT` sin él):

```json
{ "vigenteDesde": "2026-01-01", "vigenteHasta": null,
  "descripcion": "Antigüedad", "tipo": "REMUNERATIVO",
  "formula": "c0010 * param.porcentaje_antiguedad * anios_antiguedad",
  "formulaCantidad": null, "condicion": null,
  "ordenCalculo": 20, "imprimeRecibo": true, "modoRedondeo": "MATEMATICO", "decimalesRedondeo": 2,
  "observaciones": null,
  "bases": [{ "base": "JUBILACION", "signo": 1 }],
  "dependencias": ["15"] }
```

- `tipo`: `REMUNERATIVO`, `NO_REMUNERATIVO`, `DESCUENTO`, `APORTE`, `CONTRIBUCION`, `INFORMATIVO`.
- `modoRedondeo`: `NINGUNO`, `MATEMATICO`, `BANCARIO`, `ARRIBA`, `ABAJO`; `decimalesRedondeo` 0 a 6.
- Por defecto: orden 0, `imprimeRecibo` verdadero salvo `CONTRIBUCION`, `MATEMATICO`, 2 decimales, sin bases ni dependencias.
- `dependencias`: ids de conceptos (opcional; el motor ya las deduce de las fórmulas).
- Respuesta: los mismos campos más `idconceptoversion`, `idconcepto`, `advertencias[]` (solo en POST/PUT), y `dependencias` como `[{ idconcepto, codigo, nmconcepto }]`.

### Validación de fórmulas

Al guardar (`motor.md` 1 y 2) se rechaza con 400 y el campo en el mensaje: sintaxis, función o variable inexistente, `c<codigo>` que no existe en ese alcance o que es el propio, base inexistente, `cantidad` sin fórmula de cantidad, condición que no es booleana, fórmula que no es numérica. **No** se detecta al guardar (lo informa la liquidación, por legajo): parámetros sin cargar, valores de escala faltantes y **ciclos** entre conceptos. Los dos primeros casos con `legal.*` y `param.*` devuelven un aviso en `advertencias`.

| Ruta | Para |
|------|------|
| `POST /conceptos/validar-formula` | Probar sin guardar: `{ alcance?: "EMPRESA", idconvenio?, codigo?, formula?, formulaCantidad?, condicion? }` → `{ valida, errores: [{ campo, mensaje }], variables: [], advertencias: [] }` (200 aunque sea inválida) |
| `GET /conceptos/ayuda-formulas` | `{ funciones: [{nombre,min,max}], variables: [{nombre,tipo,descripcion}], prefijos: [], operadores: [], bases: [{idbase,codigo,nmbase}], conceptos: [{idconcepto,codigo,nmconcepto,alcance,idconvenio}] }` |

## Conceptos de un convenio

Aplica conceptos de sistema (o del propio convenio) y les pone parámetros (`param.<clave>`).

| Ruta | Cuerpo |
|------|--------|
| `GET /convenios/:id/conceptos?fecha=` | sin `fecha`, todos los tramos. Cada uno con `concepto` y `parametros` |
| `POST /convenios/:id/conceptos` | `{ idconcepto, vigenteDesde, vigenteHasta?, parametros?: [...] }` |
| `PUT /convenios/:id/conceptos/:idconvenioconcepto` | `{ vigenteHasta?, parametros: [...] }` (reemplaza la lista) |
| `DELETE /convenios/:id/conceptos/:idconvenioconcepto` | |

`parametros[]`: `{ clave, tipoValor: "IMPORTE"|"PORCENTAJE"|"CANTIDAD"|"BOOLEANO", valorNumerico }`.

## Sobrescrituras de la empresa

Sobre cualquier concepto visible: desactivarlo, reemplazar la fórmula o el texto del recibo, o fijar parámetros (pisan los del convenio). Es también la forma de cargar los `param.*` de un concepto propio. Se leen en `GET /conceptos/:id` (`sobrescrituras`).

| Ruta | Cuerpo |
|------|--------|
| `POST /conceptos/:id/sobrescrituras` | `{ vigenteDesde, vigenteHasta?, activo?: true, formula?, descripcion?, parametros?: [...] }` |
| `PUT /conceptos/:id/sobrescrituras/:idempresaconcepto` | igual sin `vigenteDesde`; `formula`, `descripcion` y `parametros` omitidos quedan vacíos |
| `DELETE /conceptos/:id/sobrescrituras/:idempresaconcepto` | |

Cada tramo es completo: al abrir uno nuevo hay que volver a mandar los parámetros que sigan valiendo.

## Auditoría

Módulos `Convenios` (convenios, categorías, escalas, conceptos del convenio), `Conceptos` (conceptos, versiones, sobrescrituras) y `Parametros`. Lo global se registra **sin empresa**, así que no aparece en `GET /auditoria` (que filtra por la empresa activa); lo propio de una empresa, con ella.

## Probar y entrar en local

```
cd backend
npm run db:convenios    # punta a punta con login real; borra lo que crea
npm run accesos:local   # superadmin local y usuarios demo; contraseña en backend/.env.demo
```

Cuentas: `superadmin.local`, `admin.estudio`, `liquidador.norte` y `admin.comercio`, todas `@vetria-demo.invalid`, con la misma contraseña.

## Pendiente

- Detección de ciclos entre conceptos al guardar.
- Administración de sindicatos, obras sociales y bancos; carga masiva de escalas.
- No se cargaron valores normativos reales: los carga Vetria y los valida un profesional.
