# VETRIA: convenios de ignacioonline.com.ar, orden de carga y fuentes oficiales (T8)

Investigación del 2026-12-14. Solo documentación y datos (`docs/convenios/datos/`); no se tocó código, base ni catálogo.

> **Aviso.** ignacioonline.com.ar es un sitio de **terceros, informativo y sin valor probatorio** (lo dice en sus propias páginas). **Todo dato de este documento y de `docs/convenios/datos/` está «a validar»** contra la fuente oficial de la sección 5 antes de liquidar con él. Se leyeron páginas y datos puntuales con el navegador para cargar escalas; no se copió texto editorial ni se descargó el sitio. Las rutas de datos internas de algunas calculadoras respondieron 403 a una consulta directa y **no se insistió**.

## 1. Inventario del sitio

Menú Calculadoras (`/calculadoras/`): **13 convenios o regímenes con sueldo**, más calculadoras generales.

| # | Convenio / régimen | Sindicato | Páginas | Meses publicados | Estructura de la escala |
|---|---|---|---|---|---|
| 1 | **Comercio CCT 130/75** | FAECyS | Escala interactiva, calculadora con recibo, aguinaldo (SAC), categorías, licencias, vacaciones, ejemplos de liquidación | **abril 2026 a mayo 2027** (14 meses) | 21 categorías en 6 ramas, mensual a 48 hs, proporcional por horas (1 a 48). Suma no remunerativa «Incremento» + «Recomposición». Adicionales (Art. 23, 30, 36) |
| 2 | **Comercio Rama Turismo** (la web lo rotula 547/08, 548/07 y 548/08) | FAECyS | Calculadora con recibo | agosto 2026 a junio 2027 (11) | 34 categorías (A1 a E2), mensual, NR fija + NR única, kilometraje (C4, C5), título |
| 3 | **Comercio Rama Centros de Contacto** (CCT 780/22; título de la página 781/22) | FAECyS | Calculadora vieja (formulario) | solo **2023 y 2024**: desactualizada | 4 categorías, jornada 20 a 48, zona 5 % o 20 %, guardería |
| 4 | **Sanidad CCT 42/89** (laboratorios) | FATSA | Calculadora con recibo | enero a diciembre 2026 (12) | 16 categorías, mensual, adicionales y NR por beneficio, horas extra, rotativos |
| 5 | **Sanidad CCT 108/75** | FATSA | Calculadora (marcada «en etapa de prueba») | mes y año libres (2026 anual) | 6 categorías, 9 adicionales marcables |
| 6 | **UOCRA CCT 76/75** (construcción) | UOCRA | Calculadora con recibo quincenal, escala | **diciembre 2022 a noviembre 2026** (48) | **valor hora** por 5 categorías x 4 zonas; quincenas; sereno mensual |
| 7 | **UATRE / CNTA** (rurales, Ley 26.727) | UATRE | Calculadora con recibo y PDF (SAC y extras tras suscripción) | 2024 a 2027 (selector) | 12 categorías, mensual, zona 20 % |
| 8 | **UTEDyC CCT 804/23** (ex 736/16) | UTEDyC | Calculadora (formulario) | 2023 a 2026 | 10 categorías, jornada 20 a 44 |
| 9 | **SAEOEP CCT 88/90** (enseñanza privada) | SAEOEP | Calculadora + texto de categorías | 2024 a 2026 | 5 categorías, jornada 18 a 45, antigüedad 2/3/4 % por tramo |
| 10 | **Agencias de lotería PBA CCT 664/13** | ALEARA / CAOLAB | Calculadora (formulario) | 2024 a 2026 | 3 categorías, mutual, caja, guardería |
| 11 | **Servicio doméstico** (Ley 26.844, no es CCT) | régimen especial | Escala, calculadora, aportes y contribuciones | enero 2023 a diciembre 2028 | 5 categorías x con/sin retiro, valor hora y mensual, zona 31 % |
| — | Generales (no convenio) | | Liquidación final e indemnización, SAC, valor día y plus de vacaciones, embargo (Dto. 484/87), RG 830 | | |

**No está:** transporte urbano / UTA, ni otros grandes (camioneros, bancarios, metalúrgicos, gastronómicos, etc.). El caso UTA del dueño **no sale de esta web**.

Las calculadoras nuevas (Comercio, Turismo, Sanidad 42/89, UOCRA, UATRE) comparten un **motor genérico configurable por convenio** (conceptos con operaciones, descuentos y contribuciones con vigencia, regímenes de contribución patronal): es un modelo parecido al de Vetria y sirve de guía de qué datos pide un convenio. Las viejas (3, 5, 8, 9, 10) devuelven solo básico, adicionales y descuentos del trabajador.

### 1.1 Comercio: lo leído de la escala (CCT 130/75)

Meses con total bruto (Administrativo A): abr-may-jun 2026 desde 1.210.613 con NR Incremento **100.000** + Recomposición 20.000; jul a nov 2026 hay **una tercera suma de $ 25.000** (cuatro importes por fila: jul, ago, oct, nov); diciembre 2026 básico 1.291.680 con NR 80.000 + 20.000 (coincide con el script de carga); **enero a abril 2027 el NR Incremento baja 20.000 por mes (60.000, 40.000, 20.000, 0) y el básico sube 20.000** (el bruto queda en 1.391.680); **mayo 2027 todo es básico** (1.391.680). Adicionales publicados solo hasta diciembre 2026. Tope Art. 245 solo diciembre 2026.

## 2. Fichas

Referencias: **Reutiliza** = el motor actual alcanza con datos; **Parcial** = alcanza con límites (ver sección 4); **Nuevo** = necesita variables, fórmulas o estructura nuevas.

### 2.1 Comercio Rama Turismo (547/08) — Reutiliza
- Sindicato FAECyS, misma obra social OSECAC y mismas cargas que Comercio. 34 categorías en grupos A a E (E = centros de contacto dentro de Turismo).
- Conceptos: básico, antigüedad 1 % (también sobre la NR fija), asistencia y puntualidad **1/12** (art. 12 b), suma fija NR (120.000 en 2026, baja a 0 en jun 2027), suma única NR 25.000 (algunos meses, sin aportes), título 2,5 % o 5 %, kilometraje C4 y C5, feriados (divisor 25), horas extra (divisor 200).
- Aportes propios: solidario 2 % y FAECyS 0,5 % sobre bruto con NR (art. 32). Contribuciones propias: **INCATUR 1 %** sobre bruto con NR (art. 33) y OSECAC fija 28.000 (3.000 desde 05/2024).
- Diferente de Comercio: no hay ramas por tarea, hay título, kilometraje y feriados.
- Datos volcados: `convenio-547-08-turismo.xlsx`.

### 2.2 Sanidad CCT 42/89 — Parcial
- FATSA, obra social **OSPSA** (3 % trabajador, 6 % empleador). 16 categorías (título universitario A/B, operarios 1 a 7, administrativos a a g).
- Conceptos: básico mensual (sobre 48 hs; reducción por debajo de 36 hs, art. 18), **antigüedad 2,5 % por año hasta 2005 y 2 % desde 2006** (art. 16), zona desfavorable 20 % (art. 68), diferencia de caja 15 % del básico de **otra** categoría (art. 50), horas extra y nocturnas con divisor del mes, equipos rotativos 8 % o 10 % del SMVM, SAC, y NR por beneficio: comedor por jornada, sala maternal por hijo, bono vacacional (pago único), Día de la Sanidad (septiembre). Valores NR cambian por trimestre.
- Aportes propios: aporte solidario 1 % (no afiliados) y cuota sindical variable (afiliados). Contribuciones: **FATSA art. 70 = 12 horas del básico de operario no calificado** (6,25 % del básico de esa categoría) y contribución extraordinaria fija (15.013 a 18.961 en 2026, 0 desde 02/2027).
- Datos volcados: `convenio-42-89-sanidad-laboratorios.xlsx` (con las partes que el motor no expresa dejadas inactivas o derivadas, anotado en observaciones).

### 2.3 Sanidad CCT 108/75 — Parcial (datos incompletos)
- FATSA. 6 categorías (1.ª a 5.ª + profesionales). Básico dic 2026 entre 1.179.343 y 1.621.684 más suma NR 70.000. Aportes: jubilación 11 %, Ley 19.032 3 %, obra social 3 % «sobre jornada completa», sindicato 1 %. Sin presentismo.
- Adicionales (observados con un cálculo): antigüedad 2 % por año, habitación, comida, PC, electricista (20 %), título universitario (15 %), zona, seguro de fidelidad, sala maternal (NR), Día de la Sanidad. Porcentajes y bases de varios **no están claros**.
- Calculadora «en etapa de prueba». Datos: `sanidad-108-75-dic-2026.json`.

### 2.4 UOCRA CCT 76/75 — Nuevo
- **Valor hora** por categoría (oficial especializado, oficial, medio oficial, ayudante) y zona A, B, C, C-Austral; sereno mensual. Liquidación **por quincena** (176 hs mensuales), suma NR repartida mitad y mitad por quincena.
- Adicionales por porcentaje marcados por tarea: asistencia perfecta 20 %, colocación 20 %, excavación 10 %, colada 15 %.
- Aportes: sindicato afiliado 2,5 % o solidario 2 % (era 2,5 %, 1,5 %, 2 % según fecha), seguro de vida UOCRA 2 % del básico del sereno una vez por mes.
- Contribuciones propias: **fondo de cese laboral 12 % (primer año) u 8 %** sobre remunerativo, con **IERIC 1 %, FODEGO 1 % y FICS 2 % calculados sobre el fondo de cese**; Ley 26.494 5 %; contribución empresarial UOCRA: $ 4.500, $ 6.000 y desde 06/2026 2 % (pendiente de homologación). **Sin FAL** (tiene fondo de cese).
- Obra social con base «remunerativo + NR» y regla especial de 176 hs. Datos parciales: `uocra-76-75-nov-2026.json`.

### 2.5 UATRE (Ley 26.727) — Parcial
- 12 categorías, básico mensual, zona 20 %, suma NR (desde 03/2026). Aportes: sindicato UATRE 2 % y seguro de sepelio 1,5 %. Contribuciones propias: régimen diferencial agrario 2 % (art. 80), **RENATRE 1,5 %**. SIPA muestra **14,69 %** (distinto del 15,5 % de Comercio). Datos no volcados.

### 2.6 Resto
- **Centros de Contacto 780/22**: desactualizado (2023 y 2024). Comercio rama especial: reutiliza. Esperar escala vigente de FAECyS.
- **UTEDyC 804/23**, **SAEOEP 88/90**, **ALEARA 664/13**: formularios viejos; no se obtuvo el detalle del recibo. SAEOEP: antigüedad escalonada 2 %, 3 %, 4 % por año según tramo (1 a 10, 11 a 20, 21 o más) y adicionales 7 %, 8 %, 15 %, 15 % (título, capacitación, riesgosas, guardería). Parcial.
- **Servicio doméstico**: régimen especial con valor hora, con o sin retiro, no es un CCT; **requiere un tipo de empleador distinto** (casas particulares); fuera del alcance inicial.

## 3. Orden de carga propuesto

Criterios: cercanía a Comercio, volumen de empleados en Argentina, datos disponibles y completos, pedido del dueño (transporte urbano).

| Orden | Convenio | Por qué | Estado de datos |
|---|---|---|---|
| 0 | **Comercio 130/75: completar** los 14 meses (abr 2026 a may 2027) y las 21 categorías, más SAC | Es el caso de oro; hoy solo está dic 2026. Hay que mostrar el escalonamiento NR → básico 2027 | Leídos en la web; falta volcarlos al formato |
| 1 | **Comercio Turismo 547/08** | Mismo sindicato y estructura; reutiliza el motor tal cual; valida que «otro convenio» funciona con solo datos | **Hecho** (xlsx) |
| 2 | **UTA / transporte urbano (CCT 460/73 y regionales)** | Prioridad previa del dueño y primer caso de prueba del proyecto | **No está en la web.** Fuente: liquidaciones reales anonimizadas del sistema actual (Seahead) más escala oficial de UTA. Falta la lista de conceptos del dueño (no está en el repo ni en la wiki) |
| 3 | **Sanidad 42/89** | Datos completos de 12 meses, volumen medio, estructura de adicionales distinta de Comercio: prueba la generalidad | **Hecho** (xlsx, con huecos anotados) |
| 4 | **Sanidad 108/75** | Mismo sindicato que 42/89; volumen de empleados a confirmar (no es un dato de la web) | Solo dic 2026; faltan fórmulas de adicionales |
| 5 | **Comercio Centros de Contacto 780/22** | Muy cerca de Comercio, pero escala desactualizada | Esperar escala vigente |
| 6 | **UATRE** | Volumen alto, estructura simple y mensual, pero pide régimen de contribución propio | Pendiente |
| 7 | **UOCRA 76/75** | Volumen alto pero **requiere motor nuevo** (hora, zona, quincena, fondo de cese) | Parcial |
| 8 | UTEDyC, SAEOEP, ALEARA | Volumen menor, sin datos de recibo | Pendiente |
| — | Servicio doméstico | Régimen distinto, fuera de alcance | — |

Tras el 1, el 3 y el UTA el catálogo cubre tres estructuras distintas (porcentual con presentismo, escalafón con beneficios NR, transporte), con lo que se ve qué le falta al motor antes de seguir cargando.

## 4. Límites del motor actual (`docs/motor.md`)

Lo que **no puede expresarse hoy** y qué convenio lo necesita:

| Límite | Dónde aparece | Cómo se resolvió en los datos | Qué haría falta |
|---|---|---|---|
| **Escala de otra categoría** (`escala.*` es solo de la categoría del legajo) | Sanidad 42/89: diferencia de caja (15 % del básico de «auxiliar de segunda») y FATSA art. 70 (6,25 % del básico «no calificado») | Se cargó el importe ya calculado por mes como parámetro del concepto (derivado) | Variable `escala_categoria.<codigo>.basico` o escala adicional compartida |
| **Años de antigüedad con dos tramos** (2,5 % hasta 2005 y 2 % desde 2006; SAEOEP 2/3/4 %) | Sanidad 42/89, SAEOEP | Solo 2 % por año (incompleto para ingresos anteriores a 2006) | Entrada `anios_antiguedad_hasta_<fecha>` o antigüedad por tramos |
| **Valor hora x horas y quincenas** | UOCRA (y horas extra) | Sin cargar | `tipo_valor HORA` existe en el formato, falta `horas_trabajadas` y liquidación quincenal |
| **Zona (A, B, C, C-Austral) como segunda dimensión de la escala** | UOCRA, Sanidad, UATRE, Centros de Contacto | Zona inactiva con porcentaje | Marca de zona por legajo y escala por zona |
| **Marcas por legajo** (título, zona, caja, afiliado, rotativo, hijos en sala maternal, obra social OSECAC u otra) | Turismo, Sanidad | Conceptos **inactivos** hasta tener la marca (como los adicionales de Comercio) | Campos por legajo o novedades booleanas |
| **Cantidades por novedad** (kilómetros, jornadas con comedor, hijos, feriados) | Turismo, Sanidad, Comercio (chofer) | Cantidad = 0 | Novedades con esas claves en `VARIABLES_ENTRADA` |
| **Importes con ritmo propio por mes** (NR que baja por escalones, único en algunos meses) | Comercio, Turismo, Sanidad | **Un tramo mensual de aplicación** con su parámetro | Funciona, pero genera muchas filas; una tabla de parámetro con vigencia por mes sería más cómoda |
| **Disparadores de pago único** (bono vacacional, Día de la Sanidad en septiembre, SAC) | Sanidad, todos | Inactivos | Condición por mes de liquidación o novedad |
| **Divisores variables** (jornadas del mes x horas diarias) y **horas nocturnas, rotativos 8 %/10 % del SMVM** | Sanidad 42/89 | Sin cargar | `legal.smvm` con vigencia (se puede) + divisor como entrada |
| **Base de otra obra social** (OSPSA, OSECAC, otra) distinta por convenio y por persona | Todos | Aporte del convenio al concepto de convenio | Selector de obra social por legajo |
| **Cuota de afiliado variable** (porcentaje que cobra cada filial) | Todos | Sin cargar | Parámetro por empresa o legajo |
| **Fondo de cese: porcentaje por antigüedad y conceptos calculados sobre otro concepto** (IERIC, FODEGO, FICS = % del fondo) | UOCRA | Sin cargar | Sí se puede con `c<codigo>` y `si(anios_antiguedad < 1, …)`; falta probar |
| **Regímenes de contribución patronal** (general, MiPyME, RIFL, régimen diferencial construcción o agrario) y **FAL 1 % o 2,5 % según tamaño**, topes imponibles con vigencia mensual | Todos los modernos | Parámetros legales (T2) | Selector de régimen por empresa (parte de T2) |
| **Liquidación quincenal con topes por 176 hs en la segunda quincena** | UOCRA | — | Fuera de alcance |

Lo que **sí** alcanza con datos (sin código): categorías y escalas por vigencia, sumas no remunerativas con sus bases, antigüedad % simple, presentismo 1/12, aportes y contribuciones porcentuales o fijas de sindicato y obra social, jornada proporcional.

## 5. Hallazgos de contraste con Comercio (a confirmar)

- **Detracción del SIPA:** la web usa $ 7.003,68 vigente «desde 2020-01-01» (confirma el parámetro de T2) pero **las calculadoras nuevas ofrecen además «Hasta 25 empleados: detracción art. 23 Ley 27.541 ($ 10.000)»**: dos valores distintos; confirmar con el contador cuál corresponde.
- **Topes imponibles (pendiente 5.1):** la web publica máximo y mínimo por mes; diciembre 2026: **máximo $ 4.967.183,95 y mínimo $ 152.838,61** (a validar con ARCA / ANSES). Hay serie mensual desde diciembre 2022.
- **Alícuota SIPA:** la web ofrece regímenes («Resto de actividades y MiPyME 18 %», «Servicios y comercio, empresas grandes 20,4 %», RIFL 5 %) y desde dic 2026 un desglose distinto para MiPyME y resto, con **FAL 2,5 % (MiPyME) o 1 % (resto)**. El 15,5 % de Comercio se parece a la parte SIPA mostrada; UATRE muestra 14,69 %. **No es una constante: depende del tipo de empleador**, y esto confirma que va como parámetro con selector por empresa.
- **ART:** todas las calculadoras ponen **5 %** por omisión y **FFEP 2.010** (serie mensual publicada), no el 3 % del recibo de referencia. La suma fija de 2.010 coincide con la «diferencia» de 2.010 que T2 había derivado: el FFEP es un fijo por trabajador que cambia cada mes.
- **Seguro de vida obligatorio (SCVO) $ 424,62 desde 03/2026** (cambia a 492,72 desde 03/2027): confirma el valor del recibo.
- **OSECAC fija:** $ 28.000 desde 05/2026 (3.000 desde 05/2024), igual que el valor de Comercio; el aporte fijo OSECAC de 100 por trabajador terminó en 04/2026.
- Los títulos de las páginas mezclan números de CCT (Turismo, Centros de Contacto, UTEDyC): **el número del convenio se confirma con el sindicato o con la homologación**, no con la web.

## 6. Fuentes oficiales para validar cada escala

| Convenio | Dónde validar |
|---|---|
| Comercio 130/75 y ramas (547/08, 780/22) | FAECyS (faecys.org.ar, escalas y acuerdos vigentes) y la Cámara empresaria firmante (CAC); homologación en la **Secretaría de Trabajo** (Boletín Oficial: resoluciones de homologación, serie «Resolución SECRETARIA DE TRABAJO») |
| Sanidad 42/89 y 108/75 | FATSA (fatsa.org.ar, escalas y actas) y cámara de laboratorios o clínicas; homologación en Boletín Oficial |
| UOCRA 76/75 | UOCRA (uocra.org, escala y actas) y la cámara de la construcción; homologaciones en Boletín Oficial; Instituto de Estadística y Registro de la Industria de la Construcción (IERIC) para los aportes |
| UATRE / CNTA | **RENATRE** y la Comisión Nacional de Trabajo Agrario (resoluciones de escala, Boletín Oficial) |
| UTEDyC, SAEOEP, ALEARA | Sitio del sindicato y homologación en Boletín Oficial |
| Servicio doméstico | **Comisión Nacional de Trabajo en Casas Particulares** (resoluciones) |
| **UTA / transporte urbano** | UTA (sindicato), cámaras (FATAP, CAMEBA, AAETA) y la Secretaría de Trabajo; **más las liquidaciones reales anonimizadas del sistema actual** |
| Alícuotas, topes, detracción, FAL | ARCA (ex AFIP) y ANSES (movilidad y topes), Boletín Oficial (leyes y decretos); **Dto. 407/2026 para el FAL** |
| Seguro de vida obligatorio | Superintendencia de Seguros de la Nación |

Procedimiento sugerido: cada importe cargado lleva en `fuente` el acuerdo (fecha y partes) y la cita «leído en ignacioonline.com.ar (a validar)»; cuando una persona de Vetria lo contrasta con la fuente oficial se reemplaza por la cita del acta o resolución y se marca validado.

## 7. Datos entregados

Ver `docs/convenios/datos/README.md`. Se usó el formato `VETRIA-CONVENIO` v1 de T7 (`docs/convenios-excel-formato.md`) para **Turismo** y **Sanidad 42/89**; ambos se leen sin errores con `leerPlanillaConvenio` y las fórmulas pasan `validarFormulas`. **Todavía no pasaron por la vista previa del servicio** porque el servicio de T7 no estaba en el repo al terminar. UOCRA y Sanidad 108/75 quedaron en JSON neutro: falta, para convertirlos, definir las fórmulas de adicionales (108/75), el importe de la suma no remunerativa y la decisión de motor para valor hora, zona y quincena (UOCRA).

Pendiente propuesto: volcar Comercio 130/75 completo (14 meses x 21 categorías) en el mismo formato, ya que los datos se leyeron, y recibir la lista de conceptos de transporte urbano del dueño.
