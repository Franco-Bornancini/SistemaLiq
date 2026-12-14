// Lista cerrada de variables del lenguaje de fórmulas.

export interface VariableEntrada {
  descripcion: string;
  /**
   * "novedad": si no viene en las entradas vale 0 (no hubo novedad).
   * "estructural": si la fórmula la usa y no viene, es un error.
   */
  tipo: "novedad" | "estructural";
}

export const VARIABLES_ENTRADA: Readonly<Record<string, VariableEntrada>> = {
  // estructurales (las calcula quien arma las entradas)
  anios_antiguedad: { tipo: "estructural", descripcion: "Años completos de antigüedad a la fecha de reglas" },
  meses_antiguedad: { tipo: "estructural", descripcion: "Meses completos de antigüedad a la fecha de reglas" },
  dias_periodo: { tipo: "estructural", descripcion: "Días corridos del período liquidado (28 a 31; informativo, no prorratea)" },
  dias_vinculo: { tipo: "estructural", descripcion: "Días del vínculo dentro del período en base 30 (ingreso/egreso a mitad de mes)" },
  dias_liquidados: { tipo: "estructural", descripcion: "Días a pagar en base 30: dias_vinculo menos ausencias injustificadas (mín. 0)" },
  horas_semanales: { tipo: "estructural", descripcion: "Horas semanales de la condición vigente del legajo" },
  // de novedades (claves de tipos_novedad.clave_regla)
  dias_trabajados: { tipo: "novedad", descripcion: "Días trabajados" },
  horas_extra_50: { tipo: "novedad", descripcion: "Horas extra al 50 %" },
  horas_extra_100: { tipo: "novedad", descripcion: "Horas extra al 100 %" },
  ausencias_injustificadas: { tipo: "novedad", descripcion: "Ausencias injustificadas (días)" },
  ausencias_justificadas: { tipo: "novedad", descripcion: "Ausencias justificadas (días)" },
  dias_licencia_enfermedad: { tipo: "novedad", descripcion: "Días de licencia por enfermedad" },
  dias_licencia_especial: { tipo: "novedad", descripcion: "Días de licencia especial" },
  dias_vacaciones: { tipo: "novedad", descripcion: "Días de vacaciones" },
  llegadas_tarde: { tipo: "novedad", descripcion: "Cantidad de llegadas tarde" },
  adelantos: { tipo: "novedad", descripcion: "Importe de adelantos" },
  descuentos_varios: { tipo: "novedad", descripcion: "Importe de descuentos varios" },
  adicionales_importe: { tipo: "novedad", descripcion: "Importe de adicionales por novedad" },
};

/** Variable que el motor deriva de la escala del legajo (alias de escala.basico). */
export const VARIABLE_BASICO_ESCALA = "basico_escala";

/** Códigos de bases_imponibles sembrados (docs/modelo-de-datos.md 4.4). */
export const BASES_CATALOGO: readonly string[] = [
  "JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC", "GANANCIAS",
];

export const FUNCIONES: Readonly<Record<string, { min: number; max: number }>> = {
  redondear: { min: 2, max: 2 },
  tope: { min: 2, max: 2 },
  minimo: { min: 2, max: 20 },
  maximo: { min: 2, max: 20 },
  si: { min: 3, max: 3 },
  abs: { min: 1, max: 1 },
};

export type VariableClasificada =
  | { tipo: "concepto"; codigo: string }
  | { tipo: "param" | "legal" | "escala" | "base"; clave: string }
  | { tipo: "entrada" | "basico_escala" | "cantidad" };

const RE_CONCEPTO = /^c([0-9][A-Za-z0-9_]*)$/;
const PREFIJOS = ["param", "legal", "escala", "base"] as const;

/** Clasifica un nombre de variable; null si no pertenece a la lista cerrada. */
export function clasificarVariable(nombre: string): VariableClasificada | null {
  for (const p of PREFIJOS) {
    if (nombre.startsWith(p + ".")) {
      const clave = nombre.slice(p.length + 1);
      return clave ? { tipo: p, clave } : null;
    }
  }
  const m = RE_CONCEPTO.exec(nombre);
  if (m) return { tipo: "concepto", codigo: m[1] };
  if (nombre === "cantidad") return { tipo: "cantidad" };
  if (nombre === VARIABLE_BASICO_ESCALA) return { tipo: "basico_escala" };
  if (Object.prototype.hasOwnProperty.call(VARIABLES_ENTRADA, nombre)) return { tipo: "entrada" };
  return null;
}
