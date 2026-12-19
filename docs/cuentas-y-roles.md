# VETRIA: cuentas y roles, explicado simple

Esta guía es para cualquiera de Vetria, sin conocimientos técnicos. Cuenta quién puede entrar al sistema, qué ve y qué puede hacer cada uno, y cómo se crea cada cuenta. Todo lo que dice acá está verificado contra el sistema.

Para el detalle técnico (tablas, rutas) está `modelo-dos-ramas.md`.

---

## 1. La idea en dos minutos

Hay **dos grupos de personas** que usan VETRIA:

1. **El equipo de Vetria**: nosotros. Liquidamos y acompañamos a los clientes.
2. **Las empresas cliente**: la gente de cada empresa que usa el sistema.

Y cada empresa cliente tiene una **modalidad**, que cambia mucho lo que hacemos nosotros:

| Modalidad | Quién liquida | Qué hace el equipo de Vetria |
|---|---|---|
| **Tercerizada** | Vetria | **Opera y liquida** por la empresa |
| **Autogestión** | La propia empresa | **Solo mira y acompaña** (enseña, explica, ve datos si hubo un problema) |

Otras dos ideas que se repiten en todo el documento:

- **Rol**: un conjunto de permisos con un nombre (por ejemplo «Liquidador»). A cada persona se le da un rol y listo.
- **Módulo**: una parte del sistema que se contrata o se habilita (Liquidación, Importación, Presentismo, Reportes…). **Los habilita Vetria** al dar de alta la empresa. Si una empresa no tiene un módulo, nadie de esa empresa puede usar lo que depende de él, ni siquiera el administrador.

---

## 2. Las cuentas del equipo de Vetria

### 2.1 Superadmin

Es el dueño de Vetria (hay uno o dos). **Ve todo y puede todo**, sin límites de cartera ni de módulos.

Solo el superadmin puede:

- Armar el equipo: crear las cuentas de los miembros y asignarles empresas y módulos (ver 2.2).
- Dar de baja o suspender una empresa.
- Activar o desactivar módulos de una empresa que ya existe.
- Activar o desactivar la cuenta de cualquier persona (afecta a todas sus empresas).
- Sumar a una empresa una cuenta que ya existe en otra.

Es el único que arma el equipo y el único que decide quién del equipo puede editar el catálogo general (ver 2.2).

No hace falta sumarlo al equipo: el sistema no lo permite porque ya ve todo.

### 2.2 Miembro del equipo

Es la persona de Vetria que liquida o acompaña clientes. **No ve todas las empresas**: solo las que el superadmin le asigna. Eso se llama su **cartera**.

El superadmin le define cuatro cosas desde la pantalla **Equipo**:

1. **Su cartera**: qué grupos y qué empresas atiende.
   - Si marca un **grupo**, el miembro atiende todas las empresas de ese grupo, **también las que se creen después**.
   - Si marca **una empresa suelta**, atiende solo esa.
2. **Sus módulos**: qué partes del sistema ve. En cada empresa ve solo lo que cruza entre lo que tiene él y lo que tiene habilitado esa empresa.
3. **Qué puede dar de alta**: si puede crear y editar empresas (dentro de los grupos que atiende) y/o crear y editar grupos (el grupo que cree queda en su cartera). Suspender, dar de baja y activar módulos nunca: eso es del superadmin.
4. **Catálogo general** (permisos `catalogo.ver` y `catalogo.editar`): tres niveles. **Sin acceso propio** (solo ve convenios, conceptos y parámetros dentro de las empresas que atiende), **Puede verlo** (los ve aunque no tenga ninguna empresa en su cartera) o **Puede verlo, cargarlo y mantenerlo** (convenios, categorías, escalas, conceptos de sistema y de convenio y parámetros legales, que comparten todas las empresas; sirve para armar una sola vez un convenio como Comercio y sus fórmulas generales). Solo existe para miembros del equipo: un administrador de empresa cliente nunca puede escribir lo global, aunque tenga permisos de convenios o conceptos. Estos permisos **no dan acceso a los datos de ninguna empresa**: legajos, novedades y liquidaciones siguen dependiendo de su cartera, sus módulos y la modalidad de la empresa (autogestión = solo lectura). Cada cambio al catálogo queda en la auditoría con quien lo hizo. Las personalizaciones de cada empresa (sobrescrituras) siguen siendo privadas de esa empresa.

5. **Seguimiento de la cartera** (`vistaSeguimiento`): si ve cómo viene cada empresa en el tablero de inicio y el panel de cartera (legajos, período abierto, novedades sin aprobar, liquidaciones, etapa de avance, empresas atrasadas; solo contadores). Tres niveles: **No lo ve** (valor por defecto de un miembro nuevo), **Solo las empresas de su cartera**, o **Todas las empresas** (exige el alcance «todas las empresas»). Se aplica en el servidor. Detalle en `equipo-vetria-y-cartera.md`.

**Entra sin empresa.** El equipo de Vetria no arranca dentro de una empresa: al entrar ve su espacio de plataforma y elige en cuál trabajar (selector de arriba o lista en Inicio). La última empresa usada se ofrece como «Seguir en…», pero nunca se activa sola.

**Alcance de empresas.** Cada miembro tiene un selector en su ficha de Equipo, que solo cambia el superadmin. El alcance define **qué empresas ve**; lo que puede **hacer** en ellas lo definen su rol y sus módulos (y la modalidad de la empresa):

- **Solo su cartera** (por defecto): ve y opera únicamente lo que se le asignó.
- **Todas las empresas**: además entra a cualquier empresa y grupo, también a los que no están en su cartera, con los módulos que tenga asignados. En las **tercerizadas** opera igual que en su cartera (según su rol y módulos); en las de **autogestión** solo mira. Cada entrada a una empresa que no es suya queda registrada en la auditoría de esa empresa («acceso del equipo de Vetria»), así que el cliente ve quién entró. Lo reservado al superadmin sigue siéndolo: armar el equipo, dar de baja empresas, activar módulos, y editar los datos de una empresa o grupo que no está en su cartera.
- Un «solo lectura» explícito por miembro (elegido por el superadmin) todavía no existe: necesita un valor nuevo en la base (ver «Pendiente» más abajo).

**Por qué un miembro «no ve ni carga legajos».** Los legajos, las novedades y las liquidaciones son datos de una empresa, y el equipo entra a una empresa solo por su cartera. Si el miembro no tiene ninguna empresa en su cartera (el perfil «Administrador de Vetria» le da catálogo y módulos pero no cartera), el menú de esas pantallas queda vacío y dice «Tu usuario no tiene ninguna empresa asignada». Los permisos del rol «Equipo de Vetria» sí incluyen legajos (ver, crear, editar). Para cargar legajos tiene que tener la empresa en su cartera y esa empresa ser tercerizada; para verlos y operar en cualquier empresa tercerizada alcanza con el alcance «todas las empresas» y el módulo Legajos.

**Perfil «Administrador de Vetria».** Es un atajo de la pantalla Equipo (no un rol aparte): marca el catálogo en «ver, cargar y mantener», todos los módulos del grupo Sueldos (Legajos, Presentismo/Novedades, Importación, Liquidación, Reportes) y el alcance «todas las empresas, en solo lectura». Así ve prácticamente lo mismo que el superadmin (legajos, novedades, liquidaciones, reportes, usuarios y roles de las empresas, parámetros, conceptos, convenios y catálogos generales). Queda una línea por debajo del superadmin: **solo el superadmin** puede asignarlo, crear otros superadmin o tocar el equipo. Si además se la suma a su cartera puede editar los datos de esa empresa si tiene permiso de altas.

**Ejemplo.** Lucía es del equipo. Su cartera es el grupo «Estudio Norte» (todas sus empresas) y la empresa suelta «Comercio Sur». Sus módulos son Liquidación y Reportes. En «Comercio Sur», aunque la empresa tenga Importación, Lucía no la ve porque no se la dieron. Si el superadmin crea una empresa nueva dentro de «Estudio Norte», Lucía la ve sola, sin que nadie se lo asigne.

#### Qué puede hacer según la modalidad de la empresa

| | Empresa **tercerizada** | Empresa en **autogestión** |
|---|---|---|
| Qué hace | **Opera y liquida**: carga legajos y novedades, importa, abre y cierra períodos, calcula y cierra liquidaciones, genera recibos y reportes | **Solo mira**: ve legajos, novedades, períodos, liquidaciones, reportes y las cuentas de la empresa |
| Crear cuentas de la empresa | Sí, pero solo con roles que no den más de lo que él mismo tiene (Liquidador, Operador de novedades, Consulta, Contador). El administrador de la empresa lo crea el superadmin | No |
| Reabrir períodos y liquidaciones, anular liquidaciones | Sí | No |
| Ver recibos (PDF) | Sí | **No** |
| Ver la auditoría de la empresa | Sí | **No** |
| Ver CBU, documentos del legajo o exportar | Datos bancarios y documentos sí, exportar sí | **No** (nada de CBU, documentos ni exportaciones) |
| Ver cuánto cobra cada persona | Sí | Sí |

Lo que el miembro nunca puede (en ninguna modalidad): crear o editar roles, quitar usuarios de una empresa, ni tocar convenios, conceptos, fórmulas o parámetros legales (esos son del administrador de la empresa).

#### Sus ingresos quedan registrados

Cada vez que alguien del equipo (o el superadmin) entra a una empresa que no es suya, el sistema lo anota en la **auditoría de esa empresa** como «Acceso del equipo de Vetria»: quién, cuándo, desde qué conexión, la modalidad y si entró como superadmin o por su cartera. Se registra **una vez por hora** por persona y empresa, para no llenar el registro. Quien tenga permiso de ver la auditoría en la empresa lo puede consultar con el botón «Accesos del equipo de Vetria».

Además, en la pantalla **Usuarios** de la empresa se ve quién del equipo de Vetria tiene a esa empresa en su cartera.

---

## 3. Las cuentas de una empresa cliente

Las crea la propia empresa (su administrador), siempre dentro de lo que Vetria habilitó. Cada empresa tiene **su propia copia** de los roles: puede cambiarlos o crear otros sin afectar a las demás empresas.

### 3.1 Los roles que trae cada empresa

| Rol | Para quién es | Qué puede hacer | Qué no puede |
|---|---|---|---|
| **Administrador de empresa** | Quien manda en el sistema dentro de la empresa | Todo lo de la empresa: crear cuentas y roles, armar los conceptos y fórmulas propios de su empresa y personalizar los generales, cargar novedades, liquidar, ver auditoría | Dar de alta o baja empresas y grupos, y habilitar módulos (eso es de Vetria). Tampoco puede escribir el catálogo general (convenios, conceptos de sistema y de convenio, parámetros legales): lo comparten todas las empresas y lo mantiene el equipo de Vetria |
| **Liquidador** | Quien hace la liquidación | Cargar y editar legajos (incluidos CBU y remuneración), cargar, aprobar y eliminar novedades, importar desde Excel, abrir y cerrar períodos, calcular y cerrar liquidaciones, generar recibos y reportes, exportar | Armar fórmulas o convenios (solo los ve), manejar cuentas y roles, reabrir períodos y liquidaciones, anular liquidaciones, ver la auditoría |
| **Contador** | El contador o el estudio contable externo | **Solo mirar** liquidaciones, recibos y reportes (y descargarlos), ver cuánto cobra cada persona, ver legajos, novedades y períodos | Cargar o cambiar cualquier dato. Tampoco ve CBU ni documentos |
| **Operador de novedades** | Quien carga lo del mes | Cargar, editar y borrar novedades (faltas, horas extra, licencias), importarlas desde Excel; ve legajos y períodos | Aprobar novedades, liquidar, ver sueldos |
| **Consulta** | Quien solo necesita mirar | Ver legajos, novedades, períodos, liquidaciones, recibos y reportes | Cambiar nada |
| **Colaborador** | Cada persona que trabaja en la empresa | Ver su propio recibo y su propia información | **Todavía no tiene pantallas**: está reservado para el futuro portal del colaborador. Se puede asignar, pero hoy no cambia lo que la persona ve |

Dos aclaraciones útiles:

- **Quién arma las fórmulas.** Crear o editar conceptos y fórmulas es del **Administrador de empresa**. Si una empresa quiere que otra persona (por ejemplo su liquidador) también lo haga, el administrador crea un rol propio con ese permiso. No hay que programar nada: se tildan los permisos en la pantalla **Roles y permisos**.
- **Los módulos mandan.** Los permisos de liquidaciones y recibos necesitan el módulo Liquidación; los de importaciones, el módulo Importación; los de reportes, Reportes; los de novedades, Presentismo o Importación; los de períodos, alguno de Presentismo, Importación o Liquidación. Si la empresa no tiene el módulo, ese permiso aparece apagado y no se puede dar.

### 3.2 Quién puede crear qué cuentas

- Crear cuentas y asignar roles lo hace quien tenga los permisos de **usuarios** y de **ver roles**. Por defecto, el **Administrador de empresa** (y el superadmin; el equipo de Vetria solo en empresas tercerizadas).
- **Nadie puede dar más de lo que tiene.** Si el rol que querés asignar incluye un permiso que vos no tenés, el sistema no te deja. Por eso un Liquidador no podría crear administradores aunque tuviera permiso de crear cuentas.
- **Nadie puede quitarse a sí mismo de la empresa**, y quien no es superadmin tampoco puede cambiarse el rol a sí mismo.
- Las **excepciones** (permitir o negar un permiso puntual a una persona, por encima de su rol) las maneja quien puede editar usuarios. «Negar» siempre gana sobre el rol, y «permitir» solo se puede dar si uno mismo lo tiene.
- Al **quitar** a alguien de la empresa, solo se le saca el acceso a esa empresa: su cuenta y sus otras empresas siguen igual.
- **Activar o desactivar la cuenta** completa de una persona (todas sus empresas) es solo del superadmin.
- Cuando se cambia un rol, el administrador elige si el cambio llega también a quienes ya lo tienen, o solo a quien lo reciba de ahora en más.

---

## 4. Qué cuentas tiene cada tipo de empresa

### 4.1 Empresa tercerizada (Vetria liquida)

Casi no necesita cuentas operativas, porque liquidamos nosotros. Lo normal es:

- **Una cuenta de administrador de empresa** (la crea el superadmin), para que alguien del cliente pueda ver y, si hace falta, gestionar sus accesos.
- A lo sumo, **quien carga novedades** (rol Operador de novedades) si el cliente prefiere mandarlas él mismo, y/o **quien consulta** (rol Consulta) para mirar liquidaciones y recibos.

El sistema no impide crear más cuentas (la modalidad solo limita al equipo de Vetria, no a la empresa), pero si el cliente necesitara liquidador propio, lo natural es pasarlo a autogestión.

### 4.2 Empresa en autogestión (la empresa usa el sistema)

La empresa **arma su propio equipo**. Un ejemplo típico:

| Persona | Rol |
|---|---|
| Gerente de administración | Administrador de empresa (arma convenios, conceptos y fórmulas, crea las demás cuentas) |
| Analista de sueldos | Liquidador |
| Contador externo | Contador |
| Asistente de RRHH que carga licencias y horas extra | Operador de novedades |
| Dueño o gerente que solo quiere mirar | Consulta |

Vetria acompaña con cuentas del equipo, que **solo miran** (ver 2.2).

---

## 5. Tabla: quién puede hacer qué

✔ = puede · — = no puede. Los cuatro de la derecha son las cuentas de una empresa.

| Acción | Superadmin | Equipo (tercerizada) | Equipo (autogestión) | Administrador | Liquidador | Contador | Operador de novedades | Consulta |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Ver todas las empresas | ✔ | solo su cartera | solo su cartera | su empresa | su empresa | su empresa | su empresa | su empresa |
| Armar el equipo de Vetria | ✔ | — | — | — | — | — | — | — |
| Dar de alta empresas | ✔ | si se lo permitieron | si se lo permitieron | — | — | — | — | — |
| Habilitar módulos de una empresa | ✔ | — | — | — | — | — | — | — |
| Crear cuentas de la empresa | ✔ | ✔ (roles que no den de más) | — | ✔ | — | — | — | — |
| Crear y editar roles | ✔ | — | — | ✔ | — | — | — | — |
| Ver la auditoría | ✔ | ✔ | — | ✔ | — | — | — | — |
| Armar convenios, conceptos y fórmulas propios de la empresa | ✔ | — | — | ✔ | — | — | — | — |
| Editar el catálogo general (convenios, conceptos de sistema y de convenio, parámetros legales) | ✔ | solo con «Catálogo general: cargarlo y mantenerlo» | solo con «Catálogo general: cargarlo y mantenerlo» | — | — | — | — | — |
| Cargar y editar legajos | ✔ | ✔ | — | ✔ | ✔ | — | — | — |
| Ver CBU y datos bancarios | ✔ | ✔ | — | ✔ | ✔ | — | — | — |
| Cargar novedades | ✔ | ✔ | — | ✔ | ✔ | — | ✔ | — |
| Aprobar novedades | ✔ | ✔ | — | ✔ | ✔ | — | — | — |
| Importar desde Excel | ✔ | ✔ | — | ✔ | ✔ | — | ✔ | — |
| Abrir y cerrar períodos | ✔ | ✔ | — | ✔ | ✔ | — | — | — |
| Calcular y cerrar liquidaciones | ✔ | ✔ | — | ✔ | ✔ | — | — | — |
| Reabrir períodos y liquidaciones, anular | ✔ | ✔ | — | ✔ | — | — | — | — |
| Ver liquidaciones | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | ✔ |
| Ver recibos (PDF) | ✔ | ✔ | — | ✔ | ✔ | ✔ | — | ✔ |
| Ver reportes | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | ✔ |
| Descargar (exportar) liquidaciones, recibos y reportes | ✔ | ✔ | — | ✔ | ✔ | ✔ | — | — |
| Ver el sueldo de cada persona en su legajo | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | — |

Las columnas del equipo valen siempre dentro de sus módulos y su cartera. El Colaborador no figura porque todavía no tiene pantallas.

Los permisos del Administrador y del Equipo en tercerizada dependen además de los módulos que tenga la empresa.

---

## 5 bis. Qué ve y qué hace cada tipo de usuario

Regla de oro: **solo el superadmin crea al equipo y le da permisos** (módulos, cartera, alcance, rol). Lo que alguien no puede ver o hacer **no aparece** (ni menú, ni pantalla, ni botón): no se muestra «bloqueado». Una dirección escrita a mano sin permiso muestra «no tenés permiso» sin datos, y el servidor la rechaza igual.

| Tipo de usuario | Qué empresas ve | Qué ve del sistema | Qué hace | Qué nunca hace |
|---|---|---|---|---|
| **Superadmin** | Todas | Todo, incluida la pantalla Equipo | Todo; arma el equipo y sus permisos, da de baja empresas, activa módulos | — |
| **Miembro del equipo, alcance «solo su cartera»** | Las de su cartera | Solo las pantallas de **sus módulos** (cruzados con los de cada empresa) y, si se lo dieron, el catálogo general | En tercerizadas opera y liquida según su rol; en autogestión solo mira | Crear o editar miembros del equipo, dar permisos a otros del equipo, darse permisos a sí mismo, activar módulos, dar de baja empresas, editar roles |
| **Miembro del equipo, alcance «todas las empresas»** | Todas | Igual que arriba, en cualquier empresa | Igual que arriba, en cualquier empresa tercerizada | Lo mismo, y además editar datos de empresas o grupos fuera de su cartera |
| **Administrador de empresa** | La suya | Todo lo de su empresa dentro de los módulos que Vetria habilitó | Cuentas, roles, conceptos y fórmulas propios, liquidar | Tocar al equipo de Vetria o a un superadmin, el catálogo general, módulos |
| **Liquidador / Contador / Operador de novedades / Consulta** | La suya | Según el rol (ver 3.1) | Según el rol | Lo que su rol no incluye |

**Cómo se arma lo que ve un miembro** (todo se aplica en el servidor y el frontend solo lo refleja):

1. Módulos de la empresa **∩** módulos del miembro → qué pantallas existen para él.
2. Permisos de su rol → recortados por la **modalidad** (autogestión = solo lectura), por **sus módulos** (sin Liquidación no hay `liquidaciones.*` ni `recibos.*`; sin Legajos no hay `legajos.*` ni `catalogos.*`; igual con Importación, Reportes, Novedades) y, si tiene la empresa solo por el alcance «todas», sin tocar lo reservado al superadmin.
3. El menú, las rutas y los botones salen de ese resultado (`/auth/me`).

La pantalla **Equipo** muestra, mientras se edita y en la ficha, un cuadro «Este miembro ve y puede hacer: … / No ve ni puede: …» con ese resultado en palabras simples.

**Pendiente (necesita una migración de base):** permisos extra o denegados por miembro (hoy el permiso lo da el rol del equipo: «común», «ve el catálogo» o «con catálogo») y un modo «todas las empresas, solo lectura» explícito por miembro (valor nuevo del enum `AlcanceEquipo`).

---

## 6. Cómo se crea una cuenta, paso a paso

### 6.1 Cuenta del equipo de Vetria (solo el superadmin)

1. Entrá con la cuenta de superadmin y abrí **Equipo** en el menú.
2. Tocá **Nuevo miembro**.
3. Completá nombre, usuario, email (el DNI y el teléfono son opcionales) y una **contraseña inicial** de 10 caracteres o más.
4. Marcá **qué módulos puede ver**.
5. Marcá **qué empresas atiende**: un grupo entero, o empresas sueltas.
6. Si corresponde, prendé **qué puede dar de alta** (empresas y/o grupos).
7. Tocá **Crear miembro**. Pasale la contraseña inicial por un canal seguro.

Para cambiar algo después, **Editar** en la fila del miembro: lo que marques reemplaza lo anterior. **Sacar del equipo** le quita la cartera y los módulos, pero no borra su cuenta.

Si el email ya tiene cuenta en el sistema, no se crea una nueva: esa persona se suma al equipo y conserva su contraseña.

### 6.2 Cuenta de una empresa cliente

La persona que crea la cuenta tiene que estar **dentro de esa empresa** (empresa activa en la barra superior).

1. Abrí **Usuarios** en el menú.
2. Tocá **Nuevo usuario**.
3. Completá nombre, usuario, email (DNI y teléfono opcionales) y una contraseña inicial de 10 caracteres o más.
4. **Elegí el rol** de la lista. Cada uno muestra en palabras simples qué puede hacer. Los que incluyen permisos que vos no tenés aparecen apagados, y si un rol lleva cosas de un módulo que la empresa no tiene, te lo avisa.
5. Tocá **Crear usuario**. Pasale la contraseña por un canal seguro.

Después podés cambiarle el rol con el lápiz, ajustar permisos puntuales con la llave (excepciones) o quitarlo de la empresa.

Si necesitás un rol que no existe (por ejemplo, un Liquidador que además arme fórmulas), primero creálo en **Roles y permisos** con **Nuevo rol**, tildando lo que corresponda, y después asignalo.

---

## 7. Qué se puede probar y con qué cuenta

| Quiero ver… | Entrá con |
|---|---|
| El armado del equipo y las carteras | `superadmin.local` (pantalla Equipo) |
| Lo que ve un miembro del equipo en tercerizada y en autogestión | `equipo.vetria` |
| Una administración de empresa: usuarios, roles, módulos apagados | `admin.estudio` y `admin.comercio` |
| Un liquidador | `liquidador.norte` |

## Mi cuenta y login con DNI

**Login.** El campo de ingreso acepta email o DNI. Sin `@` se trata como DNI: se quitan puntos y espacios y se busca `usuarios.dni`; con el email resuelto se autentica contra Supabase Auth. Usuario inexistente y contraseña incorrecta devuelven el mismo mensaje genérico. Quien no tiene DNI cargado entra solo por email.

**DNI en altas.** `POST /usuarios` (empresa) y `POST /equipo` exigen DNI (7–8 dígitos, con o sin puntos; se guarda solo con dígitos, `dniSchema` en `validators/comunes.ts`). `Usuario.dni` es único.

**Perfil propio** (cualquier rol, solo sobre el usuario logueado):
- `PATCH /auth/me` — `nombreCompleto`, `email`, `dni`, `telefono`, `fotoUrl` (URL http/https, opcional; la pantalla todavía no la expone). Nunca toca `esSuperadmin`, `activo`, roles ni permisos. Email y DNI únicos (error 409 genérico). El email se sincroniza con Supabase Auth (si falla la base, se revierte). Auditoría: módulo Usuarios, MODIFICACION, con el diff de campos.
- `POST /auth/me/password` — `{ actual, nueva }` (mínimo 10). Verifica la actual contra Auth, con rate limit. La auditoría registra el cambio sin guardar contraseñas.

Frontend: menú del avatar en la cabecera → «Mi cuenta» y «Cambiar contraseña» (`features/auth/MiCuentaModal.tsx`).

**Email opcional (acceso solo por DNI).** En `POST /equipo` y `POST /usuarios` el email es opcional; el DNI sigue siendo obligatorio. Sin email, Supabase Auth recibe uno interno `<dni>@vetria-interno.invalid` (`utils/emailInterno.ts`; el dominio `.invalid` nunca existe, es único por DNI). La UI lo muestra como «sin email» (`emailVisible` en `lib/format.ts`). El usuario puede cargar un email real desde «Mi cuenta»: se sincroniza con Auth y desde entonces ingresa también con él. Si cambia el DNI de una cuenta solo-DNI, el email interno se actualiza con él. **La recuperación de contraseña por email no aplica a estas cuentas** (el correo no existe): un administrador debe restablecerles la contraseña o ellas cargar un email real.
