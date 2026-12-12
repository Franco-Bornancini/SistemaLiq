# VETRIA: liquidación de sueldos (sesión S5)

Usa el motor de S3 (`motor.md`) sobre los datos de S4 (`legajos-novedades-importacion.md`). Todo cuelga de la **empresa activa** (`X-Empresa-Id`); lo de otra empresa responde **404**. Requiere el módulo **LIQUIDACION**; los reportes, además, el módulo **REPORTES**.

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
