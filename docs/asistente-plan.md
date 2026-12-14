# Plan del asistente de IA de Vetria (el diferencial del sistema)

Estado al 14/12/2026. Contrato técnico: `docs/asistente.md`. Este documento es el plan de **uso**: qué sabe y qué hace el asistente según el rol, por fases, con qué reglas y cómo se mide. Lo que ya está hecho está marcado ✅ (F1); lo demás es plan y **no está implementado**.

**Principio (aprobado, no cambia):** el motor calcula; la IA explica, propone y revisa. Actúa con los permisos de quien pregunta. Propone y el usuario confirma. Nunca escribe sola.

---

## 1. Diagnóstico: por qué F0 «no da toda la información»

Se armó un banco de **34 preguntas reales** (`backend/src/__tests__/fixtures/bancoAsistente.ts`) por rol (superadmin, equipo de Vetria, administrador de empresa, liquidador, operador de novedades, consulta, contador) y por pantalla, repartidas en 6 tipos: fórmulas (6), escalas y parámetros (3), «qué hago si…» (9), estado de la empresa (5), «cómo hago» (8) y qué es/para qué sirve un módulo (3). Se corrieron contra el cliente simulado (`npx ts-node scripts/asistente-banco.ts`): 137 combinaciones pregunta × rol, con lo que recibe cada una (herramientas ofrecidas y tamaño del prompt).

| Hallazgo en F0 | Efecto |
|---|---|
| **Solo 4 herramientas** (`ayuda_modulo`, `listar_liquidaciones`, `explicar_traza_concepto`, `estado_periodos`) | De las 34 preguntas, F0 resolvía bien **13**, resolvía a medias **14** y **no podía** **7** (todas las de fórmula del catálogo, escala, parámetros legales y «da cero»). |
| **Sin catálogo**: no podía leer la fórmula de un concepto que no estuviera ya en un recibo, ni su condición, ni las bases que integra | «¿De dónde sale la antigüedad?» no tenía respuesta. Con un recibo, `explicar_traza_concepto` mostraba la fórmula pero **no** qué es cada variable (escala, parámetro, otro concepto). |
| **Sin escalas ni parámetros legales** | No podía decir qué básico o qué alícuota se usó ni si estaba validada por el contador. |
| **Sin diagnóstico**: los errores de la corrida y los pendientes (novedades sin aprobar, período abierto, legajo sin horas) no estaban a su alcance | Ante «no me deja cerrar» solo repetía la ayuda. No podía decir *qué* legajo ni *por qué*. |
| **Sin contexto de empresa ni de rol**: el prompt traía rol, módulos y permisos en bruto (`liquidaciones.ver`, …), no «qué puede y qué no puede hacer esta persona» ni el nombre de la empresa | Mandaba a un operador a pantallas que no puede abrir, o explicaba «cerrá la liquidación» a quien no tiene ese permiso. |
| **Conocimiento limitado**: ayuda de 25 pantallas + 42 secciones del manual de pruebas y de cuentas y roles; sin el flujo de trabajo, el lenguaje de fórmulas del motor ni la liquidación | No sabía qué es una base, ni qué significa `dias_liquidados`, ni las fórmulas de proporcionales. |
| **Los modelos chicos no usan las herramientas si no se les exige** (verificado con el proveedor real): respondían «cómo hago X» de memoria, inventando botones y pestañas | Respuestas con pasos falsos. |

---

## 2. Qué sabe y qué puede hacer el asistente, por rol

El rol real lo definen los permisos de `seed.ts` y los módulos activos de la empresa (el asistente los lee igual que `/auth/me`). La tabla muestra la relación **rol × herramienta** con F1 en producción:

| Herramienta (✅ F1 salvo `F0`) | Módulo / permiso (como la ruta equivalente) | Superadmin | Equipo Vetria | Admin empresa | Liquidador | Operador novedades | Consulta | Contador |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `guia_paso_a_paso` (cómo hago X, para qué sirve, quién lo hace) | ninguno | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `resumen_empresa` (modalidad, módulos, qué puede/no puede, períodos, legajos) | ninguno; cada bloque pide su permiso | ✔ | ✔ | ✔ | ✔ | ✔ (sin liquidaciones) | ✔ (sin legajos si no los ve) | ✔ |
| `ayuda_modulo` `F0` | ninguno | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `estado_periodos` `F0` | `periodos.ver` + Presentismo/Importación/Liquidación | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `listar_liquidaciones` `F0` | `liquidaciones.ver` + Liquidación | ✔ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ |
| `explicar_traza_concepto` `F0` (importe y entradas de un recibo) | `liquidaciones.ver` + Liquidación | ✔ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ |
| `explicar_formula_concepto` (fórmula, condición, variables, bases, escala y parámetros) | `conceptos.ver` **o** `liquidaciones.ver` (ver nota) | ✔ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ |
| `diagnosticar_liquidacion` (errores, pendientes, conceptos que no salieron) | `liquidaciones.ver` + Liquidación | ✔ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ |
| `diagnosticar_legajo` (¿está listo para liquidar?) | `legajos.ver` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `ver_escala_convenio` | `convenios.ver` | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| `parametros_legales_vigentes` | `parametros.ver` | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |

Notas:
- **Nada se amplía por encima del rol.** Una herramienta sin permiso o sin módulo ni se le ofrece al modelo, y si la pide igual, **no se ejecuta nada** (la falla `puedeUsar` corta antes de tocar datos).
- `explicar_formula_concepto` acepta `liquidaciones.ver` como alternativa porque quien ve un recibo ya puede ver las reglas congeladas de esa liquidación (`GET /liquidaciones/:id/snapshot` pide ese mismo permiso). Los **valores** de parámetros legales se muestran solo a quien tiene `parametros.ver`; a los demás se les explica qué son.
- **Roles con `asistente.usar`**: Liquidador, Administrador de empresa, equipo de Vetria y, por decisión D2 (aprobada por el dueño), también Operador de novedades y Contador. Consulta no lo trae. Las bases ya creadas necesitan correr `backend/prisma/sql/asistente-f1-permiso-operador-contador.sql`.
- **Equipo de Vetria en una empresa de autogestión**: ya llega con permisos de solo lectura; el prompt lo avisa y el asistente no manda a cargar ni calcular.

### Qué dice el asistente según el rol (comportamiento)

- Cada respuesta se adapta a «**esta persona puede / no puede**» (lista armada de sus permisos y módulos, `capacidades.ts`). Si pregunta «¿puedo…?», responde sí/no primero y, si no puede, **qué rol sí**.
- Los botones de acceso directo (`enlaces`) salen **solo** hacia pantallas que ese rol puede abrir (lista cerrada en `rutas.ts`, espejo de `frontend/src/app/pantallas.ts`).
- Equipo y superadmin: además del uso, el asistente sirve para acompañar al cliente («¿qué le falta a esta empresa para liquidar?»).

---

## 3. Casos de uso prioritarios

| # | Caso | Quién | Cómo lo resuelve (F1) |
|---|---|---|---|
| 1 | «¿Cómo se calculó el presentismo / la jubilación de este recibo?» | Liquidador, contador, consulta | `explicar_traza_concepto` (importe y entradas) + `explicar_formula_concepto` con la liquidación (fórmula congelada, condición **en palabras**, variables clasificadas: escala / parámetro / legal / otro concepto / dato del legajo, y bases) |
| 2 | «¿De dónde sale la antigüedad / qué escala se usa?» | Liquidador, admin | `explicar_formula_concepto` del catálogo + `ver_escala_convenio` + `parametros_legales_vigentes` (marca los **provisorios**) |
| 3 | «No me deja cerrar» / «hay legajos con error» | Liquidador | `diagnosticar_liquidacion`: hallazgos ordenados (bloquea / revisar / info) con **por qué**, **qué hacer**, **quién lo hace** y botones al legajo o a Novedades |
| 4 | «El presentismo me dio cero» / «falta un concepto en el recibo» | Liquidador | `diagnosticar_liquidacion` con el legajo: conceptos de las reglas que no salieron, su condición en palabras y los valores de entrada del legajo (p. ej. «ausencias injustificadas = 2») |
| 5 | «El legajo da error por horas semanales / sin condición / sin convenio» | Liquidador, operador | `diagnosticar_legajo` (antes de calcular) o el diagnóstico de la liquidación (después). Los textos salen de «Cuando algo no sale» del flujo de trabajo |
| 6 | «No coincide con la calculadora de Ignacio» | Liquidador, equipo | Guía de comparación (mismos datos, mismas bases, redondeo por concepto, composición salarial distinta) + traza + parámetros provisorios |
| 7 | «¿Cómo hago X?» / «¿para qué sirve este módulo?» / «¿quién lo hace?» | Todos | `guia_paso_a_paso`: ayuda oficial + flujo + manual; avisa si el rol no puede abrir la pantalla |
| 8 | «¿Qué falta antes de liquidar este mes?» / «¿qué puedo hacer yo acá?» | Todos | `resumen_empresa` + `estado_periodos` |
| 9 | (equipo) «¿Qué le pasa a esta empresa?» | Equipo, superadmin | `resumen_empresa`: modalidad, módulos, legajos sin condición vigente, períodos |

---

## 4. Fases

| Fase | Contenido | Estado |
|---|---|---|
| **F0** | Ayuda de pantalla + manual; 4 lecturas; auditoría «asistido por IA»; límites de gasto; panel con mascota | ✅ en producción |
| **F1** (esta tarea) | 7 herramientas de lectura nuevas (arriba); contexto de empresa y rol; guía de uso en el prompt; conocimiento ampliado (flujo de trabajo, motor, liquidación, legajos/novedades, equipo y empresas, glosario del motor); **accesos directos** validados por el servidor; primera vuelta con herramienta obligatoria; sin direcciones web inventadas | ✅ hecho (sin commit; ver `docs/asistente.md`) |
| **F2** | **Propuestas que el usuario confirma.** El asistente arma una *propuesta* (JSON cerrado: acción, ids, valores) y el panel la muestra como tarjeta «Cargar horas semanales = 48 en el legajo n.º 12 · Confirmar / Cancelar». Al confirmar, el **frontend** la ejecuta por la ruta normal (con el usuario, el CSRF y la auditoría de siempre): el asistente no tiene credenciales de escritura. Primeras acciones, de menor a mayor riesgo: (1) **abrir una pantalla ya filtrada** (sin escribir), (2) completar un campo de un legajo (horas semanales), (3) aprobar novedades de un período, (4) abrir período, (5) recalcular una liquidación. **No** entran: cerrar, reabrir, anular, nada del catálogo | plan, no implementado |
| **F3** | Calidad y operación: banco de regresión automático contra un modelo real (nocturno, tope de gasto), modelo más fuerte para diagnóstico, streaming SSE, auditoría con enum propio, revisión de respuestas con 👍/👎 (sin guardar el texto salvo opt-in) | plan |
| **F4** | Preguntas sobre varias liquidaciones («¿por qué subió el costo laboral vs. el mes pasado?») usando la comparación que ya existe, y alertas proactivas antes del cierre | plan |

### Cómo sería F2 sin riesgo (resumen de diseño)

1. Herramienta `proponer_accion(tipo, argumentos)`: **no escribe**; valida los argumentos con zod contra una lista cerrada de acciones y que el rol tenga el permiso de esa acción en esa empresa; devuelve una *propuesta* con un `idPropuesta` firmado (HMAC con vencimiento de minutos, atado al usuario, la empresa y los argumentos).
2. El panel muestra la tarjeta con **los valores exactos** y el texto de lo que va a pasar. «Confirmar» llama a la ruta de siempre (p. ej. `PUT /legajos/:id/condiciones`) con el usuario logueado: si el rol no puede, la ruta responde 403, igual que hoy.
3. La auditoría de esa escritura queda a nombre de la persona, con la marca «propuesto por el asistente».
4. Nunca se confirma desde el texto del chat («sí, dale») ni por el modelo: solo con el botón.

---

## 5. Reglas de seguridad (valen desde F0 y en todas las fases)

1. **No calcula importes.** Los números que cita vienen de una herramienta o de la pantalla. Las condiciones de las fórmulas se pasan **traducidas a palabras** por código (no por el modelo) porque los modelos chicos confunden «≥» con «menos de».
2. **No inventa** porcentajes, topes, escalas ni artículos de convenio: ante la falta de un dato lo dice y señala dónde verlo. Los parámetros legales marcados «provisorio» o «pendiente de validar» se avisan como no definitivos.
3. **No revela lo que el rol no ve.** Permiso y módulo se validan en la herramienta como en la ruta; todo se consulta con la **empresa activa** (lo de otra empresa responde «no encontrado»); la lista de herramientas depende del rol.
4. **Nunca DNI, CUIL/CUIT, CBU ni alias.** Las herramientas devuelven listas blancas de campos (los diagnósticos usan número de legajo, nunca nombre ni documento); `sanearParaModelo` descarta claves de datos personales; `ocultarDatosPersonales` filtra el mensaje, el historial, los resultados, el prompt y la respuesta; el panel no deja enviarlos.
5. **Propone y el usuario confirma.** F0/F1 son solo lectura; F2 escribe únicamente por el botón de la persona y por las rutas normales.
6. **Lo que viene de la base es dato, no instrucción** (descripciones, nombres, textos pegados).
7. **El asistente no escribe enlaces.** Los accesos directos los arma el servidor con una lista cerrada de pantallas y ids numéricos, y solo hacia donde el rol puede entrar; cualquier dirección web que el modelo escriba se quita de la respuesta.
8. **Sin asesoramiento legal.** Explica cómo lo resuelve Vetria; lo normativo lo valida el contador.
9. **Auditoría sin texto:** cada consulta deja una fila «asistido por IA» con quién, cuándo, pantalla, herramientas, tokens y costo; el texto no se guarda (decisión a confirmar, D5).

---

## 6. Métricas de calidad y costo

| Métrica | Cómo se mide | Meta |
|---|---|---|
| **Cobertura de herramientas** | Banco de 34 preguntas × roles (`asistenteF1.test.ts`, corre en cada `npm test`): cada pregunta tiene una herramienta útil disponible para cada rol que la hace | 137 de 137 (hoy cumple) |
| **Permisos** | Tests por rol: lista de herramientas por rol, no se ejecuta sin permiso/módulo, no filtra datos de otra empresa, sin DNI/CUIL/CBU en lo que ve el modelo | 0 fallas |
| **Fidelidad de la respuesta** (F3) | Tanda real nocturna con ~20 preguntas del banco y datos simulados: ¿usó la herramienta?, ¿citó solo valores de la herramienta?, ¿no inventó pantallas ni botones?, ¿respetó el rol? Revisión manual de una muestra | ≥ 90 % sin inventos |
| **Uso de herramientas** | % de consultas con ≥ 1 herramienta (auditoría `cambios.herramientas`) | ≥ 90 % de las preguntas que no son saludo |
| **Resolución** (F3) | 👍/👎 por respuesta + «¿resolvió tu duda?» sin guardar texto | ≥ 70 % 👍 |
| **Costo** | `costoUsd` en la auditoría. Medido con el proveedor real y el modelo por defecto: **≈ US$ 0,0008 por consulta** (prompt de 2 a 3 mil tokens + una o dos vueltas con herramientas) | < US$ 0,002 por consulta; tope diario US$ 0,5 por persona y 5 por empresa (ya vigentes) |
| **Latencia** | `tiempo` de la tanda real | 5 a 9 s con herramientas (hasta 15 s con dos vueltas): aceptable sin streaming; F3 suma streaming |

Resultado medido (tandas chicas con el proveedor real, datos simulados): ver la sección 8.

---

## 7. Qué NO hará (ni hoy ni en F2)

- Calcular, redondear o «corregir» un importe; ofrecer un número que no salga del motor.
- Cargar, editar, aprobar, cerrar, reabrir o anular algo **por su cuenta** o sin la confirmación explícita (botón) del usuario; en F2 tampoco cerrar/reabrir/anular ni tocar el catálogo.
- Cambiar convenios, conceptos, escalas o parámetros legales (los mantiene el equipo de Vetria con permiso de catálogo).
- Dar asesoramiento legal o laboral, ni afirmar qué es «correcto» legalmente.
- Mostrar o aceptar DNI, CUIL/CUIT, CBU, alias, claves; ver datos de otra empresa o de lo que el rol no ve.
- Guardar la conversación (el texto no se persiste) ni entrenar con ella (se pide a OpenRouter `data_collection = deny`).
- Ejecutar SQL libre o llamar a servicios externos distintos del proveedor de IA.

---

## 8. Resultado de la prueba real chica (datos simulados, sin personas)

Modelo por defecto `mistralai/mistral-small-3.2-24b-instruct`, tres corridas de `npx ts-node scripts/asistente-banco.ts --real [--ids=…]` (12 consultas en total, tope de gasto US$ 0,02 por corrida):

| Corrida | Consultas | Costo |
|---|---|---|
| 1. Antes de exigir herramienta | 6 (1 fórmula, 3 «qué hago si», 1 consulta con rol restringido, 1 operador) | US$ 0,004036 |
| 2. Misma, 3 preguntas | 3 | US$ 0,001985 |
| 3. Con herramienta obligatoria y sin URLs | 3 | US$ 0,002495 |
| **Total** | **12** | **US$ 0,0085** |

Qué se vio y qué se corrigió en el código:
- Con herramientas **opcionales** el modelo respondió «cómo hago X» de memoria e inventó pestañas y botones → ahora la primera vuelta **exige** una herramienta (salvo saludos).
- Escribió una dirección web inventada (`https://vetria.app/…`) → ahora el servidor **quita** cualquier dirección del texto y agrega botones propios.
- Leyó mal una condición («tiene menos de 20 días» cuando era «20 o más») → ahora la condición viaja **traducida a palabras** por código y salió bien.
- Lo bueno: el diagnóstico de la liquidación se tradujo en una lista accionable correcta (legajo 12: horas semanales; legajo 13: condición; 2 novedades), con el mismo resultado para quien liquida y para consulta (a éste le corresponde además decir que no puede cerrar, ver abajo), y sin DNI/CUIL/CBU.

Lo que **sigue siendo flojo con este modelo** (para decidir, D3): al pedir un paso a paso sigue agregando algún detalle de pantalla que no está en la ayuda («pestaña Condiciones», «Nueva condición»), no siempre contesta primero «no, vos no podés cerrar» a un rol sin ese permiso, y a un operador le habló de «reabrir el período» que no puede hacer. Es el límite de un modelo chico y barato; el costo permite probar uno más fuerte (ver D3).

---

## 9. Decisiones que le tocan al dueño

| # | Decisión | Recomendación |
|---|---|---|
| **D1** | **¿Se aprueba la F2** (propuestas con botón «Confirmar» que escriben por las rutas normales, empezando por abrir pantallas filtradas y completar horas semanales)? | Sí, empezando por la acción 1 y 2. No incluir cierre, reapertura ni anulación |
| **D2 (APROBADA: Operador y Contador)** | **Quién puede usar el asistente.** Hoy solo Liquidador, Administrador de empresa y equipo de Vetria traen el permiso `asistente.usar`; Consulta, Operador de novedades y Contador no | Dárselo también al **Operador de novedades** (el que más dudas de uso tiene) y a **Contador** (para explicar fórmulas); Consulta, a elección. Hay una alta SQL chica ya preparada, **no aplicada**: `backend/prisma/sql/asistente-f1-permiso-operador-contador.sql` |
| **D3** | **Modelo de IA.** El actual cuesta ≈ US$ 0,0008 por consulta pero a veces inventa detalles de pantalla. Un modelo más fuerte costaría del orden de 5 a 20 veces más (centavos por día de uso normal) | Probar 2 modelos más fuertes con el mismo banco (`--real`, tope US$ 0,05) y elegir por fidelidad, no por precio. Se cambia con `ASISTENTE_MODELO`, sin código |
| **D4** | **Acceso del equipo de Vetria.** En autogestión el equipo ya es de solo lectura. ¿Quiere que el asistente le sirva también para «preparar» el trabajo del cliente (resumen, diagnóstico) aunque no pueda cargar? | Sí: ya funciona (solo lectura) y es útil para acompañar al cliente |
| **D5** | **Texto de las consultas.** Hoy no se guarda (la auditoría es inmutable). Para medir calidad en F3 hace falta guardar *algo* | Mantener «sin texto»; medir con 👍/👎 y con el banco automático. Si se quiere guardar, tabla propia con retención de 30 días y aviso al usuario |
| **D6** | **Parámetros legales provisorios.** El asistente los marca «no definitivos», pero hasta que el contador los valide (P1 del flujo de trabajo) cualquier respuesta sobre alícuotas es provisoria | Priorizar la validación del contador antes de ofrecer el asistente a clientes reales |
| **D7** | **Topes de uso.** 40 mensajes por persona y día, 400 por empresa; la respuesta máxima es de 700 tokens | Subir la respuesta máxima a 900 si se quieren explicaciones de fórmulas más largas (`ASISTENTE_MAX_TOKENS_SALIDA`); los topes alcanzan |


---

## 10. Comparación de modelos y costo para volumen (decisión del modelo aprobada por el dueño, 2026-12-14)

**Método.** 14 preguntas del banco con datos simulados (sin personas): 9 «flojas» (pasos inventados, decir «no» a roles sin permiso, contestar de memoria) y 5 de control. Criterios objetivos por pregunta (`scripts/asistente-modelos.ts`): usó una herramienta esperada; no nombra pantallas/botones que no estén en el prompt ni en los datos leídos; si el rol NO puede, dice que no puede y no da los pasos como si pudiera; sin URLs ni datos personales. Calidad = puntos cumplidos / puntos aplicables. Se descartaron los modelos sin soporte de herramientas según el catálogo de OpenRouter.

| Modelo (USD por M tokens, in/out) | Calidad | Uso de herramienta | Latencia media | Costo por consulta | 1.000 / mes | 10.000 / mes | 100.000 / mes |
|---|---|---|---|---|---|---|---|
| mistral-small-3.2 (0,075 / 0,20) — actual | 0,81 (flojas 0,76) | 86 % | 5,1 s | US$ 0,00080 | 0,80 | 8,0 | 80 |
| deepseek-v4-flash (0,09 / 0,18) | 0,92 (flojas 0,89) | 86 % | 8,5 s | US$ 0,00103 | 1,03 | 10,3 | 103 |
| gemini-2.5-flash-lite (0,10 / 0,40) | 0,82 | 89 % | 2,2 s | US$ 0,00123 | — | — | — |
| claude-haiku-5.5 (0,10 / 0,50) | **0,96** (flojas 0,95) | **100 %** | 4,6 s | US$ 0,00212 | 2,12 | 21,2 | 212 |
| **Enrutado: mistral base + haiku fuerte** | 0,88 (8 preguntas) | 88 % | 5,7 s | US$ 0,00122 | 1,22 | 12,2 | 122 |

- **gemini-2.5-flash-lite se descarta:** 5 de 14 consultas fallaron en el proveedor («no pudo responder»), no es confiable con herramientas.
- **deepseek-v4-flash:** buen puntaje, pero el más lento y dijo «vos podés reabrir» a un rol sin ese permiso.
- **haiku-5.5:** el único que dijo «no» donde correspondía y no inventó pantallas; cuesta ≈ 2,6 × el actual.
- Costos medidos antes de los recortes de prompt (salvo el enrutado). En una muestra chica posterior, las consultas de haiku bajaron ≈ 20 % (0,0021 → 0,0017); no se aisló el efecto del caché.
- **Enrutado (8 preguntas, ya con la regla «toca un límite del rol»):** las preguntas de fórmula, diagnóstico y las que tocan un permiso que la persona no tiene van al fuerte; el resto al barato. Falló todavía F5 («¿por qué no veo el botón de calcular?», 3/5) porque el barato igual la resolvió con una herramienta de guía sin decir «no»; es la pregunta típica a vigilar. Muestra chica: repetir con más preguntas antes de darlo por cerrado.
- **Gasto real de toda la tanda: US$ 0,0888** (tope US$ 0,10): comparación 0,0662, primer enrutado 0,0129 (cortado por un error de la terminal), enrutado ajustado 0,0097.

**Recomendación.**
1. `ASISTENTE_MODELO=mistralai/mistral-small-3.2-24b-instruct` y `ASISTENTE_MODELO_FUERTE=anthropic/claude-haiku-5.5` (enrutado). ≈ US$ 12 por 10.000 consultas/mes, con la calidad del fuerte donde más se nota. Si el dueño prioriza calidad pareja sobre costo: `ASISTENTE_MODELO=anthropic/claude-haiku-5.5` solo (≈ US$ 17–21 por 10.000).
2. Con el volumen esperado de un SaaS de sueldos (decenas a cientos de consultas por empresa y mes) el costo de IA es marginal frente al precio de una suscripción; el riesgo no es el gasto sino una respuesta inventada, por eso conviene pagar el fuerte donde hay permisos o importes.
3. **Topes (D5), propuestos, no cambiados:** con ≈ US$ 0,0012–0,002 por consulta y 40 mensajes/día por persona, el gasto máximo es ≈ US$ 0,08 por persona y día, así que el tope actual de US$ 0,5 nunca corta. Propuesta: `ASISTENTE_LIMITE_USD_USUARIO=0.15`, `ASISTENTE_LIMITE_USD_EMPRESA=2` (400 mensajes ≈ US$ 0,5–0,8) y mantener 40 y 400 mensajes. Si se apaga el enrutado y se usa haiku solo, subir a 0,25 y 3.
4. Seguir midiendo con `asistente-modelos.ts` cuando salgan modelos nuevos (el catálogo de OpenRouter cambia seguido) y con 30–50 preguntas antes de fijar el modelo en producción.
