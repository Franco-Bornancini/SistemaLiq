# VETRIA: liquidar Comercio (CCT 130/75) como el recibo de referencia

Diseño y plan de trabajo a partir de **un recibo de referencia**: `Calculadora Empleados de Comercio - Ignacio online.pdf` (Administrativo A, 10 años de antigüedad, diciembre 2026, jornada completa). Es una simulación de un sitio de terceros (no oficial, sin valor probatorio), pero sirve como **caso de oro**: el sistema tiene que dar el mismo resultado al centavo con datos cargados, no con cuentas escritas a mano.

Objetivo: que cualquier legajo se liquide así, **cargando por convenio y sindicato** los conceptos, fórmulas y parámetros, sin tocar código.

## 1. Anatomía del recibo (todo verificado, cuadra al centavo)

| Bloque | Concepto | Cálculo | Importe |
|---|---|---|---|
| Remunerativo | Básico | 30 días × 43.056 (= escala 1.291.680) | 1.291.680,00 |
| | Antigüedad | 1 % × 10 años × Básico | 129.168,00 |
| | Asistencia y puntualidad (Art. 40) | **1/12** × (Básico + Antigüedad) | 118.404,00 |
| No remunerativo | Recomposición Ac. Abril 2026 | fija 20.000 | 20.000,00 |
| | Antigüedad s/ Recomposición | 1 % × 10 × 20.000 | 2.000,00 |
| | Presentismo s/ Recomposición | 1/12 × (20.000 + 2.000) | 1.833,33 |
| | Incremento Ac. Abril 2026 | fija 80.000 | 80.000,00 |
| | Antigüedad s/ Incremento | 1 % × 10 × 80.000 | 8.000,00 |
| | Presentismo s/ Incremento | 1/12 × (80.000 + 8.000) | 7.333,33 |
| **Bruto** | Remunerativo 1.539.252,00 + No rem. 119.166,66 | | **1.658.418,66** |
| Descuentos | Jubilación | 11 % × remunerativo | 169.317,72 |
| | Ley 19.032 (INSSJP) | 3 % × remunerativo | 46.177,56 |
| | Obra social OSECAC | 3 % × **bruto (con NR)** | 49.752,56 |
| | Aporte solidario Art. 100 | 2 % × **bruto (con NR)** | 33.168,37 |
| | FAECyS Art. 100 | 0,5 % × **bruto (con NR)** | 8.292,09 |
| **Neto** | Bruto − descuentos (306.708,30) | | **1.351.710,36** |

Contribuciones del empleador (no se imprimen en el recibo del trabajador, sí en el costo):

| Concepto | Cálculo | Importe |
|---|---|---|
| Jubilación / SIPA (incluye INSSJP y asignaciones) | 15,5 % × (remunerativo − **detracción 7.003,68**) = 15,5 % × 1.532.248,32 | 237.498,49 |
| FAL (Fondo de Asistencia Laboral, Dto. 407/2026) | 2,5 % × la misma base | 38.306,21 |
| Obra social | 6 % × bruto (con NR) | 99.505,12 |
| ART + FFEP | rotulado "3 %" sobre el bruto | 51.762,56 (ver 5.1) |
| Seguro de Vida Obligatorio | fija | 424,62 |
| INACAP | fija del convenio | 6.391,11 |
| Contribución OSECAC | fija del convenio | 28.000,00 |
| Seguro de Retiro La Estrella | 1,6 % × remunerativo | 24.628,03 |
| Seguro de Vida CCT 130/75 | fija del convenio | 7.203,81 |
| **Subtotal contribuciones** | | **493.719,95** |
| **Costo total empleador** | bruto + contribuciones | **2.152.138,61** |

Lo que enseña el recibo y hoy no está resuelto en el repo:

1. **Cada concepto declara con qué bases se grava.** Los remunerativos integran todas; las sumas no remunerativas integran **solo** `OBRA_SOCIAL`, `SINDICAL` y `ART` (no `JUBILACION`, no `INSSJP`). Eso resuelve el "pendiente confirmar con qué bases se gravan" de las sumas NR.
2. **Presentismo (Art. 40) = 1/12 (8,33 %)** sobre básico + antigüedad (y lo mismo sobre cada suma NR con su antigüedad). Resuelve el pendiente "porcentaje del Art. 40". Se escribe `/ 12` o un parámetro `1/12` exacto; el redondeo es del importe final, a 2 decimales.
3. **Detracción del SIPA** ($ 7.003,68, Ley 27.541): las contribuciones jubilatorias y el FAL se calculan sobre `base.JUBILACION − detracción`; los aportes del trabajador, no. Es un parámetro legal con vigencia, no una constante.
4. **Cuatro familias de conceptos** con dueño distinto (ver 2).
5. **Aportes con base distinta**: jubilación e INSSJP sobre el remunerativo; obra social y sindicato sobre el bruto.
6. **Costo laboral completo**: el recibo de la calculadora agrega "composición salarial" y "costo total empleador". Hoy el PDF no imprime contribuciones (por diseño) y no hay una vista de costo.

## 2. Quién carga qué (esto es lo que hace que "se cargue por convenio y sindicato")

```
Ley / ARCA        →  parámetros legales (alícuotas, topes, detracción)  +  conceptos SISTEMA
Sindicato         →  aportes sindicales (Art. 100: 2 % + 0,5 %), OSECAC           }  conceptos CONVENIO
Convenio (CCT)    →  categorías, escala por mes, sumas del acuerdo, antigüedad,   }  con vigencia y parámetros
                     presentismo, INACAP, seguros del CCT, adicionales
Empresa           →  adicionales fuera de convenio, anula/cambia un concepto o parámetro (empresa_conceptos)
Legajo            →  convenio y categoría (condición laboral), antigüedad, jornada, remuneración pactada
Período           →  novedades aprobadas (ausencias, horas extra, adelantos, días trabajados)
```

| Familia | Dónde vive | Ejemplos de Comercio |
|---|---|---|
| Haberes | concepto CONVENIO + escala | Básico, Antigüedad, Presentismo, sumas NR del acuerdo |
| Aportes de ley del trabajador | concepto SISTEMA + parámetro legal | Jubilación 11 %, Ley 19.032 3 % |
| Cargas del sindicato / obra social del trabajador | concepto CONVENIO (según sindicato) | OSECAC 3 %, Art. 100 2 %, FAECyS 0,5 % |
| Contribuciones del empleador | SISTEMA (de ley) y CONVENIO (del CCT) | SIPA, FAL, OS 6 %, ART, SCVO · INACAP, OSECAC fija, Seguro de Retiro, Seguro de Vida CCT |

El motor actual **ya lo permite** (bases, tipos `APORTE`/`CONTRIBUCION`, parámetros por convenio, vigencias, sobrescritura por empresa). Lo que falta es **cargar** esas reglas y cubrir algunos huecos (sección 5).

## 3. Cómo lo hace una empresa sola y cómo lo hace Vetria

| | Empresa en `AUTOGESTION` | Vetria en `TERCERIZADA` |
|---|---|---|
| Quién mantiene el catálogo (convenio, escala, conceptos, parámetros legales) | **Vetria**, una sola vez, para todos | igual |
| Qué hace la empresa / Vetria con su empresa | Elige su convenio, da de alta legajos con categoría y fecha de antigüedad, carga novedades, revisa y cierra | Lo mismo, por cada cliente de su cartera |
| Dónde se toca por excepción | `empresa_conceptos` (desactivar o cambiar un parámetro) y conceptos EMPRESA (adicionales fuera de convenio) | igual |

Regla de oro: **un cambio de escala o de alícuota se carga una vez en el catálogo con su vigencia y alcanza a todas las empresas**; nadie edita fórmulas por legajo. Las liquidaciones cerradas no se alteran (snapshot).

## 4. Qué tiene que poder hacer el sistema (criterio de "terminado")

1. **Caso de oro.** Con el catálogo cargado (convenio 130-75 + sistema), un legajo Administrativo A, ingreso hace exactamente 10 años, jornada 48 hs, sin ausencias, liquidado a diciembre 2026, da: remunerativo 1.539.252,00 · NR 119.166,66 · bruto 1.658.418,66 · descuentos 306.708,30 · neto 1.351.710,36 · contribuciones 493.719,95 · costo total 2.152.138,61, **y cada línea de la sección 1 coincide**. Es un test automático (`vitest`) que corre contra las reglas **cargadas por el mismo script que usa producción**.
2. **Variantes** del caso de oro (también tests): otras categorías y ramas, 0 años y 25 años de antigüedad, jornada parcial (24 hs), con una ausencia injustificada (sin presentismo), ingreso a mitad de mes, egreso a mitad de mes.
3. **Costo laboral**: el sistema entrega, por legajo y por liquidación, la apertura del costo (neto, seguridad social, costo sindical, obra social, INSSJP, ART, FAL, SCVO) como la "composición" de la calculadora. Pantalla y Excel; el PDF del recibo del trabajador **no** cambia (no imprime contribuciones).
4. **Simulador**: una pantalla para "cuánto cuesta un empleado de la categoría X con N años" sin crear legajo (lo que hace la web de referencia, pero con las reglas propias y trazabilidad).
5. **Nada hardcodeado**: alícuotas, topes, detracción, sumas del acuerdo y adicionales salen de parámetros con vigencia. Cambiar a enero = cargar filas nuevas.

## 5. Huecos concretos y preguntas abiertas

### 5.1 A confirmar con el contador (no bloquean el diseño)
- **ART + FFEP**: el recibo dice "3 %" sobre 1.658.418,66 (= 49.752,56) pero muestra **51.762,56** (3,1212 %). La diferencia (2.010,00) parece una suma fija. Hay que fijar la alícuota real por empresa (la ART es contrato de cada empresa; el 3 % es un valor de ejemplo). Se modela como parámetro **por empresa** (alícuota + suma fija).
- **Alícuota de contribución SIPA (15,5 %)**: depende del tipo de empleador (Pyme / no Pyme) y de la reforma vigente. Parámetro legal con vigencia y selector por empresa.
- **Detracción $ 7.003,68**: confirmar si está vigente en diciembre 2026 y si se actualiza.
- **Topes y mínimos de base imponible** (máximo y mínimo imponible previsional): no figuran en el recibo; hay que cargarlos con su vigencia.
- **Fijas del CCT** (INACAP 6.391,11 · OSECAC 28.000 · Seguro de Vida 7.203,81 · SCVO 424,62): son importes por mes del convenio; verificar origen y si dependen de la categoría o de la jornada.
- **Seguro de Retiro La Estrella 1,6 %**: ¿lo paga toda empresa o solo las adheridas? Si es opcional, va como concepto de convenio desactivable por empresa.
- **Código del sindicato** `FAECYS` provisorio y nombre del convenio (siguen abiertos desde antes).
- **Adicionales** (Art. 23 vidrieras, Art. 30 cajero, Art. 36 choferes): siguen inactivos; Cajero B ($ 625.175,70) sigue pareciendo un error de la fuente.

### 5.2 Huecos del motor / datos (los cubren las tareas)
- **Mes parcial**: el recibo prorratea por días (`30` días × básico diario). La fórmula actual usa el básico completo; falta proporcionalidad por `dias_trabajados` / ingreso / egreso.
- **Antigüedad en años enteros** hoy sale de `anios_antiguedad`; verificar el cálculo en fronteras (cumple años a mitad del período).
- **Bases por concepto**: las sumas NR hoy se cargaron con bases `[]` (deben llevar OBRA_SOCIAL, SINDICAL, ART).
- **Aportes y contribuciones**: no hay conceptos ni parámetros cargados (ver 2).
- **Costo laboral**: no hay vista ni export de contribuciones.
- **Escala de meses anteriores/siguientes**: solo está diciembre 2026. La página de la escala es interactiva (se carga con JavaScript): no se puede leer con una descarga simple. Hay que pasar las escalas por mes (o armar una importación desde planilla).

## 6. Reparto del trabajo

Seis tareas con archivos propios para no pisarse. Las cuatro primeras corren en paralelo; la 5 y la 6 esperan a las anteriores.

| # | Tarea | Toca | Entrega |
|---|---|---|---|
| T1 | Motor: mes parcial y prorrateo, base con detracción, fronteras de antigüedad | `backend/src/motor/`, `backend/src/liquidacion/` (cálculo de entradas) | tests del motor; `docs/motor.md` actualizado |
| T2 | Datos: catálogo completo de Comercio + SISTEMA (haberes con bases correctas, aportes, contribuciones, parámetros legales provisorios con fuente) | `backend/scripts/cargar-convenio-comercio.ts` (y un script hermano para sistema) | script idempotente, en seco por defecto; **sin aplicar en la base compartida** |
| T3 | Costo laboral: apertura del costo por legajo/liquidación, endpoint y Excel | `backend/src/services/` (costo), `backend/src/routes/` | endpoint + Excel + tests; `docs/liquidacion.md` |
| T4 | Frontend: simulador de costo y pantalla de costo en la liquidación | `frontend/` | pantallas con ayuda por módulo y tema claro |
| T5 | Caso de oro e integración | `backend/src/__tests__/` | test que carga el catálogo de T2 y valida los importes de la sección 1 y las variantes |
| T6 | Verificación con la app corriendo y documentación | `docs/`, wiki | recorrido real y lista de diferencias |

Reglas para todas: en seco por defecto, nada se escribe en la base compartida sin OK del dueño; commits solo cuando se pidan; la wiki de Obsidian se actualiza al terminar cada tarea con lo importante.
