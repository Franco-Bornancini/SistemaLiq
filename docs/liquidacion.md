# VETRIA: liquidación de sueldos (sesión S5)

Usa el motor de S3 (`motor.md`) sobre los datos de S4 (`legajos-novedades-importacion.md`). Todo cuelga de la **empresa activa** (`X-Empresa-Id`); lo de otra empresa responde **404**. Requiere el módulo **LIQUIDACION**; los reportes, además, el módulo **REPORTES**.

Para **empezar a probar** (simulación rápida y liquidación completa con el caso de Comercio, cómo comparar con una calculadora externa y la lista de pendientes) ver [`flujo-de-trabajo-liquidacion.md`](flujo-de-trabajo-liquidacion.md).

## Pruebas

```
npm test                  # 197 unitarias (motor, recibo PDF, comparación, parseo, cifrado, ...)
npm run db:liquidacion    # liquidación completa por HTTP con login real y cuentas hechas a mano
```

La prueba arma su propio convenio, escala, parámetros legales y conceptos (todo inventado), calcula con el motor y compara contra importes escritos a mano. **Borra todo al terminar**, incluidas las liquidaciones cerradas: como son inmutables por diseño, el script desactiva sus triggers dentro de una transacción que solo toca las empresas de prueba.

## Flujo

```
novedades aprobadas  →  cerrar período  →  crear liquidación  →  calcular  →  revisar  →  cerrar  →  recibos
                                              (PRELIQUIDADA)    (repetible)             (CERRADA, numera los recibos)
                                                    ▲                                         │
                                                    └──── reabrir (con motivo) ← REABIERTA ◄──┘
```

| Ruta | Permiso | Qué hace |
|------|---------|----------|
| `POST /liquidaciones` | `liquidaciones.calcular` | Crea la liquidación de un período. **Solo `ORDINARIA`** (ver "Alcance"). La fecha de reglas es el fin del período salvo que se indique otra dentro del período |
| `POST /liquidaciones/:id/calcular` | `liquidaciones.calcular` | Preliquidación. Exige que **todas las novedades del período estén aprobadas**. Repetible mientras esté PRELIQUIDADA o REABIERTA |
| `GET /liquidaciones`, `/:id` | `liquidaciones.ver` | Cabecera con totales (neto, costo laboral) y legajos por estado. **`novedadesPendientes`** (número, también en el listado): novedades del período sin aprobar (pendientes, cargadas u observadas). Mientras sea mayor que 0 no se puede calcular ni cerrar el período; la liquidación solo toma las aprobadas |
| `GET /liquidaciones/:id/legajos` | `liquidaciones.ver` | Legajos liquidados: totales, errores y número de recibo |
| `GET /liquidaciones/:id/legajos/:idll` | `liquidaciones.ver` | **Trazabilidad**: cada ítem con su fórmula, los valores de entrada que leyó, las bases que integra y el importe sin redondear |
| `GET /liquidaciones/:id/snapshot` | `liquidaciones.ver` | Las reglas exactas con las que se calculó (conceptos, fórmulas, parámetros, escalas) y su hash |
| `GET /liquidaciones/:id/comparacion?umbral=20` | `liquidaciones.ver` | Neto contra el mismo tipo del mes anterior cerrado, con alertas por variación mayor al umbral (en puntos porcentuales) y por legajos que aparecen o desaparecen |
| `POST /liquidaciones/:id/cerrar` | `liquidaciones.cerrar` | Cierra, congela y numera los recibos. `omitirConError: true` excluye a los legajos con error |
| `POST /liquidaciones/:id/reabrir` | `liquidaciones.reabrir` | Exige un motivo. Guarda lo que estaba cerrado y anula los recibos hasta el próximo cierre |
| `POST /liquidaciones/:id/anular` | `liquidaciones.anular` | Exige un motivo. Solo desde PRELIQUIDADA o REABIERTA |
| `GET /liquidaciones/:id/legajos/:idll/recibo.pdf` | `recibos.ver` | Recibo individual |
| `GET /liquidaciones/:id/recibos.pdf` | `recibos.exportar` | Lote en un solo PDF (hasta 300 recibos) |
| `GET /liquidaciones/:id/resumen` | `reportes.ver` | Totales, por concepto y por centro de costo |
| `GET /liquidaciones/:id/costo` | `reportes.ver` | **Costo laboral** de la liquidación: totales (remunerativo, no remunerativo, bruto, descuentos, neto, contribuciones, costo total), apertura por grupo y una fila por legajo. `CONSULTA_SENSIBLE`, `no-store` |
| `GET /liquidaciones/:id/legajos/:idll/costo` | `reportes.ver` | Lo mismo para un legajo, con el detalle por concepto (lado trabajador/empleador y grupo) |
| `GET /liquidaciones/:id/costo.xlsx` | `reportes.exportar` | Excel del costo: Resumen, Legajos y Detalle |
| `GET /liquidaciones/:id/exportar.xlsx` | `reportes.exportar` | Excel con 3 hojas: Legajos, Conceptos y Centros de costo |

## Cómo se calcula

1. **Quiénes entran:** legajos de la empresa vigentes algún día del período (ingreso antes del fin y sin egreso, o egreso dentro o después del inicio).
2. **Condición laboral:** la vigente a la fecha de reglas; si el legajo egresó antes, la que tenía el día del egreso. Una **remuneración pactada** en la condición **reemplaza al básico de la escala** (si no hay escala, la crea).
3. **Reglas:** `resolverReglas` del motor, con una carga única de conceptos, parámetros legales y escalas para toda la liquidación (una consulta por tabla, no por legajo).
4. **Entradas:** años y meses de antigüedad (desde `fecha_antiguedad`, o el ingreso, hasta la fecha de reglas), días del período, horas semanales y las **novedades aprobadas** acumuladas por `tipos_novedad.clave_regla`.
5. **Por legajo:** si falla uno, ese legajo queda `CON_ERROR` (con código y mensaje) y los demás se calculan igual. Códigos: `SIN_CONDICION`, `SIN_CONVENIO`, `SIN_ESCALA`, más los del motor (`VARIABLE_INEXISTENTE`, `CICLO_DEPENDENCIAS`, `ENTRADA_DESCONOCIDA`...).
6. **Se guarda** (todo en una transacción): por legajo, copias congeladas de las condiciones y de lo que imprime el recibo, las entradas, los totales, los ítems y el total por base; y en la cabecera, el **snapshot de reglas, su hash SHA-256 y la versión del motor**.

## Cierre

- **El período tiene que estar cerrado primero.** Así las novedades quedan congeladas y no se puede reabrir el período mientras haya una liquidación cerrada.
- **Recálculo en seco:** al cerrar se vuelve a calcular en memoria y se compara con lo guardado (totales por legajo y hash de reglas). Si algo cambió desde el cálculo (una regla, una escala, un legajo), el cierre se rechaza con **409** y hay que volver a calcular: lo que se cierra es lo que se revisó.
- **Recibos:** se numeran correlativamente **por empresa** (se bloquea la fila de la empresa para que dos cierres simultáneos no repitan número). Un legajo `CON_ERROR` no recibe recibo.
- **Inmutable:** una liquidación cerrada no se modifica ni se borra, ni su detalle, **también a nivel de base** (triggers). Lo que cambie después en escalas, conceptos, parámetros o legajos no la afecta (la prueba lo verifica).

### Reapertura

1. Se inserta `liquidacion_reaperturas` con el **motivo** y una copia de lo que estaba cerrado (hash, neto y recibo de cada legajo). Un trigger rechaza reabrir sin esa fila.
2. La liquidación pasa a `REABIERTA`; los recibos pasan a `ANULADO`.
3. Se recalcula **en el lugar**: cada legajo conserva su fila, así que su **recibo conserva el número**.
4. Al cerrar de nuevo, los recibos vuelven a `GENERADO` con el mismo número; no se emiten nuevos.
5. Queda en la auditoría (`REAPERTURA` con el motivo, sin importes).

## Costo laboral

Archivos: `src/liquidacion/costo.ts` (cálculo puro), `src/services/costo.service.ts`, `src/routes/costo.routes.ts`. Pide los módulos LIQUIDACION y REPORTES y respeta la empresa activa (otra empresa: 404). Solo cuenta legajos `CALCULADO`. El recibo PDF del trabajador **no cambia**: no imprime contribuciones.

Fórmulas (todo sale de los totales e ítems congelados, con decimales exactos): `bruto = remunerativo + no remunerativo`; `neto` y `descuentos` tal como se guardaron; `costoTotal = bruto + contribuciones`. Cada respuesta incluye `diferencias` (suma de ítems menos total congelado, debe ser `"0"`).

**Cómo se agrupa** (nada por código de concepto en el programa). Cada ítem APORTE, DESCUENTO o CONTRIBUCION va a un grupo según, en orden:
1. la etiqueta `costo:CLAVE` escrita en las **observaciones** de la versión del concepto (ej. `costo:SIPA`);
2. el mapa configurable `MAPA_CODIGO_A_GRUPO` (código → clave, en `costo.ts`; vacío por defecto);
3. si no hay: `OTROS_CCT` (contribución) u `OTROS_TRABAJADOR` (aporte/descuento).

Claves: `SIPA`, `SINDICAL`, `OBRA_SOCIAL`, `INSSJP`, `ART`, `FAL`, `SCVO`, `OTROS_CCT`, `OTROS_TRABAJADOR`. **Concepto nuevo:** agregar `costo:CLAVE` en sus observaciones; sin etiqueta no se pierde, aparece en "otros" y la suma sigue cerrando. Cada grupo muestra `trabajador`, `empleador` y `total`. La etiqueta se lee de la versión viva del concepto (solo agrupa, no cambia importes). Tests: `src/__tests__/costo.test.ts` (recibo de referencia: costo total 2.152.138,61).

## Recibos

- **PDF desde `pdfkit`** (JavaScript puro: sin binarios, apto para Vercel). Se arma **siempre desde los datos congelados** de la liquidación, nunca desde las tablas vivas.
- Muestra empresa, período, legajo, conceptos en columnas (remunerativo, no remunerativo, descuentos), totales, neto, "acreditado en cuenta terminada en NNNN" y líneas de firma. **El CBU nunca aparece**: solo el banco y los últimos 4 dígitos. Las contribuciones patronales y los conceptos informativos no se imprimen.
- Cada lectura (individual o lote) se registra como **`CONSULTA_SENSIBLE`** antes de entregar el archivo. Las respuestas llevan `Cache-Control: no-store`.
- Los recibos no se guardan como archivo: se regeneran idénticos desde los datos congelados. Guardarlos en un bucket privado con hash es una mejora pendiente.

## Alcance y pendientes

- **Solo la ordinaria mensual.** `COMPLEMENTARIA`, `SAC`, `VACACIONES`, `FINAL` y `RETROACTIVO` están en el modelo pero devuelven 400 con un mensaje claro. **Pregunta abierta para Vetria:** las novedades no registran en qué liquidación se usaron, así que una segunda liquidación del mismo período volvería a incluir las mismas novedades. Hay que decidir cómo se marcan (por ejemplo, novedades asociadas a una liquidación, o conceptos propios de cada tipo) y cómo se calcula el SAC y la liquidación final.
- **Novedades que apuntan directo a un concepto** (`tipos_novedad.idconcepto`) no se usan todavía: solo las que alimentan una variable del motor (`clave_regla`).
- **Archivo bancario** para el pago y **LSD / F.931**: fuera de este tramo (dependen del formato que confirme Vetria y de ARCA).
- **Administración de convenios, escalas, parámetros y conceptos:** por API, ver `convenios-api.md`.
- **Frontend** de preliquidación, detalle con trazabilidad y recibos.
- Los reportes por Excel entregan los importes como número de Excel; el resto del sistema usa decimales exactos.

## Demo

La liquidación demo de octubre (Transporte Norte) sale cerrada **con el período cerrado** y con el snapshot del recibo completo (empresa, período, legajo, condición y cuenta), como las que calcula el sistema; `GET /liquidaciones/:id/recibos.pdf` responde 200. Un demo cargado con la versión anterior se repara con `npm run demo:completar` (idempotente): rellena los snapshots incompletos y cierra el período.
