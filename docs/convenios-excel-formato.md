# VETRIA: planilla Excel de convenios (formato `VETRIA-CONVENIO` v1)

Un formato fijo y versionado para **cargar, revisar y descargar un convenio completo** (sindicato, convenio, categorías, escalas con adicionales, conceptos con sus fórmulas, sumas no remunerativas, parámetros y parámetros legales) en **una sola planilla `.xlsx`**, sin tocar código. La misma planilla que se descarga es la que se sube (ida y vuelta sin pérdida).

Reglas del catálogo y del motor que esta planilla respeta: `convenios-api.md` (vigencias, permisos, alcance global), `motor.md` (fórmulas, variables, bases) y `liquidacion-comercio-diseno.md` (qué necesita Comercio). Código: `backend/src/convenios-excel/` y `backend/src/services/conveniosExcel.service.ts`.

> **Para quien prepara datos (T8 y quien cargue convenios):** alcanza con completar las hojas de abajo, columna por columna. Los nombres de hoja y de columna (fila 1) son fijos. **Descargá la plantilla** (`GET /convenios-excel/plantilla`) y no inventes columnas: una columna que no existe se rechaza.

## 1. Convenciones generales

| Tema | Regla |
|---|---|
| Archivo | `.xlsx` (no `.xls`, no `.csv`). Hasta **5 MB**, **5000 filas por hoja** y **60 columnas**. Un solo convenio por planilla |
| Hojas | `Léame`, `Sindicato`, `Convenio`, `Categorias`, `Escalas`, `Escalas adicionales`, `Conceptos`, `Aplicacion`, `Parametros concepto`, `Parametros legales`. El nombre se compara sin acentos ni mayúsculas. Las hojas de datos pueden estar vacías (solo encabezado) salvo `Convenio` |
| Encabezados | Fila 1 de cada hoja. **El orden de las columnas no importa**; el nombre sí (sin acentos ni mayúsculas, `_` o espacio indistinto). Falta una columna obligatoria o sobra una desconocida → error |
| Filas de datos | Desde la fila 2. Las filas totalmente vacías se ignoran. Los errores se citan como **hoja + fila + columna** de la planilla |
| Fechas | `AAAA-MM-DD` (es lo que escribe la plantilla), también `dd/mm/aaaa` o una fecha real de Excel. Los extremos son **inclusive**; `vigente_hasta` vacío = sin fin |
| Números | Con **punto decimal** y sin separador de miles (`1291680`, `0.01`, `158780.24`). Una celda numérica de Excel vale tal cual. Un decimal simple en texto se toma con punto (`0.005`, `1.500` = 1,5); también se acepta la forma argentina con coma (`1.234,50`). **Porcentajes siempre como fracción**: `0.11` = 11 %; `1/12` no se escribe como número: va en la fórmula del concepto (`/ 12`) |
| Sí / No | `SI` / `NO` (también `Sí`, `X`, `1`, `0`, `VERDADERO`, `FALSO`, `TRUE`, `FALSE`). Vacío = valor por omisión de la columna |
| Códigos | Se escriben como **texto** (la plantilla ya viene con formato texto, para que `0010` no pierda el cero). Un código numérico de Excel se toma como su texto (`1001`) |
| Fórmulas de Excel | **Prohibidas.** Una celda que contenga una fórmula de Excel (`=SUMA(...)`) se rechaza: la planilla se lee como datos, **nunca se evalúa nada**. Las fórmulas de Vetria (columnas `formula`, `cantidad`, `condicion`) son **texto** del lenguaje de `motor.md` y no empiezan con `=` |
| Texto libre | Se recortan los espacios de los extremos. Máximo 2000 caracteres en fórmulas y observaciones, 300 en el resto |

## 2. Hojas y columnas

`*` = obligatoria. «Lista» = la plantilla trae un desplegable.

### `Léame` (la lee el importador)

Hoja de instrucciones. Las **celdas B3 y B4** son parte del formato y se controlan al importar:

| Celda | Contenido |
|---|---|
| `B3` | `VETRIA-CONVENIO` (identifica el formato) |
| `B4` | Versión del formato (hoy `1`). Una versión mayor a la que conoce el sistema se rechaza |

El resto (instrucciones, ejemplos, listas de valores, fecha y convenio de origen cuando se exporta) es informativo.

### `Sindicato` (0 o 1 fila)

Sindicato del convenio. Si el sindicato **ya existe** en el catálogo general (se busca por `codigo`), la hoja puede quedar vacía y alcanza con nombrarlo en `Convenio.sindicato`. Si ya existe y la planilla trae otros datos, **no se pisan**: se informa la diferencia (el sindicato es compartido con otros convenios; se corrige desde «Catálogos generales»).

| Columna | | Notas |
|---|---|---|
| `codigo` | * | Único. Ej.: `FAECYS` |
| `nombre` | * | Ej.: `Federación Argentina de Empleados de Comercio y Servicios` |
| `sigla` | | Ej.: `FAECyS` |
| `cuit` | | 11 dígitos, sin guiones |

### `Convenio` (exactamente 1 fila)

| Columna | | Notas |
|---|---|---|
| `codigo` | * | Único en el catálogo. Ej.: `130-75` |
| `nombre` | * | Ej.: `Empleados de Comercio (CCT 130/75)` |
| `rubro` | | Ej.: `Comercio` |
| `sindicato` | | Código del sindicato (de la hoja `Sindicato` o ya cargado). Vacío = sin sindicato |
| `activo` | | Lista `SI`/`NO`. Por omisión `SI` |

### `Categorias`

| Columna | | Notas |
|---|---|---|
| `codigo` | * | Único dentro del convenio. Ej.: `ADM-A` |
| `nombre` | * | Ej.: `Categoría A` |
| `rama` | | Agrupa categorías (Maestranza, Administrativo…). En el catálogo se guarda el nombre completo `«rama» · «nombre»` (así lo cargó el script de Comercio: `Administrativo · Categoría A`); al exportar se vuelve a separar en las dos columnas |
| `orden` | | Entero ≥ 0, cómo se listan. Por omisión 0 |
| `activa` | | `SI`/`NO`. Por omisión `SI` |

### `Escalas` (una fila por categoría y tramo de vigencia)

| Columna | | Notas |
|---|---|---|
| `categoria` | * | Código de una fila de `Categorias` (lista) |
| `vigente_desde` | * | Fecha |
| `vigente_hasta` | | Fecha o vacío (sin fin) |
| `basico` | * | Importe, hasta 2 decimales. Es `escala.basico` / `basico_escala` en las fórmulas |
| `tipo_valor` | | Lista: `MENSUAL` (por omisión), `JORNAL`, `HORA` |
| `fuente` | | Acuerdo o documento de origen. Texto libre (se guarda como «origen» de la escala) |

Un tramo por (categoría, `vigente_desde`). **Los tramos de una misma categoría no pueden superponerse** dentro de la planilla (se rechaza). Contra lo que ya está en el catálogo, ver §4.

### `Escalas adicionales` (valores extra de un tramo, en filas)

Adicionales de la escala que las fórmulas leen como `escala.<clave>` (por ejemplo `escala.valor_viatico`). Una fila por adicional y tramo.

| Columna | | Notas |
|---|---|---|
| `categoria` | * | Igual que en `Escalas` |
| `vigente_desde` | * | Inicio del tramo de `Escalas` al que pertenece (debe existir esa fila) |
| `clave` | * | Letras, números y `_` (con puntos para agrupar). **`basico` está reservada** |
| `descripcion` | | |
| `tipo_valor` | * | Lista: `IMPORTE`, `PORCENTAJE`, `CANTIDAD`, `BOOLEANO` |
| `valor` | * | Número (hasta 6 decimales). `BOOLEANO` = `1`/`0` o `SI`/`NO` |

### `Conceptos` (una fila por **versión** de un concepto del convenio)

Cada fila es una versión con vigencia (la fórmula puede cambiar con el tiempo). Un concepto con varias versiones repite el `codigo` en varias filas; **`nombre` y `activo` tienen que coincidir** en todas. Los conceptos de esta hoja son de alcance **CONVENIO**: nacen en este convenio y se aplican solos a todo legajo que lo tenga. Las **sumas no remunerativas por acuerdo** y los **adicionales** (Art. 23, 30, 36…) van acá, como cualquier otro concepto.

| Columna | | Notas |
|---|---|---|
| `codigo` | * | Empieza con un número; letras, números o `_`; máx. 20. Ej.: `1001`. Único en el convenio y **no puede repetir el de un concepto de sistema** |
| `nombre` | * | Nombre del concepto (también es la `descripcion` de cada versión: lo que imprime el recibo) |
| `activo` | | `SI`/`NO`. Por omisión `SI`. `NO` lo saca de las liquidaciones nuevas (los adicionales sin criterio de asignación van `NO`) |
| `vigente_desde` | * | Inicio de la versión |
| `vigente_hasta` | | Fin o vacío |
| `tipo` | * | Lista: `REMUNERATIVO`, `NO_REMUNERATIVO`, `DESCUENTO`, `APORTE`, `CONTRIBUCION`, `INFORMATIVO` |
| `formula` | * | Fórmula (`motor.md` §1). Variables: `c<codigo>`, `param.<clave>`, `legal.<clave>`, `escala.<clave>`, `basico_escala`, `base.<BASE>`, `cantidad`, entradas |
| `cantidad` | | Fórmula de cantidad (para `cantidad` dentro de `formula`) |
| `condicion` | | Condición booleana: el concepto solo aplica si da verdadero. Ej.: `ausencias_injustificadas == 0` |
| `orden` | | Entero ≥ 0, orden de cálculo y de recibo. Por omisión 0 |
| `imprime_recibo` | | `SI`/`NO`. Por omisión `SI`, salvo `CONTRIBUCION` (`NO`) |
| `redondeo` | | Lista: `MATEMATICO` (por omisión), `NINGUNO`, `BANCARIO`, `ARRIBA`, `ABAJO` |
| `decimales` | | 0 a 6. Por omisión 2 |
| `bases` | | **Con qué bases se grava** (códigos separados por `;`): `JUBILACION;INSSJP;OBRA_SOCIAL;CONTRIBUCIONES;ART;SINDICAL;SAC;GANANCIAS`. Un `-` adelante la **resta** (`-GANANCIAS`). Vacío = ninguna. Las sumas no remunerativas de Comercio llevan solo `OBRA_SOCIAL;SINDICAL;ART` |
| `observaciones` | | Texto libre |

Se validan **todas** las fórmulas con el mismo validador que usa el sistema al guardar (sintaxis, funciones y variables que existen, `c<codigo>` que exista —en esta planilla o como concepto de sistema—, tipos). Un `param.<clave>` sin valor en `Parametros concepto` y un `legal.<clave>` sin cargar no son error de la planilla: dan una **advertencia** (la liquidación fallará hasta cargarlos).

### `Aplicacion` (cuándo aplica el concepto al convenio)

Un concepto del convenio **liquida** mientras tenga una fila acá vigente. Una fila por concepto y tramo. Acepta también códigos de **conceptos de sistema** ya cargados (para aplicarlos al convenio con parámetros propios); esos no se definen en `Conceptos`.

| Columna | | Notas |
|---|---|---|
| `concepto` | * | Código (de `Conceptos` o de un concepto de sistema existente) |
| `vigente_desde` | * | Inicio del tramo |
| `vigente_hasta` | | Fin o vacío |

Los tramos de un mismo concepto no pueden superponerse. Un concepto de `Conceptos` sin fila acá **no se aplica** (se avisa).

### `Parametros concepto` (los `param.<clave>` de cada aplicación)

| Columna | | Notas |
|---|---|---|
| `concepto` | * | Código |
| `aplica_desde` | | `vigente_desde` de la fila de `Aplicacion` a la que pertenece. Puede quedar vacío **solo** si ese concepto tiene un único tramo en `Aplicacion` |
| `clave` | * | Es `param.<clave>` en la fórmula. Letras, números y `_` |
| `tipo` | * | Lista: `IMPORTE`, `PORCENTAJE`, `CANTIDAD`, `BOOLEANO` |
| `valor` | * | Número (hasta 6 decimales). Importe: pesos. Porcentaje: fracción |

No se repite (concepto, tramo, clave). Un concepto sin parámetros no necesita filas.

### `Parametros legales` (alícuotas, topes, detracciones — **globales**)

Son del catálogo **global**, no de un convenio: lo que se cargue acá vale para todos (`legal.<clave>`). Al exportar se incluyen por omisión los que usan las fórmulas del convenio (`?legales=todos` exporta todos los del catálogo).

| Columna | | Notas |
|---|---|---|
| `clave` | * | Letras, números y `_` con puntos. Ej.: `indemnizacion.art245.general.tope` |
| `vigente_desde` | * | |
| `vigente_hasta` | | |
| `tipo` | * | Lista: `IMPORTE`, `PORCENTAJE`, `CANTIDAD`, `BOOLEANO`, `TEXTO` |
| `valor` | * | Número, o texto si `tipo` = `TEXTO` |
| `descripcion` | | |
| `fuente` | | Norma o documento (ley, resolución, boletín) |

Los tramos de una misma clave no pueden superponerse dentro de la planilla.

## 3. Qué se valida (todo en la vista previa, antes de escribir nada)

Cualquier error **bloquea toda la importación** (un convenio es una unidad: no se carga a medias). Los errores se listan por hoja y fila con un código:

| Código | Cuándo |
|---|---|
| `FORMATO_INVALIDO`, `VERSION_NO_SOPORTADA` | No es la planilla de Vetria o es de una versión más nueva |
| `HOJA_FALTANTE`, `COLUMNA_FALTANTE`, `COLUMNA_DESCONOCIDA` | Estructura |
| `CELDA_CON_FORMULA_EXCEL`, `CELDA_CON_ERROR` | La celda es una fórmula de Excel o un `#REF!`, etc. |
| `CAMPO_OBLIGATORIO`, `VALOR_INVALIDO`, `LISTA_INVALIDA` | Celda vacía, número/fecha mal escritos, valor fuera de la lista |
| `DUPLICADO` | Código o clave repetidos donde tiene que ser único |
| `VIGENCIA_INVERTIDA`, `VIGENCIA_SOLAPADA` | `hasta` anterior a `desde`; tramos superpuestos |
| `REFERENCIA_INEXISTENTE` | Categoría, concepto, tramo de escala o sindicato que no existe |
| `FORMULA_INVALIDA` | Falla `validarFormulas` (con el campo y el motivo) |
| `BASE_INEXISTENTE` | Una base que no está en el catálogo de bases |
| `CODIGO_DE_SISTEMA` | El código de un concepto del convenio ya lo usa uno de sistema |
| `LIMITE_EXCEDIDO` | Más filas o columnas que el máximo |

Las **advertencias** (no bloquean): `param.*` o `legal.*` usados sin valor, concepto sin fila de `Aplicacion`, aplicación sin concepto activo, categorías sin escala.

## 4. Qué hace con lo que ya está cargado (idempotente)

La importación **compara** la planilla con el catálogo y clasifica cada elemento:

| Acción | Significado |
|---|---|
| **CREAR** | No existe: se da de alta. Un tramo nuevo que empieza después de uno abierto **cierra** a ese tramo el día anterior (igual que `POST` en `convenios-api.md`) y lo dice |
| **CORREGIR** | Existe y difiere, y es **definición de concepto del convenio**: nombre/activo del concepto, la versión que empieza el mismo día, o los parámetros/fin de una aplicación; y asignar el sindicato a un convenio que no lo tenía. Se muestra antes → después |
| **IGUAL** | Ya está exactamente así. Nada que hacer |
| **DIFIERE** | Existe y difiere pero **no se pisa**: convenio, categoría, escala (básico, adicionales, fin, fuente), sindicato y **parámetro legal** (es global: lo usan todos los convenios y empresas). También cuando un tramo nuevo no entra sin pisar uno existente (ver abajo). Se informa qué hay cargado y qué trae la planilla. Para cambiarlo, corregirlo en pantalla o cargar un tramo nuevo con otra `vigente_desde` |
| **RECHAZAR** | Error de la planilla (§3) |

Correr la misma planilla dos veces da **0 por crear y 0 por corregir** la segunda vez. Quien confirma puede pedir **no aplicar las correcciones** (`omitirCorrecciones`): se crea lo nuevo y lo que difiere queda como estaba.

Lo que la planilla **no** hace: no borra nada (un concepto, categoría o tramo que está en el catálogo y no en la planilla se deja), no cambia el `codigo` de un convenio, no toca conceptos de sistema ni de empresa, no toca liquidaciones cerradas.

## 5. API (contrato para el frontend)

Rutas **sin empresa activa** (no mandar `X-Empresa-Id`); las de escritura, además, `X-CSRF-Token`. Permisos como el catálogo global: **ver/descargar = `catalogo.ver`** (o `catalogo.editar` o superadmin); **subir/aplicar = `catalogo.editar` o superadmin**. Un administrador de empresa recibe 403.

| Ruta | Para |
|---|---|
| `GET /convenios-excel/plantilla` | Plantilla `.xlsx` **vacía** (encabezados, listas, instrucciones) |
| `GET /convenios-excel/plantilla?ejemplo=comercio` | La misma, con el ejemplo completo de Comercio (CCT 130/75) cargado. Es un **ejemplo del formato**, no la fuente de verdad del catálogo |
| `GET /convenios-excel/exportar/:idconvenio` | La planilla de un convenio existente, en el mismo formato que se importa. `?legales=todos` incluye todos los parámetros legales del catálogo (por omisión, los que usan sus fórmulas) |
| `POST /convenios-excel/vista-previa` | `multipart/form-data`, campo `archivo` (.xlsx). **Siempre en seco: no escribe nada.** Devuelve el plan |
| `POST /convenios-excel/aplicar` | `multipart/form-data`: `archivo` (**el mismo**), `huella` (la de la vista previa) y `omitirCorrecciones` (`true`/`false`, opcional). Recalcula el plan, exige que coincida con la huella y recién entonces escribe |

Descargas: `Content-Disposition: attachment; filename="convenio-<codigo>.xlsx"`.

**Vista previa** (`200`):

```json
{
  "formato": { "nombre": "VETRIA-CONVENIO", "version": 1 },
  "archivo": { "nombre": "comercio.xlsx", "bytes": 21345, "sha256": "…" },
  "huella": "…",
  "convenio": { "codigo": "130-75", "nombre": "…", "existe": false, "idconvenio": null },
  "aplicable": true,
  "resumen": { "crear": 71, "corregir": 0, "igual": 0, "difiere": 0, "rechazar": 0, "advertencias": 3 },
  "items": [
    { "hoja": "Categorias", "fila": 2, "elemento": "Categoría ADM-A", "accion": "CREAR", "detalle": "Administrativo · Categoría A" },
    { "hoja": "Conceptos", "fila": 4, "elemento": "Concepto 1001 desde 2026-12-01", "accion": "CORREGIR", "detalle": "formula",
      "cambios": [{ "campo": "formula", "anterior": "basico_escala", "nuevo": "basico_escala * …" }] }
  ],
  "errores": [{ "hoja": "Conceptos", "fila": 7, "columna": "formula", "codigo": "FORMULA_INVALIDA", "mensaje": "…" }],
  "advertencias": [{ "hoja": "Conceptos", "fila": 8, "columna": "formula", "codigo": "PARAMETRO_SIN_VALOR", "mensaje": "…" }]
}
```

- `aplicable: false` si hay `errores`: no se puede aplicar hasta corregir la planilla.
- `items` también incluye los `IGUAL` y `DIFIERE` (con `cambios` = lo cargado y lo que trae el archivo).
- `huella` = SHA-256 del archivo **más** el plan. Si entre la vista previa y la confirmación alguien cambió el catálogo, el plan es otro y la confirmación da **409** («volvé a revisar la vista previa»).

**Aplicar** (`200`): `{ aplicado: true, convenio: { idconvenio, codigo }, resumen, items }` con cada ítem `estado: "OK"`. Errores: `400` planilla inválida o sin `huella`; `403` sin permiso; `409` la huella no coincide, o falló una escritura; `413` archivo grande. Las escrituras usan los servicios existentes (cada una con su validación y su auditoría) y no son una única transacción: si una falla a mitad de camino la respuesta lo dice, y **volver a aplicar la misma planilla continúa donde quedó** (es idempotente).

**Auditoría:** además de la auditoría de cada alta/cambio (módulos `Convenios`, `Conceptos`, `Parametros`, `Catalogos`, sin empresa, con el actor), cada aplicación deja una entrada `IMPORTACION` en el módulo `Convenios` con el nombre del archivo, su SHA-256 y los totales (no el contenido).

**Seguridad de la subida:** el archivo vive solo en memoria; se mira el contenido real (zip de `.xlsx`) y no la extensión; se corta el zip por tamaño descomprimido declarado (60 MB); se limitan filas y columnas; las celdas se leen como datos (las fórmulas de Excel se rechazan y no se evalúan); un `.xlsx` con macros o vínculos externos se ignora como datos y no se ejecuta nada.

## 6. Ida y vuelta y el ejemplo de Comercio

`exportar` → `vista-previa` del mismo archivo sobre el mismo catálogo da **todo IGUAL**. Y a la inversa: la planilla de ejemplo de Comercio, importada sobre un catálogo vacío, reconstruye sindicato, convenio, 21 categorías con sus escalas, los **23 conceptos del convenio** (haberes, sumas no remunerativas con su antigüedad y presentismo por separado, aportes OSECAC / Art. 100 / FAECyS, contribuciones del CCT y 7 adicionales inactivos), la **aplicación de los 7 conceptos de sistema** (aportes y contribuciones de ley, sin definirlos: tienen que estar cargados) y **12 parámetros legales** (6 de ley y 6 topes del Art. 245); exportar de nuevo (con `legales=todos`) da el mismo contenido. Lo verifica `backend/src/__tests__/conveniosExcel.test.ts`.

**El ejemplo no es una copia:** `backend/src/convenios-excel/ejemploComercio.ts` toma los conceptos, parámetros y parámetros legales de las definiciones exportadas por `scripts/cargar-convenio-comercio.ts` (`CONCEPTOS`, `TOPES_245`) y `scripts/cargar-sistema-legal.ts` (`CONCEPTOS`, `PARAMETROS_LEGALES`), que son la fuente de verdad. Así, importar esa planilla sobre un catálogo cargado con los scripts da todo IGUAL, y un test compara el ejemplo con las definiciones. Lo que los scripts no exportan (sindicato, convenio, categorías y básicos de la escala) está en el ejemplo y hay que mantenerlo igual. Para aplicar el ejemplo en una base, primero tienen que estar cargados los conceptos de sistema (`cargar-sistema-legal.ts`).

## 7. Cambios del formato

La versión está en `Léame!B4`. Agregar una columna opcional al final no cambia la versión mayor; cualquier cambio que rompa planillas viejas sube la versión y el importador conserva el lector de la anterior mientras haga falta. Versión actual: **1**.
