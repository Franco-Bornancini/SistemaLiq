// QUÉ ES CADA MÓDULO, explicado simple. Un módulo es una parte del sistema que Vetria habilita (o no) para cada
// empresa cliente al darla de alta: si la empresa no lo tiene, nadie de esa empresa lo ve. Los códigos son los del
// catálogo de la base (`modulos.codigo`); un código que no esté acá se muestra con su descripción de la base.

export interface InfoModulo {
  /** Para qué sirve, en una frase. */
  queSirve: string;
  /** Quién lo usa en el día a día. */
  quienUsa: string;
  /** Cómo se usa, en una frase. */
  comoSeUsa: string;
  /** Todavía no tiene pantallas. */
  reservado?: boolean;
}

export const INFO_MODULOS: Record<string, InfoModulo> = {
  LIQUIDACION: {
    queSirve: "Calcula los sueldos de cada período y genera los recibos.",
    quienUsa: "Quien liquida: el equipo de Vetria en las empresas tercerizadas, o la propia empresa en autogestión.",
    comoSeUsa: "En «Liquidaciones» se crea la preliquidación del mes, se revisa, se cierra y se bajan los recibos.",
  },
  IMPORTACION: {
    queSirve: "Carga las novedades del mes (horas, ausencias, adicionales) desde una planilla Excel o CSV.",
    quienUsa: "Quien carga novedades: personal de la empresa o del equipo de Vetria.",
    comoSeUsa: "En «Importación» se sube el archivo, se revisa lo que el sistema entendió y se confirma.",
  },
  LEGAJOS: {
    queSirve: "Ficha completa de cada persona: familiares, documentos e historial de cambios.",
    quienUsa: "RRHH de la empresa; el equipo de Vetria cuando opera la empresa.",
    comoSeUsa: "En «Legajos» se abre una persona y se completan sus pestañas.",
  },
  PRESENTISMO: {
    queSirve: "Carga y aprobación de las novedades del mes, una por una.",
    quienUsa: "Quien carga novedades y quien las aprueba antes de liquidar.",
    comoSeUsa: "En «Novedades» se cargan, se aprueban y se cierra el período.",
  },
  REPORTES: {
    queSirve: "Resúmenes de nómina y exportaciones a Excel.",
    quienUsa: "Administración y RRHH de la empresa; el equipo de Vetria para controlar.",
    comoSeUsa: "En «Reportes» se elige el período y se baja o se mira el resumen.",
  },
  RRHH: {
    queSirve: "Funciones de RRHH que van más allá de la liquidación (reservado para más adelante).",
    quienUsa: "Todavía sin uso.",
    comoSeUsa: "Todavía no tiene pantallas.",
    reservado: true,
  },
  PORTAL: {
    queSirve: "Que cada colaborador vea su propio recibo y sus datos.",
    quienUsa: "Las personas empleadas de la empresa cliente.",
    comoSeUsa: "Todavía no tiene pantallas: se puede dejar marcado para cuando salga.",
    reservado: true,
  },
  BENEFICIOS: {
    queSirve: "Beneficios para los colaboradores (reservado para más adelante).",
    quienUsa: "Todavía sin uso.",
    comoSeUsa: "Todavía no tiene pantallas.",
    reservado: true,
  },
  DOCUMENTOS: {
    queSirve: "Documentos de la empresa y de cada colaborador (reservado para más adelante).",
    quienUsa: "Todavía sin uso.",
    comoSeUsa: "Todavía no tiene pantallas.",
    reservado: true,
  },
  ASISTENTE: {
    queSirve: "Un asistente que explica las pantallas y cómo se armó una liquidación. Explica, no calcula: el cálculo lo hace siempre el sistema.",
    quienUsa: "Cualquier persona de la empresa que tenga el módulo, y el equipo de Vetria.",
    comoSeUsa: "Se abre desde el botón del asistente y se le pregunta en lenguaje común.",
  },
};
