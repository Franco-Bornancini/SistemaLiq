# VETRIA: motor de liquidación (S3)

Módulo puro en `backend/src/motor/`: sin acceso a la base, sin Prisma Client, sin reloj. Recibe reglas y entradas ya cargadas y devuelve el cálculo. Todo el dinero es `Decimal` (decimal.js, configurado a 40 dígitos); en los JSON de trazabilidad los decimales van como string. Los valores de `fixtures-demo.ts` y de `cargar-demo.ts` son inventados.

```
backend/src/motor/
  formula/parser.ts     tokenizador + parser (sin eval)
  formula/evaluador.ts  evaluación con Decimal
  variables.ts          lista cerrada de variables y funciones
  dependencias.ts       orden topológico
  calculo.ts            calcularLegajo(entradas, reglas)
  reglas.ts             resolverReglas, armarSnapshot, hashReglas, VERSION_MOTOR
  entradas.ts           años/meses de antigüedad, suma de novedades
  casos.ts              runner de casos de referencia
  index.ts              API pública
```

## 1. Lenguaje de fórmulas

Se usa en `concepto_versiones.formula`, `formula_cantidad` y `condicion`, y en `empresa_conceptos.formula`.

| Elemento | Sintaxis |
|----------|----------|
| Números | `123`, `0.06` (decimal con punto; sin exponente) |
| Booleanos | `verdadero`, `falso` |
| Aritmética | `+ - * /` y paréntesis; `-x` unario. Dividir por cero es un error. |
| Comparación | `== != < <= > >=` (no se encadenan: `a < b < c` es error) |
| Lógica | `y` / `&&`, `o` / `||`, `no` / `!` |
| Funciones | `redondear(x, n)`, `tope(valor, techo)`, `minimo(a, b, ...)`, `maximo(a, b, ...)`, `si(cond, entonces, sino)`, `abs(x)` |

- `y`, `o`, `no`, `verdadero` y `falso` son palabras reservadas. `=` solo no existe: se compara con `==`.
- Precedencia, de menor a mayor: `o`, `y`, `no`, comparación, `+ -`, `* /`, signo.
- `redondear(x, n)` redondea half-up a `n` decimales (entero de 0 a 10).
- `tope(valor, techo)` = el menor de los dos.
- `si()` evalúa solo la rama elegida: `si(dias == 0, 0, total / dias)` no divide por cero.
- La **condición** tiene que dar booleano (una comparación o una combinación lógica); la **fórmula** y la **cantidad**, número. Mezclarlos es un error `TIPO_INVALIDO`.
- No hay cadenas, asignaciones, bucles ni llamadas a nada fuera de la lista. Una función desconocida es `FUNCION_INEXISTENTE`.

Ejemplos (de `cargar-demo.ts`):

```
basico_escala
c0010 * param.porcentaje_antiguedad * anios_antiguedad
(c0010 + c0020) * param.porcentaje_presentismo        condición: ausencias_injustificadas == 0
tope(base.JUBILACION, legal.demo.tope_base_a) * legal.demo.alicuota_aporte_a
```

## 2. Variables (lista cerrada)

| Variable | Qué es | De dónde sale |
|----------|--------|---------------|
| `c<codigo>` | Importe (ya redondeado) de otro concepto, p. ej. `c0010`. El código empieza con dígito. Vale 0 si ese concepto no aplicó (condición falsa o importe 0). | Resultado del cálculo |
| `param.<clave>` | Parámetro **del propio concepto**: el de `convenio_concepto_parametros`, pisado por `empresa_concepto_parametros`. | `ConceptoRegla.parametros` |
| `legal.<clave>` | Parámetro legal vigente a la fecha de reglas. La clave puede tener puntos: `legal.demo.tope_base_a`. | `ReglasCalculo.parametrosLegales` |
| `escala.basico`, `escala.<clave>` | Básico y adicionales de la escala vigente de la categoría del legajo. | `ReglasCalculo.escala` |
| `basico_escala` | Alias de `escala.basico`. | idem |
| `base.<CODIGO>` | Total acumulado de la base (JUBILACION, INSSJP, OBRA_SOCIAL, CONTRIBUCIONES, ART, SINDICAL, SAC, GANANCIAS), con los importes ya redondeados y el signo de cada concepto. | Cálculo |
| `cantidad` | Resultado de `formula_cantidad` del mismo concepto (solo en su `formula`). | Cálculo |
| Entradas estructurales | `anios_antiguedad`, `meses_antiguedad`, `dias_periodo`, `dias_vinculo`, `dias_liquidados`, `horas_semanales`. Si la fórmula las usa y no se informaron: `ENTRADA_FALTANTE`. | `entradas` |
| Entradas de novedades (valen 0 si no hay novedad) | `dias_trabajados`, `horas_extra_50`, `horas_extra_100`, `ausencias_injustificadas`, `ausencias_justificadas`, `dias_licencia_enfermedad`, `dias_licencia_especial`, `dias_vacaciones`, `llegadas_tarde`, `adelantos`, `descuentos_varios`, `adicionales_importe` | `entradas` (por `tipos_novedad.clave_regla`) |

Agregar una variable de entrada nueva = agregarla a `VARIABLES_ENTRADA` (`variables.ts`); una clave de `entradas` que no esté en la lista falla con `ENTRADA_DESCONOCIDA` (atrapa errores de tipeo).

**Validación previa.** Antes de calcular se parsean todas las fórmulas y se comprueba que cada variable exista (concepto presente en las reglas, `param`/`legal`/`escala` con valor, base conocida). Un concepto desactivado por la empresa que otro usa con `c<codigo>` falla con `VARIABLE_INEXISTENTE` y el mensaje nombra concepto y campo. Falla aunque la condición del concepto sea falsa: las reglas tienen que ser coherentes.

## 3. Orden de cálculo

Orden topológico (Kahn). Las aristas son la unión de:
- `dependencias` declaradas (hacia un concepto ausente se ignoran: son una pista de orden),
- cada `c<codigo>` que aparece en `condicion`, `formula_cantidad` o `formula`,
- cada `base.X`: depende de **todos** los conceptos que integran la base X (no hace falta declararlo).

Entre conceptos listos a la vez se elige primero el menor `ordenCalculo` y después el menor código, así que el resultado es determinista. Un ciclo (también por bases o por un concepto que se usa a sí mismo) lanza `CICLO_DEPENDENCIAS` con el camino: `Ciclo de dependencias entre conceptos: 0010 -> 0020 -> 0010`.

## 4. `calcularLegajo(entradas, reglas)`

```ts
import { calcularLegajo } from "./motor";
const r = calcularLegajo(
  { anios_antiguedad: "11", dias_trabajados: "22" },   // decimales como string
  reglas,                                              // ReglasCalculo (ver resolverReglas)
);
```

Por cada concepto, en orden: condición → `formula_cantidad` → `formula` → redondeo (`modoRedondeo`, `decimalesRedondeo`) → se suma a sus bases (con el signo de cada base).

- **Redondeo:** `NINGUNO`, `MATEMATICO` (half-up), `BANCARIO` (half-even), `ARRIBA` (hacia +∞), `ABAJO` (hacia -∞). `decimalesRedondeo` de 0 a 6. El importe sale del valor sin redondear; los totales y las bases usan el importe redondeado.
- **Omisión:** condición falsa, o importe 0 sin cantidad, no genera ítem (queda en `omitidos` con el motivo). Un concepto omitido vale 0 para los que lo usan.
- **Ítem:** `codigo, idconcepto, idconceptoversion, descripcion, tipo, imprimeRecibo, orden, cantidad, base, importe, importeSinRedondeo` (6 decimales), `modoRedondeo, decimalesRedondeo, formula, formulaCantidad, condicion, entradas, bases`. `entradas` es `{ variable: valor }` con las variables que la ejecución leyó, decimales como string. `base` es el valor de la primera `base.*` que lee la fórmula (o `null`). `porcentaje` y `valorUnitario` de `liquidacion_items` no los calcula el motor.
- **Totales:** `remunerativo`, `noRemunerativo`, `descuentos` (DESCUENTO + APORTE), `contribuciones` y `neto = remunerativo + noRemunerativo - descuentos`. Los INFORMATIVO no suman. `bases` lista el total de cada base que algún concepto integra, y `ordenCalculo` el orden usado.
- Errores: `ErrorMotor` con `codigo` (`FORMULA_SINTAXIS`, `VARIABLE_INEXISTENTE`, `CICLO_DEPENDENCIAS`, `DIVISION_POR_CERO`, `TIPO_INVALIDO`, `ENTRADA_FALTANTE`, `ENTRADA_DESCONOCIDA`, `ENTRADA_INVALIDA`, `REGLAS_INVALIDAS`, `REGLAS_AMBIGUAS`, ...) y `detalle`. Lanza en vez de devolver un resultado parcial; S5 decide cómo guardarlo en `liquidacion_legajos.errores`.

## 5. Reglas vigentes, snapshot y hash

`resolverReglas(datos, { fechaReglas, idempresa, idconvenio, idcategoria })` aplica la precedencia de `modelo-de-datos.md` 4.4 sobre filas ya cargadas (S5 hace las consultas; fechas como `YYYY-MM-DD`, ids BigInt como string):

1. Entran los conceptos CONVENIO del convenio, los de `convenio_conceptos` vigentes y los EMPRESA de la empresa. Los de otro convenio o de otra empresa nunca entran.
2. `empresa_conceptos` vigente: `activo=false` lo saca; `formula` y `descripcion` reemplazan; sus parámetros pisan los del convenio.
3. Se toma la `concepto_versiones` vigente a `fechaReglas`; sin versión vigente, el concepto no aplica.
4. `param.*`, `legal.*` (solo los que alguna fórmula usa) y la escala vigente de la categoría. Vigencia con extremos inclusive; dos filas vigentes para la misma clave dan `REGLAS_AMBIGUAS`.

`armarSnapshot(reglasPorLegajo)` une las reglas de todos los legajos de una liquidación (sin repetir) en el `reglasSnapshot` (`esquema: 1`, `fechaReglas`, `conceptos` con versión, fórmula, condición, bases y parámetros, `parametrosLegales`, `escalas`). `hashReglas(snapshot)` es el SHA-256 hex del JSON canónico (claves ordenadas recursivamente, sin espacios, arrays en su orden, sin `number` no enteros). `VERSION_MOTOR` va a `liquidaciones.version_motor`.

## 6. Casos de referencia

`ejecutarCasoReferencia(caso)` / `ejecutarCasosReferencia(casos)` deriva las entradas (`anios_antiguedad` y `meses_antiguedad` desde `fechaIngreso` a la fecha de reglas, novedades sumadas por `claveRegla`), calcula y compara neto e ítems contra `netoEsperado` / `itemsEsperados` con `tolerancia` (`"0"` = exacto). Si hay `itemsEsperados`, el conjunto de códigos tiene que coincidir. Un error del motor se informa como diferencia.

Forma de un caso (la que el runner espera en `casos_referencia`):

```ts
{ nmcaso, fechaReglas: "2026-10-31", netoEsperado: "1360559.20", tolerancia: "0",
  entrada: { fechaIngreso: "2015-03-01", novedades: [{ claveRegla: "dias_trabajados", valor: "22" }], entradas: {} },
  reglas: ReglasCalculo,                 // columna `reglas`
  itemsEsperados: [{ codigo: "0010", importe: "1100000.00" }, ...] }
```

Los tests (`npx vitest run`) incluyen la liquidación demo de Transporte Norte (3 legajos, importes escritos literalmente), ciclos, variables inexistentes, redondeo, condiciones, vigencias, precedencia convenio/empresa, snapshot y hash.

## 7. Mes parcial, bases con detracción y antigüedad (Comercio, T1)

### 7.1 Base 30 días: `dias_vinculo` y `dias_liquidados`

Regla de Comercio (CCT 130/75): el mes vale **30 días** (también febrero y los meses de 31) y el básico diario es `escala / 30`. El armado de entradas (`entradasCalendario`, `motor/entradas.ts`; lo usa `liquidacion/calculo.ts`) agrega tres variables estructurales:

| Variable | Qué es |
|----------|--------|
| `dias_periodo` | Días **corridos** del período (28 a 31). **No cambió** y no prorratea: es informativo. |
| `dias_vinculo` | Días del vínculo dentro del período en base 30. Mes completo = 30. Ingreso el día *d*: `30 - (d - 1)` (ingreso el 16 → 15; el 31 → 1). Egreso el día *d* (si no es el último del mes): `min(d, 30)` (egreso el 15 → 15; egreso el último día → 30). Ingreso y egreso en el mismo mes: `egreso - ingreso + 1` con esas reglas. Sin vínculo en el período: 0. Si el período no es un mes calendario completo (quincena): días corridos del tramo con tope 30. |
| `dias_liquidados` | `max(0, dias_vinculo - ausencias_injustificadas)`. Es lo que se paga. Solo las ausencias **injustificadas** descuentan; otras (licencia sin goce, etc.) se restan en la fórmula del concepto. |

`dias_trabajados` sigue siendo la novedad de siempre (no se pisa ni se usa para derivar nada), así que las fórmulas y liquidaciones existentes no cambian.

Fórmula de básico recomendada (multiplicar **antes** de dividir, para no perder centavos con `/ 30`):

```
basico_escala * dias_liquidados / 30        # 30 días: 1.291.680 · 15 días: 645.840 · 29 días: 1.248.624
```

El resto de los haberes cuelga del básico ya prorrateado (`c0100 * 0.01 * anios_antiguedad`, `(c0100 + c0110) / 12`), así que se prorratean solos. Las sumas fijas no remunerativas **no** se prorratean salvo que su fórmula use `dias_liquidados / 30`.

`ejecutarCasoReferencia`: con `entrada.derivarDias: true` (y `fechaIngreso`, `fechaEgreso` opcional) deriva las tres variables tomando como período el mes de `fechaReglas`. Sin el flag no agrega nada (los casos existentes no cambian).

### 7.2 Bases con detracción y contribuciones

`maximo(base.JUBILACION - legal.detraccion_sipa, 0) * 0.155` funciona sin cambios en el motor: `base.X` depende de todos los conceptos que integran X, así que la contribución se calcula después de los haberes y sin ciclo. El ítem muestra en `base` el valor de `base.JUBILACION` leído (no el restado). Si la detracción supera la base, da 0 y el ítem queda omitido (`IMPORTE_CERO`). Una contribución puede integrar `CONTRIBUCIONES` y otro concepto leerla después; **leer una base que el mismo concepto integra es `CICLO_DEPENDENCIAS`** (también por un par de conceptos que se leen mutuamente). La detracción se resta entera, no se prorratea por días ni jornada (a confirmar con el contador).

### 7.3 Antigüedad en fronteras

`anios_antiguedad` / `meses_antiguedad` = meses completos desde `fecha_antiguedad` (o ingreso) hasta la fecha de reglas, que por defecto es el **fin del período**. Consecuencias, todas testeadas:

- El aniversario a mitad del período cuenta para **todo** el período (cumple el 20/12 → diciembre paga 10 años). Con una fecha de reglas anterior al aniversario, no cuenta.
- El mes se completa el mismo día-del-mes del ingreso; si ese día no existe (ingreso el 31 o el 29/02) se completa el 1.º del mes siguiente.
- Quien **egresa** antes del aniversario no lo suma: la antigüedad se mide a `min(fecha de reglas, egreso)` (`fechaReferenciaAntiguedad`). Antes se medía siempre a la fecha de reglas.
