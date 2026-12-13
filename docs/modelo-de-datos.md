# VETRIA HR & Payroll: modelo de datos

Este documento es el contrato de datos que comparten las sesiones de backend base, motor de liquidación, legajos y novedades, y frontend. La fuente de verdad es `backend/prisma/schema.prisma` junto con las migraciones de `backend/prisma/migrations/`. Si este documento y el schema se contradicen, vale el schema y hay que corregir este documento.

Versión 1 (sesión S1, 22/11/2026). Base: Postgres 17 en Supabase, proyecto "Vetria".

---

## 1. Cómo correrlo

```
cd backend
cp .env.example .env              # completar DATABASE_URL, DIRECT_URL, SUPABASE_URL, SUPABASE_ANON_KEY
npm install
npx prisma migrate reset --force  # base vacía: migraciones + seed de arranque
npm run demo:cargar               # datos demo (opcional, todos es_demo)
npm run db:verificar              # verificaciones contra la base real
npx tsc --noEmit
```

- `DATABASE_URL` apunta al pooler en modo transacción (puerto 6543, `?pgbouncer=true`). `DIRECT_URL` apunta a la conexión de sesión o directa (puerto 5432) y la usa `prisma migrate`.
- Prisma está fijado en **6.19.3** y TypeScript en 5.9.3. Prisma 7 elimina `url` y `directUrl` del schema.
- El script de build es `prisma generate && prisma migrate deploy && tsc`, para que Vercel no compile contra un cliente viejo.

---

## 2. Convenciones

| Tema | Regla | Origen |
|------|-------|--------|
| Nombres | Modelos en PascalCase y tablas en snake_case plural con `@@map`. Ids pegados (`idempresa`, `idlegajo`) y nombres con `nm` (`nmempresa`). Las columnas compuestas van en snake_case (`razon_social`, `vigente_desde`). | FixFlota |
| Timestamps | `created_at`, `updated_at` (`@updatedAt`) y `deleted_at` en todo lo editable. `TIMESTAMP(3)` sin zona, guardado en UTC, como en FixFlota. | FixFlota |
| Fechas de negocio | `DATE` (`@db.Date`): vigencias, ingreso, egreso, períodos, fecha de pago. | Nuevo |
| Enums | Enums de Postgres vía Prisma para estados y tipos cerrados. | FixFlota |
| Lo que Prisma no expresa | EXCLUDE, CHECK, únicos parciales, triggers y RLS van en SQL a mano dentro de la migración `20261122120100_restricciones_inmutabilidad_rls`. | Como en el módulo Stock de FixFlota |
| Demo | Columna `es_demo` en grupos, empresas, usuarios, convenios, escalas, parámetros, conceptos, convenio_conceptos, obras sociales, sindicatos, bancos y casos de referencia. Todo lo que cuelga de una empresa demo es demo por herencia. | Regla 6 del prompt |

---

## 3. Diagrama

```mermaid
erDiagram
  empresas_grupos ||--o{ empresas : tiene
  empresas_grupos ||--o{ usuario_grupo : "admins de holding"
  empresas ||--o{ usuario_empresa : membresia
  usuarios ||--o{ usuario_empresa : ""
  usuarios ||--o{ usuario_grupo : ""
  roles ||--o{ rol_permisos : ""
  permisos ||--o{ rol_permisos : ""
  modulos ||--o{ modulos_activos : ""
  empresas_grupos ||--o{ modulos_activos : "por grupo"
  empresas ||--o{ modulos_activos : "override por empresa"

  convenios ||--o{ convenio_categorias : ""
  convenio_categorias ||--o{ convenio_escalas : "vigencia"
  convenio_escalas ||--o{ convenio_escala_valores : adicionales
  conceptos ||--o{ concepto_versiones : "vigencia"
  concepto_versiones ||--o{ concepto_version_bases : ""
  bases_imponibles ||--o{ concepto_version_bases : ""
  concepto_versiones ||--o{ concepto_version_dependencias : ""
  convenios ||--o{ convenio_conceptos : "vigencia"
  empresas ||--o{ empresa_conceptos : "override con vigencia"

  empresas ||--o{ personas : ""
  personas ||--o{ legajos : "reingresos"
  legajos ||--o{ legajo_condiciones : "historial con vigencia"
  legajos ||--o{ legajo_familiares : ""
  legajos ||--o{ legajo_cuentas_bancarias : "cifradas"
  legajos ||--o{ legajo_documentos : "bucket privado"

  empresas ||--o{ periodos : ""
  periodos ||--o{ novedades : ""
  legajos ||--o{ novedades : ""
  tipos_novedad ||--o{ novedades : ""
  periodos ||--o{ importaciones : ""
  importacion_mapeos ||--o{ importaciones : ""
  importaciones ||--o{ importacion_errores : ""

  periodos ||--o{ liquidaciones : "ordinaria, complementaria, SAC..."
  liquidaciones ||--o{ liquidacion_legajos : "copia congelada"
  liquidacion_legajos ||--o{ liquidacion_items : "trazabilidad"
  liquidacion_legajos ||--o{ liquidacion_bases : ""
  liquidacion_legajos ||--o| recibos : ""
  liquidaciones ||--o{ liquidacion_reaperturas : ""
  periodos ||--o{ periodo_reaperturas : ""
```

---

## 4. Tablas por bloque

En la columna **Clave / restricciones**, PK es la clave primaria, UQ un índice único y FKc una FK compuesta que fuerza que el registro relacionado sea de la misma empresa.

### 4.1 Plataforma

| Tabla | Para qué | Clave / restricciones |
|-------|----------|-----------------------|
| `empresas_grupos` | Cuenta contratante. Vetria es un grupo con N empresas; una empresa directa es un grupo con una sola. | PK `idgrupo` Int |
| `empresas` | Empleador (CUIT), con razón social, datos registrales y domicilio. **`idgrupo` es obligatorio.** **`modalidad`** (`TERCERIZADA` \| `AUTOGESTION`, por defecto `AUTOGESTION`): cómo se vende y se opera; informativa, no otorga permisos (ver `soporte.md`). | PK `idempresa` Int. CHECK de CUIT de 11 dígitos. UQ parcial de `cuit` entre no borradas |
| `establecimientos`, `centros_costo`, `puestos` | Estructura por empresa. | `idempresa` NOT NULL. UQ parcial (`idempresa`, `codigo`) en centros de costo |
| `usuarios` | Cuenta de persona. `auth_id` es el id de Supabase Auth. | UQ `email`, `dni` y `auth_id` |
| `roles` | `idempresa` nulo = plantilla; con valor = copia de la empresa. **`ambito`** (`EMPRESA` \| `EQUIPO`): las plantillas de ámbito EQUIPO ("Equipo de Vetria") no se clonan en las empresas. | Igual que FixFlota |
| `permisos` | **Nuevo:** `clave` estable (`legajos.ver`) además de `nmpermiso`. | UQ `clave` |
| `rol_permisos`, `usuario_empresa`, `usuario_grupo`, `usuario_empresa_permisos`, `usuario_permiso_congelado` | Igual que FixFlota: rol más ALLOW/DENY con DENY ganador, admin de holding y cascada con congelado. | CHECK de exactamente un alcance en `usuario_permiso_congelado` |
| `equipo_miembros` | **Equipo de Vetria:** quién es del equipo, su rol (ámbito EQUIPO) y si puede dar de alta y editar empresas y grupos (`puede_gestionar_empresas`, `puede_gestionar_grupos`). Ver `modelo-dos-ramas.md`. | PK `idusuario`. Baja lógica |
| `equipo_cartera` | Qué tiene asignado cada miembro: un grupo (cubre todas sus empresas, también las futuras) **o** una empresa. | CHECK de exactamente un alcance. UQ parciales por (usuario, grupo) y (usuario, empresa) |
| `equipo_modulos` | Qué módulos puede ver cada miembro (se cruzan con los de la empresa). | PK (`idusuario`, `idmodulo`) |
| `modulos` | Catálogo de módulos activables (sembrado). | PK `idmodulo` sin secuencia, UQ `codigo` |
| `modulos_activos` | Activación por grupo **o** por empresa, con `desde` y `hasta` opcionales. | CHECK de exactamente un alcance. UQ parcial por (módulo, grupo) y por (módulo, empresa) |
| `registro_actividad` | Auditoría insert-only. **Nuevo:** `idempresa` e `ip`, y acciones `CONSULTA_SENSIBLE`, `CIERRE`, `REAPERTURA`, `IMPORTACION` y `ACCESO_EQUIPO` (el equipo de Vetria entró a una empresa sin ser miembro, por cartera o como superadmin; una por usuario y empresa por hora; antes `ACCESO_SOPORTE`). | Trigger que rechaza UPDATE, DELETE y TRUNCATE |

**Resolución de módulos activos (la implementa el backend):** si existe una fila de la empresa para el módulo, manda esa. Si no, manda la del grupo. Si no hay ninguna, el módulo está apagado. `activo`, `desde` y `hasta` se evalúan a la fecha actual.

### 4.2 Catálogos generales

| Tabla | Contenido sembrado |
|-------|--------------------|
| `paises`, `provincias`, `localidades` | Argentina y sus 24 jurisdicciones (ISO 3166-2:AR). Las localidades se importan aparte. Ids BigInt como en FixFlota. |
| `condiciones_iva`, `estados_civiles`, `motivos_egreso` | Sembrados con ids fijos y sin secuencia. |
| `obras_sociales`, `sindicatos`, `bancos` | **No se siembran.** Son datos reales que carga o importa Vetria; el demo crea entradas con `es_demo`. |

### 4.3 Convenios y parámetros (con vigencia)

| Tabla | Para qué | Vigencia (EXCLUDE) |
|-------|----------|--------------------|
| `convenios` | CCT o código interno, rubro y sindicato. | No tiene |
| `convenio_categorias` | Categorías de cada convenio. | No tiene |
| `convenio_escalas` | Básico por categoría, con `tipo_valor` (MENSUAL, JORNAL u HORA) y el acuerdo que lo origina. | Por `idcategoria` |
| `convenio_escala_valores` | Adicionales convencionales de la escala (clave → valor). | Hereda la de la escala |
| `parametros_legales` | Alícuotas, topes y mínimos por `clave` global, con `tipo_valor` y `fuente`. **Sin valores reales.** | Por `clave` |

### 4.4 Conceptos y reglas

| Tabla | Para qué |
|-------|----------|
| `conceptos` | Identidad estable: `alcance` (SISTEMA, CONVENIO o EMPRESA), `codigo` y nombre. CHECK de coherencia entre el alcance y las columnas `idconvenio`/`idempresa`. UQ parcial del código por alcance. |
| `concepto_versiones` | Lo que cambia en el tiempo: descripción del recibo, `tipo`, `formula`, `formula_cantidad`, `condicion`, `orden_calculo`, `imprime_recibo`, `modo_redondeo` y `decimales_redondeo`. EXCLUDE por `idconcepto`. |
| `bases_imponibles` | Catálogo sembrado: JUBILACION, INSSJP, OBRA_SOCIAL, CONTRIBUCIONES, ART, SINDICAL, SAC y GANANCIAS (solo códigos). |
| `concepto_version_bases` | Qué bases integra cada versión, con `signo` 1 o -1. |
| `concepto_version_dependencias` | La versión X usa el resultado del concepto Y. El motor ordena topológicamente y falla ante ciclos. |
| `convenio_conceptos` y `convenio_concepto_parametros` | Conceptos que aplica un convenio (de sistema o propios), con vigencia y parámetros tipados. EXCLUDE por (convenio, concepto). |
| `empresa_conceptos` y `empresa_concepto_parametros` | Sobrescritura por empresa: activar o desactivar, cambiar parámetros o reemplazar la fórmula. EXCLUDE por (empresa, concepto). Un concepto que existe solo en una empresa se crea con alcance EMPRESA. |
| `tipos_novedad` | `idempresa` nulo = tipo de sistema (12 sembrados). Alimenta un concepto (`idconcepto`) o una variable del motor (`clave_regla`). |

**Precedencia que tiene que aplicar el motor (S3)** para un legajo y una fecha:
1. Los conceptos que entran son los de alcance CONVENIO del convenio del legajo, más los conceptos listados en `convenio_conceptos` vigentes, más los de alcance EMPRESA de la empresa.
2. A cada uno se le aplica la `empresa_conceptos` vigente, si existe: `activo = false` lo saca, `formula` reemplaza la fórmula y sus parámetros pisan los del convenio.
3. Se toma la `concepto_versiones` vigente a `fecha_reglas`.
4. Las variables `param.*` salen de convenio o empresa, `legal.*` de `parametros_legales`, `escala.*` de `convenio_escala_valores` y `base.*` de las bases acumuladas.

La sintaxis exacta de las fórmulas y la lista cerrada de variables las define S3. Las fórmulas del demo son ilustrativas.

### 4.5 Legajos

| Tabla | Para qué | Notas |
|-------|----------|-------|
| `personas` | Datos personales: documento, CUIL, nacimiento y domicilio. **Por empresa**, no globales. | UQ parcial (`idempresa`, `cuil`). CHECK de CUIL de 11 dígitos |
| `legajos` | Relación laboral: `nrolegajo`, ingreso, antigüedad reconocida, egreso y motivo. | UQ (`idempresa`, `nrolegajo`). FKc a personas de la misma empresa |
| `legajo_condiciones` | **Historial con vigencia:** convenio, categoría, puesto, modalidad, jornada, horas, tipo de remuneración, remuneración pactada, establecimiento, centro de costo, obra social, sindicato y afiliación. | EXCLUDE por legajo. FKc (`idlegajo`, `idempresa`) |
| `legajo_familiares` | Familiares y cargas, con `a_cargo_desde` y `a_cargo_hasta`. | Sin EXCLUDE: puede haber varios a cargo a la vez |
| `legajo_cuentas_bancarias` | `cbu_cifrado`, `alias_cifrado`, `cbu_ultimos4` y `clave_id`. | EXCLUDE: una sola cuenta de cobro vigente por legajo |
| `legajo_documentos` | Metadatos del archivo en el bucket privado (`storage_bucket`, `storage_path`, `sha256`). | Se sirve con URL firmada |

**Origen externo:** `personas`, `legajos`, `legajo_condiciones` y `novedades` llevan `origen_sistema` (por ejemplo `"SEAHEAD"`) e `id_externo`, con UQ parcial por (empresa, origen, id externo) para que una importación se pueda repetir sin duplicar.

### 4.6 Presentismo y novedades

| Tabla | Para qué | Notas |
|-------|----------|-------|
| `periodos` | (`idempresa`, `anio`, `mes`, `tipo`), con estado ABIERTO o CERRADO. | UQ por esa clave. Trigger: CERRADO → ABIERTO solo con una fila previa en `periodo_reaperturas` |
| `periodo_reaperturas` | Quién reabrió, cuándo y por qué. | Además va a `registro_actividad` |
| `novedades` | Legajo, período, tipo, `cantidad` o `importe`, rango de fechas, estado (PENDIENTE, CARGADA, OBSERVADA o APROBADA), quién carga y quién aprueba, e importación de origen con número de fila. | FKc a período y legajo **de la misma empresa**. CHECK: cantidad o importe, **salvo en PENDIENTE** (un borrador puede estar incompleto; desde CARGADA el valor es obligatorio). Trigger: no se tocan las novedades de un período cerrado |
| `importacion_mapeos` | Mapeo de columnas por empresa (JSON). | |
| `importaciones` | Archivo, hash, estado (PROCESANDO, VISTA_PREVIA, CONFIRMADA, DESHECHA o ERROR), contadores de filas y `vista_previa` (JSONB con las novedades candidatas ya validadas entre la revisión y la confirmación; se limpia al confirmar o descartar). | Para deshacer: se dan de baja las novedades con ese `idimportacion` y la importación pasa a DESHECHA |
| `importacion_errores` | Errores y advertencias por fila y columna, con código. | |

### 4.7 Liquidación

| Tabla | Para qué |
|-------|----------|
| `liquidaciones` | Período, `tipo` (ORDINARIA, COMPLEMENTARIA, SAC, VACACIONES, FINAL o RETROACTIVO), `nro` correlativo dentro de (período, tipo), `fecha_pago`, estado (PRELIQUIDADA, CERRADA, REABIERTA o ANULADA), **versión de reglas** (`fecha_reglas`, `version_motor`, `hash_reglas` y `reglas_snapshot`) y `idliquidacion_origen` para complementarias y retroactivos. |
| `liquidacion_legajos` | Resultado por legajo con **copias congeladas** (`nrolegajo`, `apellido_nombre`, `cuil`, `condiciones_snapshot`, `datos_recibo_snapshot` y `entradas`) y totales: remunerativo, no remunerativo, descuentos, neto y contribuciones. FKc a liquidación y legajo de la misma empresa. |
| `liquidacion_items` | Una línea por concepto con código, descripción, tipo e imprime copiados, más cantidad, valor unitario, porcentaje, base, importe, `importe_sin_redondeo`, `formula`, `entradas` (JSON con decimales como string) y `bases`. |
| `liquidacion_bases` | Total por base imponible del trabajador. |
| `recibos` | Número correlativo por empresa, archivo en storage, hash y estado. |
| `liquidacion_reaperturas` | Motivo, usuario y `snapshot_anterior` (lo que estaba cerrado). |
| `casos_referencia` | Entrada (legajo, condiciones y novedades), reglas, `neto_esperado`, `items_esperados`, tolerancia, origen (SEAHEAD, MANUAL o DEMO) y `es_demo`. |

**Inmutabilidad, aplicada por triggers en la base y no solo por la aplicación:**

- **Liquidación CERRADA:** solo puede pasar a REABIERTA, sin cambiar ningún otro campo, y solo si antes se insertó una fila en `liquidacion_reaperturas` con fecha posterior al cierre. No se puede borrar.
- **Liquidación ANULADA:** no se modifica más.
- **Liquidación CERRADA o ANULADA:** no se insertan, modifican ni borran sus `liquidacion_legajos`, `liquidacion_items` ni `liquidacion_bases`.
- **Recibos:** quedan fuera de esa regla porque se generan después del cierre.
- **CHECK de cierre:** una liquidación CERRADA tiene que tener `cerrada_at`, `hash_reglas` y `reglas_snapshot`.

**Flujo de reapertura que tiene que seguir el backend (S5)**, todo dentro de una transacción:
1. Insertar `liquidacion_reaperturas` con el `snapshot_anterior`.
2. Pasar el estado a REABIERTA.
3. Recalcular.
4. Volver a CERRADA con un nuevo `cerrada_at`, `hash_reglas` y `reglas_snapshot`.
5. Registrar la acción en `registro_actividad`.

---

## 5. Tipos numéricos

| Uso | Tipo | Ejemplos |
|-----|------|----------|
| Importes de dinero | `numeric(15,2)` | importes de ítems, totales, neto, básico, remuneración, importe de novedad (hasta 9,99 billones) |
| Valores unitarios | `numeric(15,4)` | valor hora, valor por día (`liquidacion_items.valor_unitario`) |
| Parámetros genéricos | `numeric(18,6)` | `parametros_legales.valor_numerico`, valores de escala y de parámetros de concepto (sirve para importe, porcentaje o cantidad) |
| Alícuotas y porcentajes | `numeric(9,6)` como **fracción**: `0.110000` = 11 % | `liquidacion_items.porcentaje` y parámetros PORCENTAJE |
| Cantidades | `numeric(12,4)` | días, unidades, horas de novedades e ítems |
| Horas semanales | `numeric(6,2)` | `legajo_condiciones.horas_semanales` |
| Resultado antes de redondear | `numeric(20,6)` | `liquidacion_items.importe_sin_redondeo` |

- No hay ningún `float` ni `double`; `verificar-esquema.ts` lo controla.
- En Node se usa `Prisma.Decimal` (decimal.js). Nunca se convierte a `number` para operar.
- En los JSON de trazabilidad los decimales van como string.

---

## 6. Ids

| Familia | Tipo | Por qué |
|---------|------|---------|
| Plataforma: grupos, empresas, usuarios, roles, permisos, módulos activos | `Int` autoincremental | Igual que FixFlota, con el mismo backend de permisos y empresa activa |
| Catálogos de sistema sembrados: módulos, bases, condiciones de IVA, estados civiles, motivos de egreso | `Int` sin secuencia (`@id` sin default) | Ids fijos para referenciar desde el código; no hay `setval` que olvidar |
| Catálogos sembrados con secuencia: permisos, roles, tipos de novedad, países, provincias | `Int` o `BigInt` autoincremental | Admiten altas desde la aplicación. El seed hace `setval` al final |
| Convenios, categorías, obras sociales, sindicatos, bancos | `Int` | Volumen bajo, como en FixFlota |
| Todo el negocio: personas, legajos, novedades, liquidaciones, ítems, escalas, conceptos... | `BigInt` | Mismo criterio que los módulos nuevos de FixFlota (Vehículos, Personal, Stock). `liquidacion_items` crece rápido. En la API se serializan como string |
| `registro_actividad` | `BigInt` | FixFlota ya lo había ensanchado a BigInt |

---

## 7. Decisiones (sección 7 del prompt S1)

### 7.1 Tipo de id
Ver la sección 6. Se descartó **uuid**: FixFlota usa ids enteros y todo su backend (permisos, empresa activa, auditoría) supone enteros. El aislamiento no se apoya en que los ids sean difíciles de adivinar, sino en el filtrado por empresa más las FK compuestas.

### 7.2 Precisión numérica
Ver la sección 5. Se descartó guardar centavos como entero: complica las alícuotas y el redondeo configurable por concepto.

### 7.3 Período y su relación con las liquidaciones
- El `periodo` es mensual por empresa: (`anio`, `mes`, `tipo`), donde `tipo` es MENSUAL, o PRIMERA_QUINCENA y SEGUNDA_QUINCENA, previstas pero sin desarrollar.
- Agrupa las novedades y tiene su propio estado (cerrar el período congela las novedades).
- Un período tiene N `liquidaciones`, distinguidas por `tipo` y `nro`. Por ejemplo, octubre 2026 puede tener ORDINARIA 1, COMPLEMENTARIA 1, COMPLEMENTARIA 2 y VACACIONES 1.
- El SAC se modela como una liquidación de tipo SAC dentro del período de junio o diciembre. La liquidación final es de tipo FINAL dentro del período del egreso.
- Se descartó un período por liquidación: rompía "un mes, varias liquidaciones" y obligaba a duplicar las novedades.

### 7.4 Versión de reglas
- Las reglas no tienen un número de versión global. Cada fila de regla tiene su propia vigencia, y una liquidación se calcula con **lo vigente a `liquidaciones.fecha_reglas`**, que por defecto es el último día del período o la fecha de pago, según decida S3/S5.
- Para saber con qué se calculó, aun si después alguien corrige una fila vigente, cada liquidación guarda:
  - `reglas_snapshot`: JSON con los conceptos y sus versiones (id, fórmula, condición, bases), los parámetros legales, de convenio y de empresa, y las escalas efectivamente usadas.
  - `hash_reglas`: SHA-256 del snapshot canónico. Dos liquidaciones con el mismo hash usaron exactamente las mismas reglas.
  - `version_motor`: versión del código del motor.
  - En cada ítem, `idconceptoversion`, `formula` y `entradas`.
- Se descartó una tabla `versiones_reglas` con número global: obliga a versionar todo junto cada vez que cambia un parámetro y no aporta más que el snapshot más el hash.

### 7.5 Vigencias sin superposición y consulta "vigente a una fecha"
- Rango `daterange(vigente_desde, vigente_hasta, '[]')`, con ambos extremos inclusive. `vigente_hasta` NULL significa sin fin.
- `EXCLUDE USING gist (clave WITH =, rango WITH &&) WHERE (deleted_at IS NULL)` está en `convenio_escalas`, `parametros_legales`, `concepto_versiones`, `convenio_conceptos`, `empresa_conceptos`, `legajo_condiciones` y `legajo_cuentas_bancarias`. Requiere la extensión `btree_gist`, que en Supabase va en el schema `extensions`.
- Un CHECK exige `vigente_hasta >= vigente_desde`.
- **Cerrar un tramo y abrir otro** se hace en una transacción: primero `UPDATE ... SET vigente_hasta = nueva_desde - 1`, después `INSERT` del tramo nuevo. Si el orden se invierte, el EXCLUDE lo rechaza.
- **Consulta del valor vigente**, que usa el índice GiST del propio EXCLUDE:
  ```sql
  SELECT * FROM parametros_legales
  WHERE clave = $1 AND deleted_at IS NULL
    AND daterange(vigente_desde, vigente_hasta, '[]') @> $2::date;
  ```
  Con Prisma: `vigenteDesde: { lte: f }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: f } }], deletedAt: null`. Es correcta, pero no usa el índice GiST; para lotes grandes conviene la versión SQL.

### 7.6 Borrado lógico
- `deleted_at` (baja lógica, la fila sale de los listados) es independiente de `activo`/`activa` (suspendida pero visible), como en FixFlota.
- Tienen baja lógica los maestros y catálogos, legajos, personas, condiciones, novedades y conceptos.
- **No** tienen baja lógica: `periodos` (se cierran), `liquidaciones` (se anulan), ítems, bases y snapshots (son inmutables o se recalculan mientras están preliquidados), `registro_actividad` (insert-only), los errores de importación y las tablas puente sin identidad propia.
- Los únicos de negocio que deben poder reutilizarse tras una baja (CUIT, código de convenio, código de concepto, CUIL) son índices parciales `WHERE deleted_at IS NULL`.
- El número de legajo es único **incluyendo** los borrados, como en FixFlota: un número de legajo no se reutiliza.

### 7.7 Índices para las consultas previsibles

| Consulta | Índice |
|----------|--------|
| Legajos por empresa | UQ (`idempresa`, `nrolegajo`) y parcial `legajos_activos_idx` (`idempresa`, `nrolegajo`) WHERE no borrado y sin egreso |
| Condición vigente de un legajo | GiST del EXCLUDE y (`idlegajo`, `vigente_desde`) |
| Novedades por período | (`idempresa`, `idperiodo`, `estado`) y (`idlegajo`, `idperiodo`) |
| Ítems por liquidación | (`idliquidacionlegajo`, `orden`). `liquidacion_legajos` tiene UQ (`idliquidacion`, `idlegajo`) |
| Conceptos vigentes a una fecha | GiST del EXCLUDE en `concepto_versiones`, (`idconcepto`, `vigente_desde`), y `conceptos` por `idconvenio` / `idempresa` |
| Escala vigente | GiST del EXCLUDE y (`idcategoria`, `vigente_desde`) |
| Parámetro vigente | GiST del EXCLUDE y (`clave`, `vigente_desde`) |
| Auditoría por empresa | (`idempresa`, `created_at`) |

### 7.8 RLS y cifrado de columnas

**Implementado:**
- RLS activado **sin políticas** en todas las tablas de `public`, incluida `_prisma_migrations`.
- `REVOKE ALL` sobre tablas, secuencias y funciones de `public` para `anon` y `authenticated`, más `ALTER DEFAULT PRIVILEGES` para las tablas futuras. Así la API REST de Supabase (PostgREST) no ve nada aunque alguien filtre la clave anon.
- El backend se conecta como `postgres`, dueño de las tablas, y no está sujeto a RLS.
- El event trigger `vetria_rls_automatico` activa RLS en cada tabla nueva que se cree en `public`.
- `verificar-esquema.ts` controla las tres cosas y prueba la API REST.

**Recomendado y no implementado (necesita aprobación):** RLS como segunda barrera entre empresas.
- La idea: un rol de aplicación `vetria_app` sin BYPASSRLS, con políticas `USING (idempresa = current_setting('app.idempresa')::int)` en las tablas con `idempresa`.
- El backend haría `SET LOCAL app.idempresa = …` al inicio de cada transacción.
- Costo:
  - Con el pooler en modo transacción, cada request tiene que ir dentro de una transacción.
  - Las tablas sin `idempresa` (ítems, bases, familiares, cuentas, documentos) necesitan políticas con subconsultas.
  - Las consultas de admin de grupo, que abarcan varias empresas, requieren una lista de empresas en el setting.
- Mientras tanto, la barrera estructural son las **FK compuestas** (`idempresa` repetido en las tablas que cruzan entidades), que impiden en la base mezclar empresas, más el filtrado en los services.

**Cifrado de columnas (modelo listo, implementación en S4):**
- Cifrar en la aplicación con AES-256-GCM, con IV aleatorio por valor. El texto guardado sería `base64(iv) . base64(tag) . base64(ciphertext)` en `cbu_cifrado` y `alias_cifrado`.
- La clave sale de una variable de entorno (`VETRIA_CLAVE_CIFRADO_K1`, 32 bytes en base64) y `clave_id` indica cuál se usó, para poder rotar: se agrega la K2, se recifra en segundo plano y se retira la K1.
- `cbu_ultimos4` permite mostrar el dato enmascarado sin descifrar.
- Toda lectura en claro pasa por un permiso específico (`legajos.ver_datos_bancarios`) y deja un registro `CONSULTA_SENSIBLE`.
- Se descartó `pgcrypto` en la base, porque la clave tendría que viajar en las consultas y quedaría en los logs, y también Supabase Vault, que está pensado para secretos de configuración y no para millones de valores.
- Documentos: bucket privado `legajos-documentos` con URL firmada de corta duración (por ejemplo 60 s), y la descarga también se audita.

---

## 8. Diferencias con FixFlota

| Tema | FixFlota | VETRIA | Por qué |
|------|----------|--------|---------|
| `empresas.idgrupo` | Nullable | Obligatorio | En VETRIA toda empresa pertenece a una cuenta contratante; el modelo A es un grupo de una sola empresa |
| `permisos.clave` | Solo `nmpermiso` | `clave` única más `nmpermiso` | El backend chequea por clave estable; el nombre visible puede cambiar sin romper nada |
| Roles plantilla | Admin y Operador | Administrador de empresa, Liquidador, Operador de novedades, Consulta, **Equipo de Vetria** (id 7, ámbito EQUIPO, por cartera) y **Colaborador** (id 8, reservado para el portal). Los ids 5 y 6 se retiraron | Perfiles del dominio de nómina y modelo de dos ramas (`modelo-dos-ramas.md`, `soporte.md`) |
| `registro_actividad` | Sin empresa, inmutable solo por convención | `idempresa`, `ip`, 5 acciones nuevas y trigger insert-only | Multi-tenant real y datos salariales |
| Legajo | `Personal` plano con convenio, categoría y CBU en la fila | `personas`, `legajos` y `legajo_condiciones` con vigencia; CBU cifrado en una tabla aparte | Historial obligatorio, reingresos y datos sensibles |
| Personas | — | Por empresa, no globales | Aislamiento: un cliente de Vetria no debe ver los datos personales que cargó otro |
| FK compuestas | No se usan | (`idlegajo`, `idempresa`), (`idperiodo`, `idempresa`) y (`idliquidacion`, `idempresa`) | Imposible mezclar empresas a nivel base |
| Catálogos geográficos | `empresas.idpais/idprovincia/idlocalidad` Int sin FK | BigInt con FK reales | Se arrancó limpio (en FixFlota es deuda conocida) |
| Restricciones en SQL | Algunos CHECK | EXCLUDE, CHECK, únicos parciales, triggers, RLS y event trigger | Lo exigen las reglas del prompt |
| Columnas de actor `created_id`/`updated_id` | Solo en Vehículos | No se usan; hay columnas explícitas donde importa (`idusuario_carga`, `idusuario_aprueba`, `idusuario_cierra`) más la auditoría | Evita columnas genéricas que nadie lee |
| Seed | Crea superadmins en Supabase Auth | No crea usuarios | Las cuentas las crea el backend (S2); el seed de S1 no necesita la service role key |

---

## 9. Contrato para las sesiones siguientes

- **S2, backend base:**
  - Reutilizar `resolvePermisosParaEmpresa` y el middleware de empresa activa de FixFlota.
  - Chequear permisos por `permisos.clave`.
  - Al crear una empresa, clonar los roles plantilla (`roles.idempresa IS NULL`) con sus `rol_permisos`, como hace `cargar-demo.ts::clonarRolesPlantilla`.
  - `registrarActividad(client, actor, accion, modulo, idRegistro, { idempresa, entidadNombre, cambios })`: se agrega `idempresa` respecto de FixFlota.
  - Validar que los módulos estén activos según la regla de 4.1.
  - Serializar los BigInt como string.
  - Responder 404 (no 403) cuando el recurso es de otra empresa.
- **S3, motor:**
  - Leer la precedencia de 4.4.
  - Las fórmulas viven en `concepto_versiones.formula`, `formula_cantidad` y `condicion`, más `empresa_conceptos.formula`.
  - Las dependencias declaradas están en `concepto_version_dependencias`.
  - El redondeo, en `modo_redondeo` y `decimales_redondeo`.
  - Los casos de prueba están en `casos_referencia`.
  - La salida esperada por legajo tiene la forma de `liquidacion_legajos`, `liquidacion_items` y `liquidacion_bases`.
- **S4, legajos y novedades:**
  - Nunca hacer UPDATE de una condición vigente para cambiar datos laborales: se cierra el tramo y se inserta uno nuevo.
  - Cifrado según 7.8.
  - Importación: `importacion_mapeos.mapeo` (JSON) y errores en `importacion_errores`.
  - Las filas con dudas quedan como novedades en estado OBSERVADA.
- **S5, liquidación:**
  - Flujo de cierre y reapertura de 4.7.
  - Los recibos se crean después del cierre, con `numero` correlativo por empresa: tomar `MAX(numero) + 1` con un `SELECT ... FOR UPDATE` sobre la empresa, o un contador como `DocumentoContador` de FixFlota.

---

## 9b. Cambios posteriores a S1 (por migración)

- `20261124120000_importaciones_vista_previa`: agrega `importaciones.vista_previa` (JSONB).
- `20261124130000_novedad_pendiente_sin_valor`: el CHECK `novedades_valor_chk` pasa a `estado = 'PENDIENTE' OR cantidad IS NOT NULL OR importe IS NOT NULL`. Motivo: la carga permite guardar una novedad PENDIENTE incompleta; la prueba de punta a punta encontró que el CHECK original la rechazaba con un 500.

- `20261212120000_soporte_modalidad_acceso`: enum `ModalidadEmpresa` y `empresas.modalidad` (NOT NULL, default `AUTOGESTION`: las empresas existentes quedan así), y el valor `ACCESO_SOPORTE` en `AccionAuditoria`. No crea tablas, así que no hace falta activar RLS. El seed agrega los roles plantilla 5 y 6 y les da una copia a las empresas existentes que no la tengan. Ver `soporte.md`.

- `20261212200000_dos_ramas_equipo_cartera`: modelo de acceso en dos ramas. `ACCESO_SOPORTE` pasa a `ACCESO_EQUIPO` (`RENAME VALUE`: no toca filas, el historial insert-only queda igual) y se agrega el módulo de auditoría `Equipo`. Nuevo enum `AmbitoRol` y `roles.ambito`. Tablas `equipo_miembros`, `equipo_cartera` y `equipo_modulos` (con RLS). Datos: se retiran los roles "Soporte de liquidación" y "Administrador de cuenta" (baja lógica de plantilla y copias; quien tenía el segundo pasa a "Administrador de empresa", quien tenía el primero pierde esa membresía). El seed agrega el rol 7 (equipo) y 8 (Colaborador, con copia en cada empresa existente), los permisos `portal.*` (75 y 76) y los módulos reservados `PORTAL`, `BENEFICIOS` y `DOCUMENTOS` (7 a 9).

## 10. Datos de arranque y datos demo

- **`prisma/seed.ts`** (idempotente) carga:
  - 9 módulos (3 reservados) y 76 permisos con ids estables.
  - 6 roles plantilla (ids 1 a 4, 7 y 8; los ids 5 y 6 quedaron retirados). El 8 (Colaborador) se copia a las empresas existentes; el 7 (equipo) no se copia.
  - Condiciones de IVA, estados civiles y motivos de egreso.
  - 8 bases imponibles y 12 tipos de novedad de sistema.
  - Argentina y sus 24 provincias.
  - `setval` de las secuencias al final.
- **`scripts/cargar-demo.ts`** carga:
  - El grupo "Estudio Demo (modelo B)" con 2 empresas de transporte y el grupo "Comercio Directo Demo (modelo A)" con 1 empresa.
  - Los convenios DEMO-UTA y DEMO-COM con escalas en dos tramos.
  - Parámetros legales `demo.*` y 7 conceptos con versiones, bases y dependencias.
  - 3 legajos por empresa, numerados desde 1 en cada una.
  - Novedades de octubre de 2026 y una importación con un error por fila.
  - Una liquidación ORDINARIA cerrada con 3 recibos y un caso de referencia.
  - Todos los valores son números redondos inventados. El script no se vuelve a correr sobre sí mismo: para recargar, se usa `db:reset`.
