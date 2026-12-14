# VETRIA: contrato del simulador de costo (para el backend)

Pantalla: `/simulador` (`frontend/src/features/costo/SimuladorPage.tsx`). Los tipos que el frontend espera están en `frontend/src/features/costo/api.ts`; si este contrato cambia, se cambian allí.

Objetivo: "cuánto cobra y cuánto cuesta una persona de la categoría X con N años en tal mes", **sin crear legajo ni liquidación y sin escribir nada** (ni auditoría de datos sensibles: no hay datos personales). Tiene que usar **el mismo motor y las mismas reglas** que una liquidación real (`resolverReglas` + cálculo), para que el caso de oro de `liquidacion-comercio-diseno.md` dé lo mismo.

## Endpoint

`POST /simulaciones/liquidacion` · sesión + CSRF + `X-Empresa-Id` · permiso `liquidaciones.ver` · módulo `LIQUIDACION`. Se resuelve con la **empresa activa** (cuentan las sobrescrituras y conceptos propios de esa empresa). Solo lectura: se puede usar también en modo soporte/solo lectura.

### Cuerpo (estricto, sin campos de más)

| Campo | Tipo | Notas |
|---|---|---|
| `idconvenio` | int | convenio activo |
| `idcategoria` | int | tiene que pertenecer al convenio |
| `anios` | int 0..60 | años **enteros** de antigüedad; el motor recibe `anios_antiguedad = anios` y `meses_antiguedad = anios * 12` |
| `horasSemanales` | int 1..48 (decimal opcional) | 48 = jornada completa del convenio; se usa como `horas_semanales` |
| `anio`, `mes` | int | mes a simular; la fecha de reglas es el **último día del mes** (como una liquidación ordinaria) |

Supuestos fijos (a documentar en la respuesta como avisos): mes completo (30 días / días del período), sin ausencias ni novedades, sin adicionales de la empresa que dependan de datos del legajo. Si más adelante hace falta, se agregan campos opcionales (`diasTrabajados`, `novedades`), no ahora.

### Respuesta 200

```jsonc
{
  "fechaReglas": "2026-12-31T00:00:00.000Z",
  "convenio":  { "idconvenio": 1, "codigo": "130-75", "nmconvenio": "…" },
  "categoria": { "idcategoria": 1, "codigo": "…", "nmcategoria": "Administrativo A" },
  "entradas":  { "anios_antiguedad": "10", "horas_semanales": "48", "escala.basico": "1291680.00" },
  "totales": {
    "remunerativo": "1539252.00", "noRemunerativo": "119166.66",
    "descuentos": "306708.30", "neto": "1351710.36",
    "contribuciones": "493719.95", "costoTotal": "2152138.61"
  },
  "items": [ /* mismo formato que un ítem de GET /liquidaciones/:id/legajos/:idll */ ],
  "bases": [ { "codigoBase": "JUBILACION", "importe": "1539252.00" } ],
  "costo": { /* mismo formato que GET /liquidaciones/:id/legajos/:idll/costo (ver abajo) */ },
  "avisos": [ "…" ]
}
```

- **`items`**: lista completa de conceptos (remunerativos, no remunerativos, aportes, contribuciones, informativos) con `codigo, descripcion, tipo, imprimeRecibo, orden, cantidad, base, importe, importeSinRedondeo, formula, entradas, bases[{base, signo}]`. Es lo que da la **trazabilidad por concepto**: la pantalla muestra fórmula, entradas, bases e importe sin redondear de cada uno. Incluir las contribuciones (la pantalla las agrupa con `CONTRIBUCION`).
- **`costo`**: **idéntico** al de `GET /liquidaciones/:id/legajos/:idll/costo` (T3, `docs/liquidacion.md` "Costo laboral"; tipo `CostoLegajo` en `backend/src/liquidacion/costo.ts`): `remunerativo, noRemunerativo, bruto, descuentos, neto, contribuciones, costoTotal`, `grupos[{ clave, etiqueta, trabajador, empleador, total }]`, `detalle[{ codigo, descripcion, tipo, lado, grupo, importe }]` y `diferencias`. **Usar `armarCostoLegajo` con los totales e ítems simulados**: así no hay dos cuentas distintas. El frontend agrega la fila "Neto que cobra" con `neto`. Los grupos salen de la etiqueta `costo:CLAVE` de cada concepto; si T2 no la cargó, caen en `OTROS_*` y la suma igual cierra.
- **`avisos`** (string[], puede ir vacío): lo que el usuario tiene que saber para no malinterpretar el número, por ejemplo: parámetros legales marcados como provisorios; escala tomada de un mes distinto al pedido (no debería pasar: ver errores); ART de la empresa sin configurar (se usó un valor por defecto); concepto opcional (p. ej. seguro de retiro) incluido porque la empresa lo tiene activo.
- Importes y cantidades **siempre string**.

### Errores

| Caso | Status |
|---|---|
| Cuerpo inválido (rango, campos de más) | 400 con detalle por campo |
| Convenio o categoría inexistente / la categoría no es del convenio / inactiva | 404 |
| Sin escala vigente para la categoría a la fecha de reglas | 422 `SIN_ESCALA` con mensaje en español ("No hay escala cargada para … en 12/2026") |
| Falla del motor (variable inexistente, ciclo, etc.) | 422 con `codigo` y `mensaje`, igual que `errores` de un legajo `CON_ERROR` |
| Sin permiso / módulo apagado | 403 |

El frontend muestra `error` del cuerpo tal cual.

### Implementación (T9)

- Código: `backend/src/routes/simulaciones.routes.ts` (ruta, zod, límite), `backend/src/services/simulaciones.service.ts` (lecturas), `backend/src/liquidacion/simulacion.ts` (núcleo puro) y `backend/src/validators/simulaciones.ts`. Reutiliza `cargarDatosReglas` (ahora exportada de `liquidacion/calculo.ts`), `resolverReglas`, `calcularLegajo` y `armarCostoLegajo`.
- Respuesta con `Cache-Control: no-store`. Límite: 60 simulaciones por minuto por usuario → 429 `{ error }`.
- 400 usa el formato del resto de las rutas: `{ error: "Datos inválidos", detalles: { fieldErrors, formErrors } }`.
- 422 del motor y `SIN_ESCALA`: `{ error, codigo }` (el del motor agrega `detalle` si lo hay). Convenio o categoría inactivos o borrados → 404.
- `entradas` devuelve todas las variables que recibió el motor (`anios_antiguedad`, `meses_antiguedad`, `dias_periodo`, `dias_vinculo`, `dias_liquidados`, `horas_semanales`) más `escala.basico`.
- `totales` e importes de `items`/`bases` van con 2 decimales (`"1539252.00"`); `costo` sale tal cual de `armarCostoLegajo` (sin ceros de relleno, igual que el endpoint de costo del legajo liquidado).
- Avisos que genera: supuestos del mes (siempre), jornada menor a 48 hs, parámetros legales cuya fuente dice "PENDIENTE" (provisorios), ART sin configuración propia de la empresa y conceptos que la empresa tiene activos. No escribe auditoría (el contrato lo excluye).
- Tests: `backend/src/__tests__/simulaciones.test.ts` (catálogo en memoria armado desde los scripts de carga, a través de la ruta real).

## Qué no hace

No crea ni modifica legajos, condiciones, novedades, liquidaciones, recibos ni snapshots. Un cuerpo idéntico da el mismo resultado (determinista). No pide nada de otro legajo.

## Pruebas sugeridas

1. Caso de oro: Administrativo A de Comercio, `anios: 10`, `horasSemanales: 48`, `anio: 2026`, `mes: 12` → totales y `costo` de la sección 1/4 de `liquidacion-comercio-diseno.md`, al centavo, y los mismos importes que una liquidación real del mismo legajo.
2. `anios: 0` y `anios: 25`; jornada 24 (prorrateo según el motor).
3. Categoría de otro convenio → 404; mes sin escala → 422.
4. No escribe: conteo de filas en legajos/liquidaciones/auditoría igual antes y después.

## Del lado del frontend

`frontend/src/features/costo/api.ts` llama a este endpoint y a los dos de costo (`GET /liquidaciones/:id/costo`, `GET /liquidaciones/:id/legajos/:idll/costo`). Mientras no existan, `VITE_COSTO_MOCK=1` en `frontend/.env.local` (solo en desarrollo) muestra datos de ejemplo del caso de oro.
