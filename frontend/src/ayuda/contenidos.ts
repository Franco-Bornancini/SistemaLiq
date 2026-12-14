// TEXTOS DE AYUDA de VETRIA. Este es el único archivo que hay que tocar para
// cambiar lo que dice el botón «Ayuda» de cada pantalla (ver docs/frontend.md).
//
// Cómo se lee:
//  - Cada bloque de abajo es una pantalla. La clave (entre comillas, a la
//    izquierda) es la ruta tal cual figura en app/pantallas.ts.
//  - `pestanas` es opcional: ayuda propia para cada pestaña de la pantalla.
//    La clave es el id de la pestaña. Si no hay, se muestra la ayuda general.
//  - Escribí en lenguaje simple, con «vos», sin términos técnicos. Cada texto
//    va entre comillas; si necesitás comillas adentro usá «así».
//  - Todo es opcional salvo `titulo` y `resumen`: lo que no pongas no se muestra.

export interface Ayuda {
  /** Título del panel. */
  titulo: string;
  /** Qué hace la pantalla, en una o dos frases. */
  resumen: string;
  /** Para qué sirve, en el trabajo de todos los días. */
  paraQueSirve?: string;
  /** Paso a paso, en orden. */
  pasos?: string[];
  /** Qué hace cada botón o campo importante. */
  botones?: { nombre: string; detalle: string }[];
  /** Qué permiso o rol hace falta. */
  quienPuede?: string;
  /** Qué cambia entre tercerizada y autogestión. */
  modalidad?: string;
  /** Errores y dudas frecuentes. */
  dudas?: { pregunta: string; respuesta: string }[];
}

export interface AyudaPantalla extends Ayuda {
  /** Ayuda por pestaña. La clave es el id de la pestaña. */
  pestanas?: Record<string, Ayuda>;
}

// Texto que se repite en varias pantallas.
const MODALIDAD_GENERAL =
  "En «Tercerizada» liquida el equipo de VETRIA y puede cargar y modificar todo. En «Autogestión» liquida tu empresa y el equipo de VETRIA solo mira, sin modificar nada.";

export const AYUDAS: Record<string, AyudaPantalla> = {
  // ───────────────────────────── General ─────────────────────────────
  "/": {
    titulo: "Inicio",
    resumen:
      "Es la pantalla de entrada. VETRIA es la plataforma (el sistema); las empresas cliente son las que lo usan. Si sos del equipo de VETRIA, acá ves el panel de la plataforma con las empresas cliente que acompañás. Si sos de una empresa, ves los accesos de tu empresa.",
    paraQueSirve:
      "Para saber de un vistazo cómo está cada empresa (si es tercerizada o de autogestión, si está activa, qué módulos tiene) y entrar rápido a donde querés trabajar.",
    pasos: [
      "Si sos del equipo de VETRIA: mirá la lista de empresas de tu cartera y buscá la que necesitás.",
      "Tocá una empresa para operarla: queda elegida arriba, en «Operando», y el menú muestra sus pantallas bajo «Empresa que operás».",
      "Si sos de una empresa: tocá la tarjeta de lo que querés hacer (legajos, novedades, liquidaciones…).",
    ],
    botones: [
      { nombre: "Buscar y filtros", detalle: "Acotan la lista de empresas por nombre, modalidad o estado." },
      { nombre: "Tarjetas de acceso", detalle: "Te llevan directo a cada sección. Solo aparecen las que tu rol puede usar." },
    ],
    quienPuede: "Todas las personas con sesión iniciada. Lo que ves depende de tu rol: el equipo de VETRIA ve su cartera; el resto, su empresa.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [
      { pregunta: "No veo una empresa en mi lista", respuesta: "El equipo de VETRIA solo ve las empresas que tiene asignadas en su cartera. Pedile al administrador de VETRIA que te la agregue." },
      { pregunta: "Me falta una tarjeta de acceso", respuesta: "Puede ser que tu rol no tenga ese permiso o que la empresa no tenga activado ese módulo. Consultalo con el administrador de tu empresa o con VETRIA." },
    ],
  },

  "/empresa": {
    titulo: "Empresa activa",
    resumen: "Los accesos de la empresa cliente que estás operando (la que elegiste arriba). Es como el «Inicio» de esa empresa, para quien trabaja desde la plataforma de VETRIA.",
    paraQueSirve: "Para pasar de mirar la cartera a trabajar dentro de una empresa concreta sin perderte.",
    pasos: [
      "Elegí la empresa en el selector de arriba.",
      "Tocá la tarjeta de la sección donde querés trabajar.",
      "Para cambiar de empresa, usá otra vez el selector: la pantalla se recarga con los datos de la nueva.",
      "Orden de trabajo para liquidar un mes: Legajos (con convenio, categoría y horas semanales) → Novedades (abrir el período y cargar o aprobar) → Liquidaciones (crear, calcular, revisar, cerrar el período y la liquidación) → Recibos en PDF. Para una cuenta rápida sin crear nada, usá el Simulador de costo.",
    ],
    quienPuede: "Equipo de VETRIA y superadmin.",
    modalidad: "Fijate en la etiqueta de arriba: si la empresa es de autogestión vas a ver el aviso de que solo podés mirar.",
    dudas: [{ pregunta: "¿Por qué no puedo modificar nada?", respuesta: "Si la empresa es de autogestión, el equipo de VETRIA solo puede mirar, no cambiar datos." }],
  },

  // ───────────────────────────── Sueldos ─────────────────────────────
  "/legajos": {
    titulo: "Legajos",
    resumen: "La lista de las personas que trabajan (o trabajaron) en la empresa, con sus datos laborales.",
    paraQueSirve: "Es la base de todo: no se puede liquidar a alguien que no tiene legajo con sus condiciones cargadas.",
    pasos: [
      "Buscá a la persona por nombre, DNI o número de legajo.",
      "Tocá una fila para abrir su ficha completa.",
      "Para sumar a alguien nuevo, tocá «Nuevo legajo» y completá los datos.",
      "Dejá cargada la condición inicial con convenio, categoría, jornada y horas semanales (en Comercio, jornada completa = 48): sin eso la liquidación marca a la persona «Con error».",
    ],
    botones: [
      { nombre: "Nuevo legajo", detalle: "Da de alta a una persona y su primer legajo, con su condición inicial (convenio, categoría, jornada y horas). Después podés completar familiares y cuenta bancaria." },
      { nombre: "Buscador", detalle: "Filtra la lista mientras escribís." },
    ],
    quienPuede: "Ver: permiso «Legajos – ver». Crear y editar: permisos de legajos. El sueldo y los datos bancarios tienen su propio permiso.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [
      { pregunta: "Cargué mal un dato de la persona", respuesta: "Abrí su legajo y editá el dato. Los cambios importantes (como sueldo o categoría) se guardan con fecha, así el historial no se pierde." },
      { pregunta: "¿Puedo borrar un legajo?", respuesta: "Si ya tiene liquidaciones no se borra: se registra el egreso de la persona y queda en el historial." },
    ],
    pestanas: {
      legajos: {
        titulo: "Legajos: la lista de personas",
        resumen: "Todas las personas de la empresa. Desde acá abrís la ficha de cada una o dás de alta un legajo nuevo.",
        pasos: ["Escribí en el buscador para encontrar a alguien.", "Tocá la fila para abrir su ficha.", "Usá «Nuevo legajo» para sumar a una persona."],
        botones: [{ nombre: "Nuevo legajo", detalle: "Abre el formulario de alta: datos personales y laborales de base." }],
      },
      catalogos: {
        titulo: "Catálogos de la empresa",
        resumen: "Las listas propias de tu empresa que se eligen después en los legajos: sectores, centros de costo, puestos y similares.",
        paraQueSirve: "Para que todos los legajos usen los mismos nombres y los reportes salgan ordenados.",
        pasos: ["Elegí el catálogo que querés ver.", "Agregá un elemento nuevo o editá uno existente.", "Después elegilo en el legajo de cada persona."],
        dudas: [{ pregunta: "No encuentro un sector al cargar un legajo", respuesta: "Primero tiene que existir acá. Agregalo y volvé a cargar el legajo." }],
      },
    },
  },

  "/legajos/:id": {
    titulo: "Ficha del legajo",
    resumen: "Todo sobre una persona: sus datos, sus condiciones de trabajo, su familia y sus cuentas para cobrar.",
    paraQueSirve: "Lo que cargues acá es lo que usa el sistema para calcular el sueldo. Si algo está mal o falta, la liquidación sale mal o con error.",
    pasos: [
      "Revisá la pestaña «Datos» (nombre, DNI, CUIL, domicilio).",
      "En «Condiciones» cargá convenio, categoría, fecha de ingreso, jornada y demás.",
      "Si corresponde, cargá los familiares (para adicionales y deducciones).",
      "En «Cuentas bancarias» cargá dónde cobra la persona.",
    ],
    quienPuede: "Ver: «Legajos – ver». Los datos de sueldo, de familiares y de cuentas se ven con permisos propios; si una pestaña no aparece, tu rol no la tiene.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [
      { pregunta: "La liquidación marca «Con error» a esta persona", respuesta: "Casi siempre falta algo en «Condiciones»: convenio, categoría, fecha de ingreso o las horas semanales (en Comercio, jornada completa = 48). Completalo y volvé a calcular." },
      { pregunta: "Cambió la categoría o el sueldo", respuesta: "Cargá una condición nueva con la fecha desde la que rige. No pises la anterior: así el historial queda correcto." },
    ],
    pestanas: {
      datos: {
        titulo: "Datos de la persona",
        resumen: "Datos personales del legajo: nombre, documento, CUIL, fecha de nacimiento, contacto y domicilio.",
        pasos: ["Tocá «Editar» sobre el bloque que querés cambiar.", "Corregí el dato y guardá."],
        dudas: [{ pregunta: "El CUIL me da error", respuesta: "Tiene que tener 11 números y un dígito verificador válido. Revisá que no falte ni sobre ninguno." }],
      },
      condiciones: {
        titulo: "Condiciones de trabajo",
        resumen: "Cómo se le paga a la persona y desde cuándo: convenio, categoría, jornada, sueldo y demás. Es un historial: cada cambio tiene su fecha.",
        paraQueSirve: "El cálculo del sueldo toma la condición vigente en el mes que se liquida.",
        pasos: ["Tocá «Nueva condición» para cargar un cambio.", "Indicá desde qué fecha rige, el convenio, la categoría, la jornada y las horas semanales.", "Guardá. La condición anterior queda en el historial."],
        dudas: [{ pregunta: "¿Puedo corregir una condición vieja?", respuesta: "Sí, pero si ya hay liquidaciones cerradas con ella, esas no cambian. Para cambios nuevos, cargá otra condición con fecha." }],
      },
      familiares: {
        titulo: "Familiares",
        resumen: "Hijos, cónyuge y otras personas a cargo, para las asignaciones familiares y las deducciones.",
        pasos: ["Tocá «Agregar familiar».", "Completá nombre, parentesco y fecha de nacimiento.", "Marcá si está a cargo, si corresponde."],
        quienPuede: "Pestaña visible solo con el permiso de ver familiares.",
      },
      cuentas: {
        titulo: "Cuentas bancarias",
        resumen: "Las cuentas donde cobra la persona. Se usan para el pago de sueldos.",
        pasos: ["Tocá «Agregar cuenta».", "Cargá el banco y el CBU (22 números).", "Marcá cuál es la principal."],
        quienPuede: "Ver el CBU completo requiere un permiso especial; sin él se muestra parcialmente.",
        dudas: [{ pregunta: "El CBU no me lo acepta", respuesta: "Tienen que ser 22 números, sin espacios ni guiones." }],
      },
    },
  },

  "/novedades": {
    titulo: "Novedades",
    resumen: "Lo que pasó en el mes y cambia el sueldo: horas extras, ausencias, licencias, adicionales y descuentos.",
    paraQueSirve: "Las novedades son la entrada de la liquidación. Se cargan por período (mes), se revisan y se aprueban antes de liquidar.",
    pasos: [
      "Elegí el período. Si no hay uno abierto, abrilo con «Abrir período» (también se puede abrir desde Liquidaciones).",
      "Cargá las novedades una por una con «Nueva novedad», o importalas desde Excel (pantalla Importación).",
      "Revisá cada una: podés aprobarla, observarla (con un comentario) o borrarla.",
      "Cuando estén todas aprobadas, cerrá el período para dejarlas congeladas.",
    ],
    botones: [
      { nombre: "Abrir período", detalle: "Habilita el mes para cargar novedades. Se liquida por mes." },
      { nombre: "Nueva novedad", detalle: "Carga una novedad de una persona: tipo, cantidad o importe y observación." },
      { nombre: "Aprobar / Observar", detalle: "Se aplican a las novedades que tildaste. Observar pide revisar y deja escrito qué falta." },
      { nombre: "Cerrar período", detalle: "Congela las novedades. Solo se puede si están todas aprobadas." },
      { nombre: "Reabrir período", detalle: "Vuelve a permitir cambios. Hay que escribir el motivo y queda en la auditoría." },
    ],
    quienPuede: "Ver y cargar: permisos de novedades. Aprobar y cerrar períodos: permisos propios, normalmente de quien liquida.",
    modalidad: "En tercerizada, el equipo de VETRIA carga y aprueba (y a veces la empresa carga las suyas). En autogestión lo hace tu empresa; VETRIA solo mira.",
    dudas: [
      { pregunta: "No me deja cerrar el período", respuesta: "Hay novedades sin aprobar. Filtrá por «Cargada» u «Observada», resolvelas y volvé a intentar." },
      { pregunta: "No puedo editar una novedad", respuesta: "El período está cerrado. Reabrilo (con motivo) si hace falta corregir." },
      { pregunta: "Me aparece una persona sin legajo", respuesta: "Primero tiene que existir su legajo. Crealo en Legajos y volvé." },
    ],
  },

  "/importacion": {
    titulo: "Importación",
    resumen: "Carga muchas novedades de una vez desde una planilla de Excel o CSV, en vez de una por una.",
    paraQueSirve: "Ahorra tiempo cuando las novedades vienen de otro sistema (reloj, planilla de horas, etc.).",
    pasos: [
      "Primero armá un «mapeo»: le dice al sistema qué columna de tu planilla es cada dato.",
      "Elegí el período abierto y el mapeo, y subí el archivo.",
      "Revisá la vista previa: errores (no entran) y advertencias (entran para revisar).",
      "Si está bien, confirmá. Las novedades quedan cargadas en el período.",
    ],
    quienPuede: "Permisos de importaciones. La empresa tiene que tener contratado el módulo de importación.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [
      { pregunta: "Dice que no hay período abierto", respuesta: "Abrí uno desde Novedades y volvé." },
      { pregunta: "Dice que primero cree un mapeo", respuesta: "Andá a la pestaña «Mapeos» y definí cómo leer tu planilla (una sola vez; después se reutiliza)." },
      { pregunta: "Me equivoqué y ya confirmé", respuesta: "Una importación confirmada se puede deshacer desde su detalle, si tenés el permiso." },
    ],
    pestanas: {
      importar: {
        titulo: "Importar una planilla",
        resumen: "Subís el archivo, el sistema lo revisa y recién después de tu confirmación carga las novedades.",
        pasos: ["Elegí período y mapeo.", "Subí el Excel o CSV.", "Entrá a la importación y mirá errores y advertencias.", "Confirmá o descartá."],
        botones: [
          { nombre: "Confirmar", detalle: "Carga las filas válidas. Las observadas entran como «Observada» para que las revises; las que tienen error no entran." },
          { nombre: "Descartar", detalle: "Cancela la importación sin cargar nada." },
          { nombre: "Deshacer importación", detalle: "Saca las novedades que había cargado una importación ya confirmada." },
        ],
      },
      mapeos: {
        titulo: "Mapeos de columnas",
        resumen: "Un mapeo explica cómo leer tu planilla: qué columna es el legajo, cuál el tipo de novedad, cuál la cantidad, etc.",
        pasos: ["Tocá «Nuevo mapeo».", "Escribí el nombre de cada columna tal cual está en tu planilla.", "Indicá qué dato es cada una.", "Guardá y usalo al importar."],
        dudas: [{ pregunta: "Cambió el formato de mi planilla", respuesta: "Editá el mapeo o creá uno nuevo con las columnas actuales." }],
      },
    },
  },

  "/catalogos": {
    titulo: "Catálogos generales",
    resumen: "Las listas comunes a todas las empresas: sindicatos (con su código), obras sociales, bancos, provincias, motivos de egreso y tipos de novedad.",
    paraQueSirve: "De acá salen las opciones que se eligen al cargar un convenio, un legajo o una novedad. Se cargan una sola vez y valen para todas las empresas.",
    pasos: ["Elegí la pestaña del catálogo.", "Buscá si ya existe antes de crear uno nuevo.", "Tocá «Nuevo» y completá nombre y código.", "Para que deje de ofrecerse sin perder lo ya cargado, desactivalo (el botón de encendido de la fila).", "Solo se puede eliminar lo que nadie usa; si está en uso, desactivalo."],
    botones: [
      { nombre: "Nuevo", detalle: "Crea una fila en el catálogo de la pestaña." },
      { nombre: "Desactivar / Activar", detalle: "Lo desactivado no aparece en los formularios, pero lo que ya lo tenía asignado lo conserva." },
      { nombre: "Eliminar", detalle: "Solo si la columna «En uso» está en 0." },
    ],
    quienPuede: "Verlo: superadmin y equipo de VETRIA con permiso de ver el catálogo (no hace falta tener empresa). Crear y modificar: superadmin y equipo con permiso de catálogo. Cada cambio queda en la auditoría con quien lo hizo.",
    modalidad: "Igual en las dos modalidades: son listas comunes a todas las empresas.",
    dudas: [
      { pregunta: "Al cargar un convenio sale «Sin sindicato»", respuesta: "Falta cargar el sindicato acá (o directamente desde el formulario del convenio con «Crear sindicato»). Tiene que estar activo." },
      { pregunta: "Cargué un código repetido", respuesta: "El sistema avisa que ya existe. Buscalo en la lista: puede estar desactivado." },
    ],
  },

  "/convenios": {
    titulo: "Convenios",
    resumen: "Los convenios colectivos de trabajo, con sus categorías y escalas salariales (cuánto cobra cada categoría y desde cuándo).",
    paraQueSirve: "De acá sale el sueldo básico de cada persona según su categoría. Cuando sube la paritaria, se carga una escala nueva.",
    pasos: ["Buscá el convenio que corresponde.", "Tocá para abrirlo y ver sus categorías y escalas.", "Si falta uno, tocá «Nuevo convenio»."],
    botones: [{ nombre: "Nuevo convenio", detalle: "Crea un convenio. Después se cargan categorías, escalas y conceptos. En el formulario, «Crear sindicato» da de alta un sindicato nuevo sin salir de ahí." }],
    quienPuede: "Ver: «Convenios – ver», o el permiso de ver el catálogo general (en ese caso, sin necesidad de empresa). Crear y modificar: el superadmin y el equipo de VETRIA con permiso de catálogo, porque los convenios son compartidos por todas las empresas.",
    modalidad: "Es igual en las dos modalidades: los convenios son comunes a todas las empresas y los mantiene VETRIA.",
    dudas: [{ pregunta: "No encuentro mi convenio", respuesta: "Pedile al equipo de VETRIA que lo cargue; no se crea desde la empresa." }],
  },

  "/convenios/:id": {
    titulo: "Detalle del convenio",
    resumen: "Las categorías del convenio, sus escalas salariales con vigencia y los conceptos que se le aplican.",
    paraQueSirve: "Define el sueldo básico por categoría y qué conceptos (adicionales, descuentos) se calculan a quienes están en este convenio.",
    pasos: ["En «Categorías y escalas» mirá cuánto vale cada categoría y desde qué fecha.", "Cuando hay aumento, cargá una escala nueva con su fecha de vigencia.", "En «Conceptos aplicados» elegí qué conceptos rigen para este convenio."],
    quienPuede: "Ver: «Convenios – ver». Editar: superadmin y equipo de VETRIA con permiso de catálogo.",
    modalidad: "Igual en las dos modalidades.",
    dudas: [{ pregunta: "Cargué una escala y no impacta", respuesta: "Verificá la fecha de vigencia: el cálculo toma la escala que rige en el mes que liquidás." }],
    pestanas: {
      categorias: {
        titulo: "Categorías y escalas",
        resumen: "Cada categoría del convenio y los valores (sueldo básico) que tuvo a lo largo del tiempo.",
        pasos: ["Con «Nueva categoría» sumás una.", "Con «Nueva escala» cargás los valores nuevos y desde cuándo rigen.", "El historial queda abajo; no se pisa."],
        botones: [
          { nombre: "Nueva categoría", detalle: "Agrega una categoría al convenio." },
          { nombre: "Nueva escala", detalle: "Carga un aumento o cambio de valores con su fecha de vigencia." },
        ],
      },
      conceptos: {
        titulo: "Conceptos aplicados",
        resumen: "Los conceptos de liquidación (antigüedad, presentismo, descuentos…) que se calculan para este convenio.",
        pasos: ["Tocá «Aplicar concepto».", "Elegí el concepto y los valores propios de este convenio, si los tiene.", "Guardá."],
      },
    },
  },

  "/parametros": {
    titulo: "Parámetros legales",
    resumen: "Valores que fija la ley y cambian con el tiempo: topes, alícuotas, mínimos, salario mínimo, etc.",
    paraQueSirve: "El cálculo los usa para aportes y contribuciones. Cada valor tiene fecha de vigencia, así las liquidaciones viejas no se alteran.",
    pasos: ["Buscá el parámetro por su clave o descripción.", "Para un cambio, cargá un valor nuevo con la fecha desde la que rige.", "No pises el anterior: queda en el historial."],
    botones: [{ nombre: "Nuevo valor", detalle: "Agrega un valor con su vigencia." }],
    quienPuede: "Ver: «Parámetros – ver». Cargar: el superadmin y el equipo de VETRIA con permiso de catálogo (nunca los usuarios de una empresa cliente).",
    modalidad: "Igual en las dos modalidades.",
    dudas: [{ pregunta: "Cambió un tope y el sueldo no se movió", respuesta: "Revisá la fecha de vigencia y volvé a calcular la liquidación del mes." }],
  },

  "/conceptos": {
    titulo: "Conceptos",
    resumen: "Cada renglón que aparece en un recibo: sueldo básico, antigüedad, presentismo, aportes, descuentos…",
    paraQueSirve: "Cada concepto tiene una fórmula que dice cómo se calcula. Acá se ven, se buscan y se crean versiones nuevas cuando cambia una regla.",
    pasos: ["Buscá el concepto por código o nombre.", "Usá las pestañas para ver solo un tipo (haberes, descuentos, etc.).", "Tocá uno para ver sus versiones y su fórmula."],
    botones: [
      { nombre: "Buscador y filtro de alcance", detalle: "Acotan la lista por texto o por quién lo creó (todos, un convenio, una empresa…)." },
      { nombre: "Nuevo concepto", detalle: "Crea un concepto. Después se le carga su primera versión con la fórmula." },
    ],
    quienPuede: "Ver: «Conceptos – ver». Crear y modificar: permisos de conceptos para los conceptos propios de tu empresa. Los de sistema y de convenio los edita solo el superadmin o el equipo de VETRIA con permiso de catálogo.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [{ pregunta: "No sé escribir una fórmula", respuesta: "Entrá al concepto, creá una versión y usá el panel de ayuda de fórmulas: tiene funciones y ejemplos listos." }],
  },

  "/conceptos/:id": {
    titulo: "Detalle del concepto",
    resumen: "Las versiones del concepto (cada una con su fórmula y sus fechas), en qué convenios se aplica y las sobrescrituras.",
    paraQueSirve: "Cuando una regla cambia, se crea una versión nueva con fecha: las liquidaciones cerradas conservan las reglas con las que se calcularon.",
    pasos: ["En «Versiones» mirá cuál rige hoy.", "Para cambiar la regla, creá una versión nueva con fecha de inicio.", "El validador te avisa si la fórmula tiene errores antes de guardar."],
    quienPuede: "Ver: «Conceptos – ver». Editar: permisos de conceptos para los conceptos propios de tu empresa. Los de sistema y de convenio los edita solo el superadmin o el equipo de VETRIA con permiso de catálogo.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [
      { pregunta: "La fórmula marca error", respuesta: "Fijate en el mensaje del validador: suele ser una palabra mal escrita o un dato que no existe. Probá con los ejemplos de ayuda." },
      { pregunta: "¿Se cambian las liquidaciones viejas?", respuesta: "No. Las cerradas quedan como estaban." },
    ],
    pestanas: {
      versiones: {
        titulo: "Versiones del concepto",
        resumen: "Cada versión rige entre dos fechas. Una versión nueva no pisa la anterior.",
        pasos: ["Tocá «Nueva versión».", "Escribí la fórmula y las fechas desde/hasta.", "Revisá el validador y guardá."],
      },
      convenios: {
        titulo: "Convenios donde se aplica",
        resumen: "Lista de convenios que usan este concepto. Para sumar o sacar uno, se hace desde el convenio, en «Conceptos aplicados».",
      },
      sobrescrituras: {
        titulo: "Sobrescrituras",
        resumen: "Cambios puntuales del concepto para una empresa o convenio, sin tocar la regla general.",
        pasos: ["Tocá «Nueva sobrescritura».", "Elegí a quién aplica y qué valor o fórmula cambia.", "Guardá."],
        dudas: [{ pregunta: "¿Cuándo conviene una sobrescritura?", respuesta: "Cuando una sola empresa o convenio tiene una regla distinta; así no se altera a los demás." }],
      },
    },
  },

  "/liquidaciones": {
    titulo: "Liquidaciones",
    resumen: "Donde se calculan los sueldos de un mes, se revisan, se cierran y se generan los recibos.",
    paraQueSirve: "Es el resultado final: cuánto cobra cada persona y los recibos de sueldo.",
    pasos: [
      "Si todavía no hay un período abierto, tocá «Abrir período» (por ejemplo, Diciembre 2026).",
      "Tocá «Nueva liquidación» y elegí el período.",
      "Entrá a la liquidación y tocá «Calcular».",
      "Revisá a cada persona; corregí lo que haga falta y volvé a calcular.",
      "Cerrá el período y después la liquidación: se numeran los recibos.",
      "Descargá los recibos en PDF.",
    ],
    botones: [
      { nombre: "Abrir período", detalle: "Habilita un mes para liquidar (es el mismo que se abre en Novedades). Hace falta antes de crear la primera liquidación." },
      { nombre: "Nueva liquidación", detalle: "Crea una liquidación vacía para un período. Después se calcula, se revisa y se cierra." },
    ],
    quienPuede: "Ver: «Liquidaciones – ver». Calcular, cerrar, reabrir, anular y bajar recibos tienen permisos separados.",
    modalidad: "En tercerizada liquida VETRIA y la empresa recibe el resultado. En autogestión liquida tu empresa; VETRIA solo mira.",
    dudas: [
      { pregunta: "Estados: ¿qué significan?", respuesta: "Preliquidada: se puede calcular y revisar. Cerrada: ya no cambia y tiene recibos. Reabierta: volvió a ser editable. Anulada: no vale, hay que crear otra." },
      { pregunta: "No veo la pantalla", respuesta: "Tu empresa tiene que tener contratado el módulo de liquidación y tu rol el permiso." },
      { pregunta: "¿Cómo pruebo con el caso de Comercio?", respuesta: "Cargá un legajo Administrativo A (convenio 130-75, categoría ADM-A, 10 años de antigüedad, jornada completa de 48 horas), abrí Diciembre 2026, creá la liquidación y calculá. Tiene que dar neto 1.351.710,36 y costo total del empleador 2.152.138,61. Solo hay escala de diciembre 2026." },
    ],
  },

  "/liquidaciones/:id": {
    titulo: "Detalle de la liquidación",
    resumen: "Calculá, revisá y cerrá la liquidación del mes, y descargá los recibos.",
    paraQueSirve: "Es el centro del trabajo de liquidar: acá se ve persona por persona qué se calculó y si hay errores.",
    pasos: [
      "Tocá «Calcular». Si cambiás novedades o legajos, volvé a calcular.",
      "Revisá la lista: las personas «Con error» tienen algo para completar.",
      "Entrá a cada persona para ver el detalle de sus importes.",
      "Con todo bien, «Cerrar período» y luego «Cerrar liquidación».",
      "Con la liquidación cerrada, «Recibos en PDF».",
    ],
    botones: [
      { nombre: "Calcular / Volver a calcular", detalle: "Calcula el sueldo de todas las personas con los datos de hoy." },
      { nombre: "Cerrar período", detalle: "Congela las novedades del mes. Es un paso previo a cerrar la liquidación." },
      { nombre: "Cerrar liquidación", detalle: "Congela el resultado y numera los recibos. Requiere calculada y período cerrado." },
      { nombre: "Recibos en PDF", detalle: "Descarga todos los recibos de la liquidación cerrada." },
      { nombre: "Reabrir", detalle: "Vuelve a permitir cambios en una liquidación cerrada. Pide un motivo y queda en la auditoría." },
      { nombre: "Anular", detalle: "Deja sin efecto la liquidación. Para liquidar ese mes hay que crear otra." },
      { nombre: "Reportes", detalle: "Abre los reportes de esta liquidación." },
    ],
    quienPuede: "Cada botón aparece solo si tu rol tiene el permiso correspondiente.",
    modalidad: "En autogestión el equipo de VETRIA ve la liquidación pero no puede calcular ni cerrar.",
    dudas: [
      { pregunta: "«Cerrar liquidación» está apagado", respuesta: "Falta calcular o cerrar el período. Pasá el mouse por el botón: dice cuál es el paso pendiente." },
      { pregunta: "Dice «Los datos cambiaron desde el último cálculo»", respuesta: "Se modificó algo después de calcular. Volvé a calcular antes de cerrar." },
      { pregunta: "Una persona figura «Con error: falta cargar las horas semanales»", respuesta: "Su condición laboral no tiene las horas semanales. Completalas en el legajo (en Comercio, jornada completa = 48) y volvé a calcular." },
      { pregunta: "¿Cómo comparo con una calculadora externa?", respuesta: "Usá los mismos datos (categoría, mes, años de antigüedad, sin ausencias) y compará línea por línea abriendo a la persona. Si el neto no coincide, casi siempre es la base sobre la que se calcula un concepto. La calculadora agrupa la composición del costo distinto, pero el costo total tiene que coincidir." },
    ],
    pestanas: {
      costo: {
        titulo: "Costo laboral de la liquidación",
        resumen: "Cuánto le cuesta a la empresa esta liquidación, abierto en neto, seguridad social, costo sindical, obra social, INSSJP, ART, FAL y seguro de vida.",
        paraQueSirve: "Para ver qué parte es del trabajador y qué parte paga el empleador, y cuál es el costo total de la nómina del mes.",
        pasos: ["Calculá la liquidación.", "Abrí esta pestaña.", "Mirá la columna «Trabajador» (lo que cobra y lo que se le descuenta) y la de «Empleador» (contribuciones)."],
        dudas: [{ pregunta: "No aparece la pestaña", respuesta: "Se muestra cuando la liquidación ya fue calculada." }],
      },
      legajos: {
        titulo: "Legajos liquidados",
        resumen: "Una fila por persona con lo que cobra. Tocá una para ver cada importe, su fórmula y de dónde sale.",
        pasos: ["Buscá a la persona.", "Fijate el estado: calculado, con error o excluido.", "Entrá para ver el detalle o bajar su recibo."],
      },
      comparacion: {
        titulo: "Comparación con el mes anterior",
        resumen: "Muestra qué cambió respecto del mes pasado, persona por persona.",
        paraQueSirve: "Es un control rápido: si alguien subió o bajó mucho sin motivo, conviene revisarlo antes de cerrar.",
      },
    },
  },

  "/liquidaciones/:id/legajos/:idll": {
    titulo: "Detalle de una persona liquidada",
    resumen: "Cada importe del recibo de la persona con su fórmula, los datos que usó y las bases de cálculo.",
    paraQueSirve: "Para explicar o revisar por qué a alguien le salió un monto: se ve el cálculo paso a paso. Más abajo está el costo laboral de esa persona para la empresa.",
    pasos: ["Mirá la lista de conceptos y sus importes.", "Abrí un concepto para ver su fórmula y los valores usados.", "Si algo no cuadra, corregí el legajo o la novedad y volvé a calcular la liquidación."],
    quienPuede: "Permiso «Liquidaciones – ver».",
    modalidad: MODALIDAD_GENERAL,
    dudas: [{ pregunta: "Esta persona figura «Con error»", respuesta: "El mensaje dice qué falta (por ejemplo una condición o una categoría). Completalo en su legajo y recalculá." }],
  },

  "/simulador": {
    titulo: "Simulador de costo",
    resumen: "Calculá cuánto cobra y cuánto cuesta una persona de una categoría, sin crear su legajo.",
    paraQueSirve: "Para presupuestar una contratación o comparar categorías: ves el recibo calculado y el costo total para la empresa.",
    pasos: [
      "Elegí el convenio y la categoría.",
      "Poné los años de antigüedad, la jornada y el mes.",
      "Tocá «Calcular costo».",
      "Mirá el neto, el costo total y el recibo; abrí cada concepto para ver cómo se calculó.",
    ],
    botones: [
      { nombre: "Antigüedad (años)", detalle: "Años cumplidos a la fecha del mes elegido." },
      { nombre: "Jornada", detalle: "Horas semanales. La completa del convenio es la de 48 hs." },
      { nombre: "Mes", detalle: "Se usan la escala y las reglas vigentes a fin de ese mes." },
      { nombre: "Calcular costo", detalle: "Hace la cuenta con las mismas reglas que una liquidación real, sin guardar nada." },
    ],
    quienPuede: "Permiso «Liquidaciones – ver». La empresa tiene que tener el módulo de liquidación.",
    modalidad: "Igual en las dos modalidades. Si tu empresa tiene conceptos propios o cambios sobre el convenio, se tienen en cuenta.",
    dudas: [
      { pregunta: "¿Se crea un legajo o una liquidación?", respuesta: "No. Es solo una cuenta; al salir de la pantalla no queda nada guardado." },
      { pregunta: "¿Por qué no coincide con lo que paga una persona real?", respuesta: "El simulador supone una persona sin ausencias, con el mes completo y sin adicionales propios. Los datos reales de cada legajo pueden cambiar el resultado." },
      { pregunta: "Me dice que falta la escala", respuesta: "Esa categoría no tiene escala cargada para el mes elegido. Hoy el convenio de Comercio (130-75) solo tiene la escala de diciembre 2026. Probá con ese mes o pedí que carguen el que falta en Convenios." },
      { pregunta: "¿Cómo lo comparo con una calculadora de internet?", respuesta: "Elegí la misma categoría, los mismos años y el mismo mes, con jornada completa. Ejemplo de Comercio: ADM-A, 10 años, 48 horas, diciembre 2026 tiene que dar neto 1.351.710,36 y costo total 2.152.138,61. La calculadora agrupa distinto la composición del costo, pero el total coincide." },
    ],
  },

  "/reportes": {
    titulo: "Reportes",
    resumen: "Resúmenes de la liquidación: totales por concepto y por centro de costo, y exportaciones.",
    paraQueSirve: "Para controlar el costo de la nómina y pasar los datos a contabilidad.",
    pasos: ["Elegí la liquidación.", "Mirá el resumen por concepto y por centro de costo.", "Exportá lo que necesites."],
    quienPuede: "Permiso «Reportes – ver». La empresa tiene que tener los módulos de liquidación y reportes.",
    modalidad: MODALIDAD_GENERAL,
    dudas: [{ pregunta: "No aparece mi liquidación", respuesta: "Los reportes se arman con liquidaciones ya calculadas." }],
  },

  // ───────────────────────────── Administración ─────────────────────────────
  "/usuarios": {
    titulo: "Usuarios",
    resumen: "Las personas que pueden entrar al sistema en esta empresa y qué rol tiene cada una.",
    paraQueSirve: "Para dar y quitar accesos: cada persona entra con su usuario y ve solo lo que su rol permite.",
    pasos: ["Tocá «Nuevo usuario».", "Completá nombre, correo y rol.", "Entregale la clave inicial de forma segura; la va a cambiar al entrar.", "Para sacar un acceso, desactivá al usuario."],
    botones: [
      { nombre: "Nuevo usuario", detalle: "Crea el acceso de una persona a esta empresa." },
      { nombre: "Rol", detalle: "Define qué puede hacer. Se arma en «Roles y permisos»." },
      { nombre: "Excepciones", detalle: "Permite o quita un permiso puntual a una persona sin cambiarle el rol." },
    ],
    quienPuede: "Ver y gestionar: permisos de usuarios (normalmente, el administrador de la empresa).",
    modalidad: "En autogestión la administración de usuarios es de tu empresa. En tercerizada, la lleva el equipo de VETRIA con la empresa.",
    dudas: [
      { pregunta: "Una persona se olvidó la contraseña", respuesta: "Desde su usuario podés restablecerle el acceso, o ella puede cambiarla desde «Mi cuenta» si está dentro." },
      { pregunta: "No me deja darle un rol", respuesta: "No se puede dar un rol con más permisos de los que tenés vos." },
    ],
  },

  "/roles": {
    titulo: "Roles y permisos",
    resumen: "Los roles de la empresa y qué puede hacer cada uno (ver, crear, editar, cerrar liquidaciones…).",
    paraQueSirve: "Para que cada persona tenga solo los permisos que necesita: por ejemplo, quien carga novedades no cierra liquidaciones.",
    pasos: ["Elegí un rol de la lista, o creá uno con «Nuevo rol».", "Tildá los permisos que tiene.", "Guardá. Los usuarios con ese rol quedan con los cambios."],
    quienPuede: "Permisos de roles (administrador de la empresa).",
    modalidad: MODALIDAD_GENERAL,
    dudas: [{ pregunta: "Cambié un rol y alguien sigue sin ver una pantalla", respuesta: "Puede faltar el módulo en la empresa o que tenga que volver a entrar al sistema." }],
  },

  "/auditoria": {
    titulo: "Auditoría",
    resumen: "El registro de quién hizo qué y cuándo en la empresa. No se puede modificar.",
    paraQueSirve: "Para aclarar dudas («¿quién cambió esto?»), controlar accesos y respaldar decisiones.",
    pasos: ["Filtrá por sección o por acción.", "Leé quién, qué y cuándo en cada línea.", "Tocá «Cargar más» para ver más antiguas."],
    botones: [
      { nombre: "Filtrar por sección", detalle: "Muestra solo una parte del sistema (legajos, liquidaciones, usuarios…)." },
      { nombre: "Filtrar por acción", detalle: "Muestra solo creaciones, cambios, borrados, cierres, accesos, etc." },
    ],
    quienPuede: "Permiso «Auditoría – ver» (administrador de la empresa).",
    modalidad: "Cuando el equipo de VETRIA entra a tu empresa queda registrado: se puede ver acá.",
    dudas: [{ pregunta: "¿Se puede borrar un registro?", respuesta: "No. Es un historial de solo lectura." }],
  },

  // ───────────────────────────── Plataforma ─────────────────────────────
  "/empresas": {
    titulo: "Empresas",
    resumen: "El alta y la administración de las empresas cliente (las que usan el sistema): datos, modalidad, estado y módulos. VETRIA no figura acá: es la plataforma, no una empresa cliente.",
    paraQueSirve: "Para dar de alta a un cliente nuevo y definir cómo se trabaja con él.",
    pasos: ["Tocá «Nueva empresa».", "Completá razón social, CUIT y el grupo al que pertenece.", "Elegí la modalidad y los módulos.", "Guardá. Después creá a sus usuarios."],
    botones: [
      { nombre: "Modalidad", detalle: "Tercerizada: liquida VETRIA. Autogestión: liquida la empresa, VETRIA acompaña en solo lectura." },
      { nombre: "Estado", detalle: "Una empresa suspendida no puede operar. Suspender o dar de baja lo hace solo el superadmin." },
    ],
    quienPuede: "Superadmin o equipo de VETRIA con permiso para gestionar empresas, solo dentro de su cartera.",
    modalidad: "Esta pantalla es donde se elige la modalidad. Cambiarla cambia lo que puede hacer el equipo de VETRIA en esa empresa.",
    dudas: [{ pregunta: "No puedo elegir un módulo", respuesta: "Solo podés activar módulos que vos mismo tenés." }],
  },

  "/grupos": {
    titulo: "Grupos y módulos",
    resumen: "Las cuentas contratantes (un grupo puede tener varias empresas cliente) y los módulos que se activaron para cada una. Un módulo es una parte del sistema: si no está activo, esa empresa no la ve.",
    paraQueSirve: "Ordena la cartera y define qué partes del sistema puede usar cada cliente.",
    pasos: ["Creá el grupo con «Nuevo grupo».", "Con «Módulos» elegí qué se activa: cada módulo explica para qué sirve, quién lo usa y cómo.", "Asigná las empresas al grupo desde Empresas."],
    quienPuede: "Superadmin, o equipo de VETRIA con permiso para gestionar grupos.",
    modalidad: "Aplica igual a las dos modalidades.",
    dudas: [{ pregunta: "Activé un módulo y la empresa no lo ve", respuesta: "Pedile que cierre sesión y vuelva a entrar." }],
  },

  "/equipo": {
    titulo: "Equipo de Vetria",
    resumen: "Las personas del equipo de VETRIA: qué empresas y qué módulos ve cada una.",
    paraQueSirve: "Para repartir la cartera: cada integrante ve solo las empresas y módulos que se le asignan.",
    pasos: ["Tocá «Nuevo miembro».", "Completá sus datos de acceso.", "Elegí grupos o empresas de su cartera y los módulos.", "Indicá si puede gestionar empresas o grupos.", "En «Alcance de empresas» elegí si solo ve su cartera o si además puede mirar todas las empresas en solo lectura (nunca modifica las que no son de su cartera, y cada entrada queda registrada para el cliente).", "En «Catálogo general» elegí si solo lo ve o también lo carga y mantiene (convenios, conceptos de sistema y de convenio, parámetros legales): no necesita tener empresas en su cartera. El botón «Aplicar perfil Administrador de Vetria» marca el catálogo completo, los módulos de Sueldos y el alcance «todas las empresas en solo lectura» de una vez."],
    quienPuede: "Solo el superadmin.",
    modalidad: "En empresas de autogestión el equipo trabaja en solo lectura; en tercerizadas opera.",
    dudas: [{ pregunta: "Sacar a alguien del equipo", respuesta: "Se lo quita del equipo pero su usuario sigue existiendo." }],
  },

  // ───────────────────────────── Asistente ─────────────────────────────
  asistente: {
    titulo: "Asistente de IA",
    resumen: "Un asistente al que le preguntás en lenguaje común cómo se hace algo o cómo se armó un recibo. Lo abrís con el botón redondo con la carita, abajo a la derecha.",
    paraQueSirve:
      "Para resolver dudas sin buscar en manuales: «¿cómo cargo una novedad?», «¿qué falta para cerrar?», «¿por qué el presentismo da este importe?», «¿de dónde sale la antigüedad?», «¿por qué este legajo da error?». Responde según la pantalla en la que estás, tu rol y la empresa que operás: explica fórmulas (qué variable, base y escala usó cada concepto), revisa qué le falta a una liquidación o a un legajo, dice cómo se hace una tarea paso a paso y, cuando corresponde, te deja botones para abrir la pantalla indicada.",
    pasos: [
      "Tocá el botón del asistente (abajo a la derecha).",
      "Elegí una de las preguntas sugeridas para tu pantalla o escribí la tuya y apretá Enter.",
      "Esperá unos segundos: mientras piensa se ve «Pensando…».",
      "Seguí preguntando: recuerda lo que hablaron mientras el panel esté abierto. «Conversación nueva» (la flecha circular) empieza de cero.",
      "Si la respuesta trae botones de acceso directo (por ejemplo «Abrir el legajo n.º 12»), tocalos para ir a la pantalla donde se arregla. El asistente propone el paso; lo hacés vos.",
    ],
    botones: [
      { nombre: "Generada por IA", detalle: "Cada respuesta lleva esta marca: la escribió una inteligencia artificial y puede equivocarse. Confirmá lo importante en la pantalla o con tu contacto de Vetria." },
      { nombre: "Botones de acceso directo", detalle: "Aparecen bajo la respuesta cuando hay una pantalla donde resolver lo que se habló. Solo se ofrecen pantallas a las que tu rol puede entrar." },
      { nombre: "Consulté: …", detalle: "Indica qué miró el asistente para responder (por ejemplo, liquidaciones o el detalle de un recibo). Solo lee; nunca modifica nada." },
      { nombre: "Te quedan N mensajes hoy", detalle: "Cada persona tiene un tope diario de mensajes. Si se agota, vuelve a estar disponible al día siguiente." },
    ],
    quienPuede:
      "Lo ven las empresas que tienen el módulo «Asistente de IA» activo y las personas con el permiso «Usar el asistente»; el equipo de Vetria lo tiene siempre que su rol incluya ese permiso. Si no aparece el botón, tu empresa o tu rol no lo tienen: pedile a Vetria que lo habilite. El asistente ve lo mismo que vos: si tu rol no puede ver las liquidaciones, el catálogo o los parámetros, tampoco los lee por vos, y te dice qué rol sí puede hacer lo que pedís. Los roles Consulta, Operador de novedades y Contador no traen el permiso por defecto: el administrador de la empresa se lo puede dar desde Roles y permisos.",
    modalidad: "Funciona igual en tercerizada y en autogestión. Solo lee y explica: no carga, no liquida ni cambia datos en ninguna modalidad.",
    dudas: [
      { pregunta: "¿Puede hacer el cambio por mí (cargar una novedad, completar un legajo)?", respuesta: "No. Te explica qué corregir y te lleva a la pantalla, pero el cambio lo hacés vos con tu usuario, así queda registrado a tu nombre." },
      { pregunta: "¿Puede calcular o corregir un sueldo?", respuesta: "No. Los importes los calcula siempre el motor del sistema. El asistente los explica a partir del recibo; si algo no cierra, revisá el detalle del recibo." },
      { pregunta: "¿Se guardan mis conversaciones?", respuesta: "No. La conversación vive solo en el panel: al cerrar la sesión o recargar la página se pierde. Del lado del sistema solo queda un registro de que se usó (quién, cuándo y desde qué pantalla), sin el texto." },
      { pregunta: "¿Qué datos no tengo que escribirle?", respuesta: "DNI, CUIL/CUIT, CBU ni claves. No los necesita, y el panel no deja enviarlos." },
      { pregunta: "¿Puede equivocarse?", respuesta: "Sí. Es una inteligencia artificial: puede malinterpretar la pregunta o dar un paso incompleto. Por eso cada respuesta está marcada y los importes siempre se revisan en el recibo." },
      { pregunta: "Me dice que alcancé el límite o que no está disponible", respuesta: "El límite es diario y se renueva solo. Si está apagado, el resto del sistema funciona igual: probá más tarde o consultá a tu contacto de Vetria." },
    ],
  },

  // ───────────────────────────── Mi cuenta ─────────────────────────────
  "mi-cuenta": {
    titulo: "Mi cuenta",
    resumen: "Tus datos personales y tu contraseña.",
    paraQueSirve: "Para mantener al día tu contacto y proteger tu acceso.",
    pasos: ["Abrí el menú con tus iniciales (arriba a la derecha).", "Elegí «Mi cuenta» para ver o editar tus datos, o «Cambiar contraseña».", "Usá una contraseña larga que no uses en otro sitio."],
    quienPuede: "Cualquier persona con sesión iniciada.",
    dudas: [{ pregunta: "¿Cómo cierro la sesión?", respuesta: "En el mismo menú, con «Cerrar sesión». Hacelo siempre en computadoras compartidas." }],
  },
};

/** Clave de una ayuda: la ruta de la pantalla (como en app/pantallas.ts), «mi-cuenta» o «asistente». */
export type ClaveAyuda = string;
