export type CodigoErrorMotor =
  | "FORMULA_SINTAXIS" // la fórmula no se puede parsear
  | "FUNCION_INEXISTENTE"
  | "ARIDAD_INVALIDA"
  | "VARIABLE_INEXISTENTE" // nombre fuera de la lista cerrada o sin valor en las reglas
  | "ENTRADA_FALTANTE" // variable de entrada estructural sin valor
  | "ENTRADA_DESCONOCIDA" // clave de entradas que no está en la lista cerrada
  | "ENTRADA_INVALIDA"
  | "TIPO_INVALIDO" // boolean donde va número o al revés
  | "DIVISION_POR_CERO"
  | "CICLO_DEPENDENCIAS"
  | "REGLAS_INVALIDAS"
  | "REGLAS_AMBIGUAS"; // dos filas vigentes para la misma clave

export class ErrorMotor extends Error {
  constructor(
    public readonly codigo: CodigoErrorMotor,
    mensaje: string,
    public readonly detalle: Record<string, unknown> = {},
  ) {
    super(mensaje);
    this.name = "ErrorMotor";
  }

  /** Mismo error con el concepto y campo donde ocurrió. */
  conContexto(concepto: string, campo: string): ErrorMotor {
    return new ErrorMotor(this.codigo, `Concepto ${concepto}, ${campo}: ${this.message}`, { ...this.detalle, concepto, campo });
  }
}
