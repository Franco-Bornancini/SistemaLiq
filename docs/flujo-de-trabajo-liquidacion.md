# VETRIA: flujo de trabajo, de cero a recibos

Para el equipo que empieza a probar liquidaciones reales. Está escrito con el recibo de referencia de Comercio (Administrativo A, CCT 130/75, diciembre 2026, 10 años de antigüedad) como ejemplo. Es la misma guía que está al principio de la sección 4 del manual (`docs/manual/manual-pruebas-vetria.html`) y la misma que resume la ayuda por pantalla.

Estado al 14/12/2026 (relevamiento con evidencia en la sección 6): **el sistema cubre el flujo completo, de legajo a recibo en PDF, y el motor reproduce el recibo de referencia al centavo.** Lo que falta para liquidar en serio no es de código sino de validación contable (parámetros legales provisorios) y unos pocos pendientes chicos (sección 7).

---

## 1. Dos caminos

| | **Simulación rápida** | **Liquidación completa** |
|---|---|---|
| Para qué | «¿Cuánto cobra y cuánto cuesta una persona de la categoría X con N años?» Presupuestar, comparar con una calculadora externa | Liquidar el mes de personas reales y entregar recibos |
| Pantalla | `Simulador de costo` | `Legajos` → `Novedades` → `Liquidaciones` |
| Crea datos | **No.** No hay legajo, período ni auditoría | Sí: legajo, período, liquidación, recibos numerados |
| Reglas | Las mismas que la liquidación real (mismo motor) | Las mismas |
| Qué no tiene en cuenta | Ausencias, novedades, mes parcial, adicionales propios de la empresa | Todo eso sí |
| Tiempo | 1 minuto | 10 a 15 minutos la primera vez |
| Quién | Cualquiera con permiso «Liquidaciones – ver» | Quien liquida (tercerizada: equipo de Vetria; autogestión: la empresa) |

**Recomendación para empezar:** hacer primero la simulación rápida (confirma que el catálogo de Comercio está cargado y que el número coincide con la calculadora) y después la liquidación completa del mismo caso (confirma que el flujo de legajos y períodos lleva al mismo número).

---

## 2. Qué tiene que estar listo antes (lo hace Vetria, una sola vez)

| Qué | Estado hoy | Quién |
|---|---|---|
| Convenio **130-75** con sus 21 categorías y la escala de **diciembre 2026** | **Cargado.** La corrida en seco de `cargar-convenio-comercio.ts` del 14/12/2026 dio «0 por crear, 0 por corregir, 96 ya iguales» | Superadmin / catálogo «Ver y editar» |
| Conceptos del convenio (básico, antigüedad, presentismo, sumas no remunerativas, aportes del sindicato, contribuciones del CCT) | **Cargados** (23 conceptos; 7 de adicionales siguen inactivos a propósito) | ídem |
| Conceptos de ley (jubilación, Ley 19.032, SIPA, FAL, obra social, ART, SCVO) y parámetros legales | **Cargados**, con `cargar-sistema-legal.ts`: «20 ya iguales». **Son provisorios**: salieron del recibo de referencia y están marcados «PENDIENTE de validar por el contador» | ídem |
| Una **empresa cliente de prueba**, **tercerizada**, con los módulos Legajos, Presentismo, Liquidación y Reportes (Importación si se va a probar) | Se arma en `Plataforma → Empresas` | Superadmin o quien tenga «alta de empresas» |
| Que la empresa esté **en tu cartera** (o que tengas alcance «todas las empresas») y que tengas esos módulos asignados | Se define en `Plataforma → Equipo` | Superadmin |

> **Ojo con la modalidad.** En una empresa **autogestionada** el equipo de Vetria solo mira: no puede cargar legajos ni calcular. Para probar el flujo completo usá una empresa **tercerizada**. Una liquidación **cerrada no se borra**: no pruebes con una empresa real.

Una vez hecho esto, **no hace falta repetir los pasos 1 a 6 de la guía de pruebas del manual** (grupo, parámetro, convenio, escala, conceptos): sirven para aprender a armar un catálogo desde cero con un convenio de mentira. Para Comercio ya está.

---

## 3. Simulación rápida, paso a paso

Pantalla: `Sueldos → Simulador de costo`. Quién: cualquier persona con «Liquidaciones – ver» en la empresa activa. No escribe nada.

1. Elegí la empresa (arriba, «Operando»). Cuentan los conceptos propios de esa empresa si los tuviera.
2. Convenio **130-75**, categoría **ADM-A «Administrativo · Categoría A»**.
3. Antigüedad **10** años, jornada **48** horas, mes **diciembre 2026**.
4. `Calcular costo`.

**Qué tiene que dar** (es el recibo de la calculadora de Ignacio Online):

| | Importe |
|---|---:|
| Remunerativo | 1.539.252,00 |
| No remunerativo | 119.166,66 |
| Bruto | 1.658.418,66 |
| Descuentos | 306.708,30 |
| **Neto** | **1.351.710,36** |
| Contribuciones del empleador | 493.719,95 |
| **Costo total del empleador** | **2.152.138,61** |

Abrí cada concepto: ves su fórmula, los valores que usó y las bases. Es la mejor herramienta para explicar por qué un número es el que es.

**Avisos que va a mostrar** (están bien, hay que leerlos): supuestos del mes (sin ausencias ni novedades, mes completo) y «parámetros legales pendientes de validar». Si el mes no tiene escala cargada (hoy solo está diciembre 2026) dice «No hay escala cargada para … en NN/AAAA».

---

## 4. Liquidación completa, paso a paso

Ejemplo: una persona, **Administrativo A**, **diez años de antigüedad**, diciembre 2026, sin novedades. Es lo que hace «el mes de la calculadora».

### Datos mínimos

| Dato | Valor del ejemplo | Dónde se carga |
|---|---|---|
| Apellido, nombre, documento, CUIL | los que quieras, inventados (CUIL con dígito verificador válido) | Legajos → Nuevo legajo |
| **Fecha de ingreso** | **01/03/2016** (hace más de 10 años a diciembre de 2026; da «10 años») | ídem |
| «Antigüedad desde» | vacío (= el ingreso) | ídem |
| **Convenio** y **categoría** | **130-75** · **ADM-A** | Condición inicial, en el mismo formulario |
| **Jornada** y **Horas semanales** | Completa · **48** | ídem |
| «Remuneración» | **vacía** (se usa la escala del convenio) | ídem |
| Cuenta bancaria | opcional: sin ella el recibo no dice «acreditado en cuenta» | pestaña Cuentas del legajo |
| Período | Diciembre 2026 | Novedades o Liquidaciones → Abrir período |
| Novedades | ninguna | — |

> **No te saltees «Horas semanales».** Es lo primero que tropieza: el formulario las deja vacías y el básico de Comercio las usa para el prorrateo de jornada. Sin ese dato el legajo queda «Con error: falta cargar las horas semanales». Se arregla en el legajo (pestaña de condiciones) y se vuelve a calcular.

### Los pasos

| # | Qué se hace | Pantalla | Quién | Qué debería pasar |
|---|---|---|---|---|
| 1 | **Entrar a la empresa de prueba** | Selector «Operando» | Equipo | Aparece el menú Sueldos |
| 2 | **Dar de alta el legajo** con su condición inicial | `Legajos` → `Nuevo legajo` | Equipo (tercerizada) o liquidador de la empresa | El legajo figura activo, con condición vigente desde el ingreso |
| 3 | **Abrir el período** | `Novedades` → `Abrir período`, o `Liquidaciones` → `Abrir período` | Equipo o liquidador | Período Diciembre 2026 «Abierto» |
| 4 | **Cargar novedades** (en el ejemplo, ninguna) | `Novedades` o `Importación` (planilla) | Equipo u operador de novedades | Sin novedades no hay nada que aprobar |
| 5 | **Crear la liquidación** | `Liquidaciones` → `Nueva liquidación` (Ordinaria mensual) | Quien calcula | Queda «Preliquidada», vacía |
| 6 | **Calcular** | Detalle de la liquidación → `Calcular` | ídem | 1 legajo calculado, 0 con error |
| 7 | **Revisar**: totales, costo laboral, traza de cada concepto | Detalle → pestañas «Legajos liquidados», «Costo laboral»; clic en la persona | Quien liquida | Los números de la tabla de abajo |
| 8 | **Cerrar el período** | Detalle → `Cerrar período Diciembre 2026` | Quien cierra | Novedades congeladas |
| 9 | **Cerrar la liquidación** | Detalle → `Cerrar liquidación` (tildar la confirmación) | ídem | Cartel «Liquidación cerrada»; recibo **nº 1** |
| 10 | **Bajar los recibos** | `Recibos en PDF` (lote) o `Recibo en PDF` en la persona | Quien tenga «recibos – ver/exportar» | PDF con el recibo; cada descarga queda auditada |
| 11 | **Reportes** (opcional) | `Reportes` → `Exportar a Excel` | Quien tenga «reportes» | Excel con legajos, conceptos y centros de costo |

**Qué ver en el paso 7**, línea por línea (contra el PDF de la calculadora):

| Concepto en Vetria | Código | Importe | En la calculadora |
|---|---|---:|---|
| Sueldo básico (30 días × 43.056) | 1001 | 1.291.680,00 | Básico |
| Antigüedad (1 % × 10 años) | 1010 | 129.168,00 | Antigüedad |
| Asistencia y puntualidad (Art. 40, 1/12) | 1020 | 118.404,00 | Asistencia y Puntualidad |
| Recomposición Acuerdo Abril 2026 | 1003 | 20.000,00 | Recomposición No Rem |
| Antigüedad s/ Recomposición | 1011 | 2.000,00 | Antigüedad-Recomp |
| Presentismo s/ Recomposición | 1021 | 1.833,33 | Presentismo-Recomp |
| Incremento Acuerdo Abril 2026 | 1002 | 80.000,00 | Incremento No Rem |
| Antigüedad s/ Incremento | 1012 | 8.000,00 | Antigüedad-Incremento |
| Presentismo s/ Incremento | 1022 | 7.333,33 | Presentismo-Incremento |
| **Bruto** (rem. 1.539.252,00 + no rem. 119.166,66) | | **1.658.418,66** | Sueldo bruto |
| Jubilación 11 % | 6010 | 169.317,72 | Jubilación |
| Ley 19.032 3 % | 6020 | 46.177,56 | Ley 19.032 |
| Obra social OSECAC 3 % (sobre el bruto) | 2010 | 49.752,56 | Obra Social - OSECAC |
| Aporte solidario Art. 100 2 % | 2020 | 33.168,37 | Sindicato Aporte Solidario |
| FAECyS Art. 100 0,5 % | 2021 | 8.292,09 | FAECyS Art. 100 |
| **Neto** | | **1.351.710,36** | Sueldo neto |

En la pestaña «Costo laboral» (contribuciones, 493.719,95): SIPA 237.498,49 · FAL 38.306,21 · obra social 99.505,12 · ART + FFEP 51.762,56 · SCVO 424,62 · INACAP 6.391,11 · OSECAC fija 28.000,00 · Seguro de Retiro 24.628,03 · Seguro de Vida CCT 7.203,81. **Costo total 2.152.138,61.**

> Las contribuciones del empleador **no se imprimen** en el recibo del trabajador (es a propósito); se ven en `Costo laboral`.

### Cuando algo no sale

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «Falta cargar las horas semanales…» | La condición del legajo no tiene horas | Legajo → condiciones → completar «Horas semanales» (48) → recalcular |
| «El legajo no tiene una condición laboral vigente» | No cargaste condición, o empieza después del período | Agregar condición vigente desde el ingreso |
| «La condición laboral no tiene convenio y categoría» | Quedó «Fuera de convenio» | Elegir 130-75 y la categoría |
| «No hay una escala salarial vigente…» | Esa categoría no tiene escala en el mes | Hoy solo hay diciembre 2026: liquidá diciembre |
| «Hay novedades sin aprobar» | Pendientes, cargadas u observadas | Aprobarlas en Novedades |
| «Primero cerrá el período» | Para cerrar la liquidación el período tiene que estar cerrado | `Cerrar período` |
| «Los datos cambiaron desde el último cálculo» | Cambió algo después de calcular | `Volver a calcular` y revisar de nuevo |

---

## 5. Cómo comparar el recibo de Vetria contra una calculadora externa

1. **Mismos datos.** Misma categoría, mismo mes, mismos años (no fecha de ingreso: la calculadora pide años enteros), jornada completa, **sin ausencias ni adicionales de empresa**. La calculadora de Ignacio Online no incluye adicionales fuera de convenio, plus vacacional, indemnizaciones ni asignaciones familiares.
2. **Mismas bases.** Al revisar, mirá en cada concepto «sobre qué base» se calcula: jubilación y Ley 19.032 van sobre el remunerativo; obra social y sindicato sobre el **bruto con no remunerativo**. Si el neto no coincide, casi siempre es una base.
3. **Línea por línea, no solo el neto.** Usá la tabla del paso 7 de arriba. Las diferencias de centavos suelen venir del **redondeo por concepto** (Vetria redondea cada concepto a 2 decimales y recién después suma; ver `1021` = 22.000 / 12 = 1.833,333… → 1.833,33).
4. **Costo total.** Bruto + contribuciones. Vetria lo muestra en la pestaña «Costo laboral» y en el Simulador.
5. **Composición salarial.** Es lo único que la calculadora **agrupa distinto** (los totales sí coinciden):

| La calculadora dice | Vetria lo muestra como | Cómo se concilia |
|---|---|---|
| Costo sindical **107.683,41** (empleador 66.222,95 + trabajador 41.460,46) | «Sindical» 41.460,46 (solo trabajador) | Los 66.222,95 de la calculadora son INACAP 6.391,11 + OSECAC fija 28.000,00 + Seguro de Retiro 24.628,03 + Seguro de Vida CCT 7.203,81. Vetria pone la OSECAC fija en «Obra social» y los otros tres en «Otros del CCT» (38.222,95) |
| Seguridad social **385.824,41** e INSSJP **67.169,36** | «SIPA» 406.816,21 e «INSSJP» 46.177,56 | La calculadora parte la contribución SIPA de 237.498,49 en 216.506,69 (seguridad social) + 20.991,80 (INSSJP). Vetria no la parte |
| Obra social **149.257,68** | «Obra social» 177.257,68 | Diferencia: la OSECAC fija de 28.000,00 (arriba) |
| ART + FFEP 51.762,56 · SCVO 424,62 · FAL 38.306,21 | Igual | — |

La suma de todo da lo mismo en los dos lados: 800.428,25 (= costo total 2.152.138,61 − neto 1.351.710,36).

6. **La calculadora no es oficial** («no tienen valor probatorio»): sirve para detectar errores groseros y de fórmula, no para validar contablemente. La validación formal la hace el contador.

---

## 6. Qué existe hoy: relevamiento con evidencia

Verificado el 14/12/2026 leyendo el código y corriendo los tests (`npm test` en `backend/`: **22 archivos, 400 tests pasan, 5 `todo`**) y la corrida en seco de los scripts de carga. **No** se levantó la app con un usuario real ni se escribió en la base compartida: lo de pantalla está verificado por lectura de código y `tsc`, no a ojo.

| Etapa | Qué hay | Evidencia | Estado |
|---|---|---|---|
| Alta de legajo + condición (convenio, categoría, jornada, horas) | Formulario único «Nuevo legajo» con condición inicial, historial de condiciones, familiares, cuenta (CBU validado y cifrado) | `frontend/src/features/legajos/NuevoLegajoModal.tsx`, `POST /legajos`, `npm run db:legajos` | **Funciona.** Tropiezo: horas semanales vacías por defecto (corregido el mensaje y la ayuda; ver 7) |
| Importar **legajos** por planilla | **No existe.** La importación es solo de **novedades** | `docs/legajos-novedades-importacion.md`; `/importacion` | **Falta** (pendiente P3) |
| Cargar novedades a mano | Alta, edición, aprobación en bloque, estados | `/novedades`, `backend/src/__tests__/novedades.test.ts`, `npm run db:novedades` | **Funciona** |
| Importar **novedades** por Excel/CSV | Mapeos, vista previa, confirmar, deshacer | `/importacion`, `importacion.test.ts`, `npm run db:importacion` | **Funciona** (necesita módulo Importación) |
| Crear período | Mensual | `/novedades` → Abrir período; **ahora también** desde `/liquidaciones` | **Funciona** (se agregó el botón en Liquidaciones) |
| Crear y calcular preliquidación | Ordinaria mensual; repetible | `POST /liquidaciones`, `/:id/calcular`, `liquidaciones.routes.ts`, `npm run db:liquidacion` | **Funciona** |
| Traza por legajo | Fórmula, entradas, bases, importe sin redondear | `/liquidaciones/:id/legajos/:idll`, `TrazaItems.tsx` | **Funciona** |
| Costo laboral | Por liquidación y por legajo, Excel | `costo.test.ts`, `/costo`, `/costo.xlsx` | **Funciona** |
| Cierre | Recálculo en seco, recibos numerados, inmutable, reapertura con motivo | `docs/liquidacion.md` «Cierre», `db:liquidacion` | **Funciona** |
| Recibos PDF | Individual y lote (hasta 300); sin CBU; auditados | `reciboPdf.ts`, `recibo.test.ts` | **Funciona** (a medias en contenido: ver 7) |
| Simulador | `POST /simulaciones/liquidacion` y pantalla | `simulaciones.test.ts` (a través de la ruta real, con el catálogo de los scripts) | **Funciona** |
| Catálogo Comercio | Convenio, 21 categorías, escala dic-2026, conceptos, parámetros | Corrida en seco: 96 iguales; sistema legal: 20 iguales | **Cargado**, pero **provisorio** |

### El recibo de referencia contra el motor

`comercio-caso-de-oro.test.ts` arma las reglas **desde los mismos scripts de carga** que usa producción (`cargar-convenio-comercio.ts`, `cargar-sistema-legal.ts`), las pasa por `resolverReglas` y `calcularLegajo`, y compara línea por línea. Además se leyó el PDF de la calculadora (texto extraído) y se cotejó cada importe contra el test.

**Resultado: coincide al centavo en las 23 líneas del recibo** (9 haberes, 5 descuentos, 9 contribuciones), en los totales (remunerativo 1.539.252,00; no remunerativo 119.166,66; bruto 1.658.418,66; descuentos 306.708,30; neto 1.351.710,36; contribuciones 493.719,95; costo total 2.152.138,61) y en las bases. **Diferencias de centavos: ninguna. Diferencias de concepto: ninguna.** Lo único distinto es la presentación de la «composición salarial» (sección 5, punto 5), que no cambia ningún total.

Lo que **no** demuestra el caso de oro: que la **liquidación real por legajo** (que arma las entradas desde la base: antigüedad desde fechas, días, horas de la condición) dé lo mismo. El simulador y el caso de oro reconstruyen las entradas por su cuenta. Esa prueba es la liquidación completa de la sección 4; ver P2.

---

## 7. Pendientes, priorizados

Hechos en esta tarea (chicos y seguros, con test o `tsc`):

| | Qué | Dónde |
|---|---|---|
| ✅ | El error «la variable de entrada "horas_semanales" no se informó» ahora dice qué hacer. Test nuevo en el caso de oro | `backend/src/liquidacion/mensajes.ts`, `calculo.ts` |
| ✅ | El campo «Horas semanales» del legajo explica que es obligatorio para liquidar con convenio (48 en Comercio) | `frontend/src/features/legajos/CondicionCampos.tsx` |
| ✅ | `Liquidaciones` tenía el aviso «hay que abrir un período en Novedades» sin botón, y una empresa sin los módulos Presentismo/Importación ni siquiera ve Novedades. Ahora hay `Abrir período` ahí mismo (con permiso `periodos.crear`) | `frontend/src/features/liquidaciones/LiquidacionesPage.tsx` |

Para decidir y hacer (no se implementaron):

| Prio | Pendiente | Por qué importa | Propuesta |
|---|---|---|---|
| **P1** | **Validar con el contador los parámetros legales y las fijas del CCT** (SIPA 15,5 %, FAL 2,5 %, detracción 7.003,68, ART 3 % + 2.010, INACAP, OSECAC, Seguro de Vida, SCVO, Seguro de Retiro 1,6 %) | Salieron del recibo de la calculadora, que no es oficial. Hasta validar, ninguna liquidación sirve como definitiva | Lista de 9 valores para el contador, con fuente. Después, `cargar-sistema-legal.ts --aplicar` con los valores confirmados (OK del dueño) |
| **P1** | **Prueba de la liquidación real contra la base** (no solo motor/simulador) | Es lo que falta para decir «el flujo completo da 1.351.710,36». Los tests con base usan un convenio inventado | La corrida manual de la sección 4 es esa prueba. Si se quiere automatizar: `db:comercio` que cree empresa y legajo de prueba, calcule (sin cerrar: lo cerrado no se borra), compare y limpie |
| **P1** | **Horas semanales vacías por defecto** | Bloquea al primero que cargue un legajo | Opción A (hecha): mensaje y ayuda. Opción B (decisión del dueño): precargar 48 cuando la jornada es completa, o tomarlo del parámetro `jornada_completa_hs` del convenio si falta el dato |
| **P2** | **Solo está la escala de diciembre 2026** | Simular o liquidar noviembre o enero da «No hay escala». La página de la escala no se descarga con una carga simple | Planilla con las escalas por mes + importador de escalas (o editar en `Convenios`) |
| **P2** | **Composición de costo distinta a la calculadora** | Confunde al comparar (sección 5) | Etiquetas `costo:` de INACAP, OSECAC fija, Retiro y Seguro de Vida → grupo «Sindical (empleador)»; y partir SIPA / INSSJP si el contador lo confirma |
| **P2** | **Cuestiones abiertas del prorrateo** (5 `it.todo` en el caso de oro): ¿la detracción y las fijas del CCT se prorratean por mes parcial o jornada parcial? ¿las sumas no remunerativas bajan con una ausencia injustificada? | Cambian los centavos en altas, bajas, medias jornadas y ausencias | Preguntar al contador / CCT; cambiar fórmulas en el catálogo, no código |
| **P2** | **«Está afiliado al sindicato» no se usa en el cálculo**: el Art. 100 se aplica a todos | Un no afiliado podría tener otro tratamiento | Confirmar con el sindicato; si hace falta, condición `afiliado_sindical` como entrada del motor |
| **P3** | **Importar legajos desde planilla** | Cargar 50 personas a mano es lento | Reusar el patrón de `/importacion` (mapeo → vista previa → confirmar) |
| **P3** | **Recibo PDF**: no imprime antigüedad ni jornada, y los recibos no se guardan como archivo | Un recibo de Comercio suele mostrar la antigüedad | Sumar antigüedad y categoría ya congelados en el snapshot; guardar en bucket privado con hash |
| **P3** | **Solo liquidación ordinaria**: SAC, vacaciones, final, complementaria y retroactiva devuelven 400 | El SAC (junio y diciembre) y la liquidación final son parte del trabajo real | Definir cómo se marcan las novedades ya usadas y calcular SAC |
| **P3** | **Archivo bancario, LSD / F.931** | Cierran el circuito de pago y presentación | Esperan formato confirmado y ARCA |
| **P3** | **El PDF del manual (`Manual-de-pruebas-Vetria.pdf`) y el conocimiento del asistente** hay que regenerarlos | Siguen mostrando la versión 1.0 | PDF: imprimir el HTML desde el navegador. Asistente: `npx ts-node src/asistente/generarConocimiento.ts` (escribe en `backend/src/asistente/conocimiento/`, fuera de esta tarea) |
| **P3** | **El frontend no tiene tests automáticos** | Los cambios de pantalla se verifican a mano | Agregar Playwright con el recorrido de la sección 4 contra un entorno de prueba |
