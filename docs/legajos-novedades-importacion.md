# VETRIA: legajos, novedades e importación (sesión S4)

Complementa a `backend-base.md` (cadena de middlewares, permisos, módulos) y a `modelo-de-datos.md`. Todo lo de esta página cuelga de la **empresa activa** (`X-Empresa-Id`): un recurso de otra empresa responde **404**, no 403.

## Pruebas

```
npm test                 # 176 unitarias: cifrado, CBU, parseo de planillas, validación de novedades, motor, ...
npm run db:legajos       # 77 verificaciones por HTTP con login real
npm run db:novedades     # períodos, novedades, cierre y reapertura
npm run db:importacion   # planillas .xlsx/.csv reales, vista previa, confirmar, deshacer
```

Las tres de `db:*` crean cuentas de Supabase Auth, empresas y datos de prueba y **borran todo al terminar** (`scripts/harness-http.ts`). Necesitan `SUPABASE_SERVICE_ROLE_KEY` y `VETRIA_CLAVE_CIFRADO_K1`.

Si una corrida se corta a mitad de camino (se cerró la terminal, se cortó la sesión), sus datos quedan en la base. `npx ts-node scripts/limpiar-restos-e2e.ts` lista los restos (empresas y grupos `__e2e`, cuentas `@vetria-test.invalid`, convenios `E2E...`, parámetros `e2e.*`) y con `--borrar` los elimina con la misma rutina de las pruebas.

## Legajos

| Ruta | Permiso | Notas |
|------|---------|-------|
| `GET /legajos` | `legajos.ver` | Búsqueda `q` (apellido, nombre, documento, CUIL o número), `estado` (activos, egresados, todos), paginado |
| `POST /legajos` | `legajos.crear` | Persona + legajo + condición inicial opcional. Número de legajo automático. **Reingreso**: si el CUIL ya existe y no tiene legajo vigente se reutiliza la persona |
| `GET /legajos/:id` | `legajos.ver` | Detalle con historial. **El CBU nunca sale acá**, solo enmascarado |
| `PUT /legajos/:id/persona` | `legajos.editar` | Datos personales; la auditoría registra solo los campos que cambiaron |
| `POST /legajos/:id/condiciones` | `legajos.editar` | Historial con vigencia: se agrega una fila y a la anterior se le cierra la vigencia el día previo. Solo hacia adelante |
| `PUT /legajos/:id/egreso` | `legajos.editar` | Cierra la condición y la cuenta vigentes. Un reingreso es un **legajo nuevo** |
| `DELETE /legajos/:id` | `legajos.eliminar` | Solo si no tiene novedades ni liquidaciones; si no, se egresa |
| `POST/PUT/DELETE /legajos/:id/familiares` | `legajos.editar` + módulo **LEGAJOS** | |
| `POST /legajos/:id/cuentas` | `legajos.editar_datos_bancarios` | Valida el CBU (22 dígitos y dígitos verificadores). Cierra la cuenta anterior |
| `GET /legajos/:id/cuentas/:idc/cbu` | `legajos.ver_datos_bancarios` | **Único** camino que entrega el CBU en claro. Registra `CONSULTA_SENSIBLE` antes de responder y no se cachea |
| `GET /catalogos/globales` | `catalogos.ver` o `legajos.ver` | Convenios, obras sociales, sindicatos, bancos, provincias, motivos de egreso, tipos de novedad. Una empresa real **no ve datos demo** |
| `GET/POST/PUT/DELETE /catalogos/{centros-costo,establecimientos,puestos}` | `catalogos.*` | Propios de cada empresa; el mismo código se puede repetir entre empresas |

**Reglas que valida el servicio** (no solo la interfaz): el puesto, el centro de costo y el establecimiento tienen que ser de la empresa; la categoría tiene que ser del convenio; la condición inicial no puede ser anterior al ingreso; no se agregan condiciones después del egreso; fijar una remuneración exige poder verla (`legajos.ver_remuneracion`); sin ese permiso los listados y el detalle devuelven `remuneracion: null`.

### Datos sensibles

- **Cifrado de columnas:** CBU y alias con AES-256-GCM y IV aleatorio (`src/utils/cifrado.ts`). Formato `iv.tag.texto` en base64. La clave sale de `VETRIA_CLAVE_CIFRADO_<ID>` (32 bytes en base64); cada fila guarda su `clave_id`, así que se puede rotar: agregar K2, poner `VETRIA_CLAVE_CIFRADO_ACTIVA=K2`, recifrar y recién después retirar K1. **Si se pierde la clave, el dato no se recupera: guardarla aparte de la base y del repositorio.**
- **Auditoría sin datos:** `registro_actividad` guarda "cambió la cuenta" con los últimos 4 dígitos, nunca el CBU, el alias ni los importes de remuneración (la prueba lo verifica buscando esos textos).
- **Pendiente:** documentos del legajo (`legajo_documentos`): falta el bucket privado y la URL firmada. El helper `registrarConsultaSensible` ya está listo para usarlos.

## Períodos y novedades

Los períodos los usan Presentismo, Importación y Liquidación (alcanza con cualquiera de los tres módulos); las novedades, Presentismo o Importación.

| Ruta | Permiso | Notas |
|------|---------|-------|
| `GET/POST /periodos` | `periodos.ver` / `periodos.crear` | Mensual; la quincenal está en el modelo pero se rechaza. Trae el conteo de novedades por estado |
| `GET /periodos/:id/resumen` | `periodos.ver` | Novedades por estado, legajos con novedades y liquidaciones |
| `POST /periodos/:id/cerrar` | `periodos.cerrar` | **Solo si todas las novedades están aprobadas** |
| `POST /periodos/:id/reabrir` | `periodos.reabrir` | Exige un motivo (5+ caracteres). Queda en `periodo_reaperturas` y en la auditoría (`REAPERTURA`). No se reabre con una liquidación cerrada |
| `GET /novedades` | `novedades.ver` | Filtros por período, legajo, estado y tipo |
| `POST /novedades` | `novedades.crear` | Valida contra tipo, período y legajo (ver abajo) |
| `PUT/DELETE /novedades/:id` | `novedades.editar` / `.eliminar` | Editar una aprobada la devuelve a CARGADA |
| `POST /novedades/estado` | `novedades.aprobar` | Cambio en bloque (CARGADA, OBSERVADA, APROBADA), **atómico**: o cambian todas o ninguna |

**Estados:** `PENDIENTE` (borrador, puede no tener valor) → `CARGADA` → `OBSERVADA` | `APROBADA`. Una novedad sin valor no puede pasar de PENDIENTE sin completarse. Quien aprueba queda registrado (`idusuario_aprueba`, `aprobada_at`); no se impide que quien cargó también apruebe (decisión de producto pendiente).

**Validaciones de una novedad** (`validarValores`, función pura): el tipo existe y es de sistema o de la empresa; el legajo estuvo vigente algún día del período; cantidad o importe según la unidad del tipo (nunca los dos); mayor que cero; hasta 4 decimales en cantidad y 2 en importe; los días no superan los del período y las horas no superan 24 por día; los tipos con rango (licencias) exigen fechas desde/hasta dentro del período.

**Período cerrado = novedades congeladas**, y no solo en el servicio: un trigger de la base rechaza modificarlas, y otro rechaza reabrir sin la fila de reapertura posterior al cierre.

## Importación por Excel o CSV

Requiere el módulo **IMPORTACION**. Flujo: **subir → revisar → confirmar | descartar**, y una importación confirmada se **puede deshacer completa** mientras el período esté abierto.

| Ruta | Permiso |
|------|---------|
| `GET/POST/PUT/DELETE /importacion-mapeos` | `importaciones.ver` / `importaciones.mapeos` |
| `POST /importaciones` (multipart: `archivo`, `idperiodo`, `idmapeo`) | `importaciones.importar` |
| `GET /importaciones`, `GET /importaciones/:id` | `importaciones.ver` |
| `POST /importaciones/:id/confirmar` (`omitirErrores`) | `importaciones.importar` |
| `POST /importaciones/:id/descartar` | `importaciones.importar` |
| `POST /importaciones/:id/deshacer` | `importaciones.deshacer` |

### Mapeo (uno o más por empresa, porque cada cliente manda su planilla)

```json
{
  "legajoPor": "nrolegajo",            // o "cuil" o "dni"
  "columnaLegajo": "Legajo",
  "columnas": [ { "encabezado": "Días", "tipo": "DIAS_TRABAJADOS" },
                { "encabezado": "Hs 50%", "tipo": "HS_EXTRA_50" },
                { "encabezado": "Adelanto", "tipo": "ADELANTO" },
                { "encabezado": "Licencia", "tipo": "LICENCIA_ENFERMEDAD" } ],
  "columnaDesde": "Desde", "columnaHasta": "Hasta"   // solo si hay tipos con rango
}
```

Cada columna produce novedades de **un tipo** (el valor va a cantidad o a importe según la unidad del tipo). Una celda vacía o en 0 no genera nada. Se valida al guardar: tipos existentes, columnas no repetidas y columnas de rango cuando hacen falta.

### Qué hace la vista previa

- **Archivo:** `.xlsx` o `.csv` (separador `;`, `,` o tab, con o sin BOM), hasta **5 MB**, **5000 filas** y 60 columnas. Se mira el contenido real y no la extensión; un `.xlsx` es un zip, así que se suma su tamaño descomprimido declarado (máx. 60 MB) para cortar una bomba de compresión. El archivo vive solo en memoria.
- **Formato numérico argentino:** `22`, `22,5`, `1.234,50`, `$ 1.500,00`. Un punto seguido de exactamente 3 dígitos es separador de miles (`1.500` = 1500); en otro caso es decimal (`12.5`). Fechas `dd/mm/aaaa`, `aaaa-mm-dd`, fechas de Excel o serial.
- **Por fila:** una fila con **algún error no importa nada** (ni sus columnas buenas): se corrige y se vuelve a subir. Errores con fila, columna y código: `LEGAJO_INEXISTENTE`, `LEGAJO_AMBIGUO`, `LEGAJO_VACIO`, `VALOR_INVALIDO`, `VALIDACION`.
- **Advertencias** (la novedad se importa como **OBSERVADA** con el motivo): `DUPLICADO` (ya hay una del mismo tipo para el legajo en el período, o aparece dos veces en la planilla) y `VALOR_ALTO` (más de 100 horas).
- **Confirmar** es atómico (una reserva con `UPDATE ... WHERE estado = 'VISTA_PREVIA'` evita que dos confirmaciones dupliquen) y, si hay filas con error, exige `omitirErrores: true`. Un mismo archivo no se importa dos veces en el mismo período (hash SHA-256) mientras la anterior siga confirmada.
- **Deshacer** da de baja todas las novedades de la importación; **no** si alguna ya está aprobada (alguien la revisó: primero se devuelve a revisión).
- **Auditoría:** una entrada `IMPORTACION` por confirmar, descartar o deshacer, con los totales y sin los datos de la planilla.

## Hallazgos de la prueba de punta a punta

1. El CHECK de S1 exigía valor en toda novedad, pero el servicio permite un borrador PENDIENTE incompleto: la base lo rechazaba con un 500. Se relajó **solo para PENDIENTE** (migración) y el servicio impide que una novedad sin valor pase de estado.
2. Al extraer la validación a una función pura se perdieron las barras invertidas de dos regex y toda cantidad se rechazaba. Lo detectó la prueba de importación; ahora hay pruebas unitarias de `validarValores`.
3. Las transacciones de Prisma vencían a los 5 s con la base lejos (ya corregido en S2b con un margen de 30 s).

## Pendiente

- Documentos del legajo (bucket privado y URL firmada).
- Carga y administración de convenios, escalas y conceptos por API (hoy se cargan directo en la base).
- Decidir si quien carga una novedad puede también aprobarla.
- Recifrado en segundo plano al rotar la clave de cifrado.
