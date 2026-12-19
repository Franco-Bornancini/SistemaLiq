# VETRIA: puesta en marcha guiada (de cero al recibo)

Qué es: una guía que, para una empresa, dice **qué paso falta** para poder liquidar y emitir recibos, por qué, y a qué pantalla ir. El estado de cada paso se **calcula en vivo** contra la base: volver a pedirlo (o apretar «Verificar» en la pantalla) es repetir el chequeo y confirmar que el paso quedó bien. No escribe nada.

Para el flujo humano completo (con el ejemplo del recibo de Comercio) ver `flujo-de-trabajo-liquidacion.md`. Este documento es el contrato técnico de la guía y la explicación de cada paso.

## Cómo se usa

1. `POST /empresas/prueba` crea una **empresa de prueba limpia** (tercerizada, marcada `es_demo`, módulos Liquidación, Legajos, Presentismo, Reportes e Importación, sin legajos ni períodos). Se pueden crear varias.
2. `GET /empresas/:id/puesta-en-marcha` devuelve los 13 pasos con su estado. La pantalla muestra el primer paso que no está completo y lo lleva a `rutaFrontend`.
3. Después de cada paso se vuelve a pedir el GET: el paso pasa a `completo`, o aparece en `con_problemas` con el motivo.

> Las rutas **no llevan prefijo `/api`**: el frontend arma la URL con `API_URL` (igual que el resto). Los GET/POST llevan la cookie de sesión; el POST lleva el token CSRF como cualquier escritura.

## Contrato

### `GET /empresas/:id/puesta-en-marcha`

Query opcional: `anio` y `mes` (juntos) para evaluar otro mes; `idconvenio` para evaluar un solo convenio. Sin ellos se usa el mes del último período de la empresa o, si no tiene, el mes en curso. Acceso: el mismo que `GET /empresas/:id` (una empresa ajena responde 404). No exige `X-Empresa-Id`.

```json
{
  "empresaId": 130,
  "listoParaLiquidar": false,
  "contexto": {
    "nmempresa": "Empresa de prueba 1",
    "esPrueba": true,
    "modalidad": "TERCERIZADA",
    "anio": 2026, "mes": 12, "fechaReglas": "2026-12-31",
    "convenios": [{ "idconvenio": 25, "codigo": "130-75", "nmconvenio": "COMERCIO" }]
  },
  "pasos": [
    {
      "clave": "escalas",
      "orden": 3,
      "titulo": "Escala salarial",
      "explicacion": "El sueldo básico de cada categoría…",
      "estado": "pendiente | completo | bloqueado | con_problemas",
      "detalle": "21 de 21 categorías con escala vigente al 31/12/2026.",
      "problemas": ["Maestranza · Categoría B: no hay escala salarial vigente al 31/12/2026"],
      "faltaPara": ["convenio"],
      "rutaFrontend": "/convenios/25",
      "accion": { "tipo": "ir", "etiqueta": "Cargar la escala" }
    }
  ]
}
```

- `contexto` es un agregado respecto del contrato mínimo (`empresaId`, `listoParaLiquidar`, `pasos`): dice qué mes y qué convenios se evaluaron.
- `estado`: `completo` (listo) · `pendiente` (se puede hacer ahora) · `bloqueado` (todavía no: faltan los pasos de `faltaPara`) · `con_problemas` (se empezó pero hay algo mal; `problemas` lo explica, máximo 10 y un «… y N más»).
- `faltaPara`: claves de los pasos previos que no están `completo` (siempre se informa, aun si el paso ya tiene su propio estado).
- `accion`: solo cuando no está bloqueado. Hoy `tipo` es siempre `"ir"` (abrir `rutaFrontend`). `cargar_plantilla` **no se implementó** (ver «Qué no hace»).
- `rutaFrontend` es una ruta real de pantalla; en los pasos de liquidación apunta al detalle (`/liquidaciones/123`) cuando la liquidación ya existe.
- `listoParaLiquidar`: los pasos 1 a 9 (hasta **novedades**) están `completo`; o sea, ya se puede crear y calcular la liquidación.

### `POST /empresas/prueba`

Body opcional: `{ "nombre": "Mi empresa de prueba" }` (por defecto «Empresa de prueba N»). Responde `201`:

```json
{ "idempresa": 130, "nmempresa": "Empresa de prueba 1", "cuit": "30129853073", "idgrupo": 101, "modalidad": "TERCERIZADA", "esPrueba": true, "modulos": ["IMPORTACION","LEGAJOS","LIQUIDACION","PRESENTISMO","REPORTES"] }
```

- Usa el alta de empresas de siempre (`crearEmpresa`: clona los roles plantilla, activa los módulos y audita), con la marca `es_demo`. Una empresa `es_demo` ve también los catálogos de demostración; una real, no. Los datos de la empresa de prueba no se mezclan con los de ningún cliente.
- Vive en un grupo propio «Empresas de prueba» (`es_demo`). El CUIT es aleatorio y válido.
- Quién puede: el **superadmin**. Un miembro del equipo necesita poder gestionar grupos y empresas, y solo habilita los módulos que él tiene asignados (si no tiene Liquidación y Legajos, `403`). Su grupo de pruebas queda en su cartera.
- No crea usuarios: el superadmin entra sin membresía; el equipo, por su cartera.

## Los 13 pasos

El convenio y los conceptos son **catálogo de Vetria** (compartido), no de la empresa: la empresa solo los usa. Por eso los pasos 2 a 6 miran el catálogo desde el punto de vista de esta empresa y a la fecha del período.

Qué se evalúa: los convenios que usan los legajos; si todavía no hay legajos, los convenios reales (no demo); si no hay, todos los visibles. Y las categorías que usan los legajos; si no hay legajos, todas las del convenio.

| # | clave | Qué es | Completo cuando | Pantalla | Necesita |
|---|---|---|---|---|---|
| 1 | `empresa` | La empresa y sus módulos | Tiene activos Liquidación y Legajos (informa la modalidad) | `/empresas` | — |
| 2 | `convenio` | Convenio colectivo y categorías | Hay un convenio activo con categorías | `/convenios` (o `/convenios/:id`) | 1 |
| 3 | `escalas` | Básico de cada categoría por fecha | Cada categoría evaluada tiene escala vigente a fin del mes | `/convenios/:id` | 2 |
| 4 | `conceptos` | Líneas del recibo: básico, antigüedad, aportes, contribuciones | Aplican conceptos al convenio, con al menos uno remunerativo y aportes de ley | `/conceptos` | 2 |
| 5 | `parametros` | Valores de ley (alícuotas, topes) | Todo parámetro que usan las fórmulas existe vigente (avisa los marcados «pendiente de validar») | `/parametros` | 4 |
| 6 | `formulas` | **Prueba de cálculo** por categoría | El motor calcula cada categoría (mes completo, 5 años, 48 hs, sin novedades) sin errores; muestra bruto y neto de ejemplo | `/simulador` | 3, 4, 5 |
| 7 | `legajos` | Personas a liquidar | Hay legajos vigentes con condición, convenio, categoría y horas semanales (si alguna fórmula las usa) | `/legajos` | 1, 2 |
| 8 | `periodo` | El mes a liquidar | El período del mes existe | `/liquidaciones` | 1 |
| 9 | `novedades` | Ausencias, extras, adicionales | No quedan novedades sin aprobar (sin novedades también está bien) | `/novedades` | 7, 8 |
| 10 | `liquidacion` | La liquidación ordinaria | Existe la liquidación ordinaria no anulada del período | `/liquidaciones` | 6, 7, 8, 9 |
| 11 | `calculo` | El cálculo | Calculada y sin legajos con error | `/liquidaciones/:id` | 10 |
| 12 | `cierre` | Cierre del período y de la liquidación | Período cerrado y liquidación cerrada (esto numera los recibos) | `/liquidaciones/:id` | 11 |
| 13 | `recibos` | Recibos en PDF | Hay recibos emitidos (se bajan desde el detalle) | `/liquidaciones/:id` | 12 |

El paso 6 es el que más ayuda a entender el sistema: usa **el mismo motor** que la liquidación real (`resolverReglas` + `calcularLegajo`, igual que el Simulador de costo), así que una fórmula rota, una variable inexistente o un parámetro faltante aparecen acá, con el nombre del concepto, antes de tocar un legajo.

### Cómo se repite un paso para corroborar

Volvé a pedir el GET (en la pantalla, «Verificar»). Ejemplos: corregís una fórmula en `/conceptos` → el paso 6 pasa de `con_problemas` a `completo`; cargás las horas semanales de un legajo → el paso 7 deja de listar ese legajo; aprobás las novedades → el 9 pasa a `completo` y el 10 se desbloquea. Si la liquidación ya estaba calculada, «Los datos cambiaron desde el último cálculo» se resuelve con `Volver a calcular` (lo avisa el detalle de la liquidación, no esta guía).

## Qué no hace (a propósito)

- **`cargar_plantilla`**: no se implementó. Cargar conceptos y fórmulas escribe el catálogo **global** que usan todas las empresas; hacerlo con un botón desde una empresa de prueba es riesgoso. Hoy el convenio de Comercio (130-75) se carga con `backend/scripts/cargar-convenio-comercio.ts` y los conceptos de ley con `cargar-sistema-legal.ts`, o desde las pantallas de catálogo. Si se quiere un botón, que sea una acción de catálogo (superadmin) separada.
- No crea legajos, períodos ni liquidaciones de ejemplo: la guía te lleva a cargarlos vos para que se entienda cada pantalla.
- No valida el contenido contable (los parámetros legales provisorios se avisan, no se corrigen).
- Solo evalúa la liquidación **ordinaria mensual** (es la única implementada).
