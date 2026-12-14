// Mensajes de error de un legajo, en lenguaje de quien liquida (no de quien programa el motor).
// Función pura: se prueba sin base de datos.

/** Devuelve el texto que se muestra al usuario para un error del motor. Si no hay uno mejor, deja el original. */
export function mensajeErrorLegajo(codigo: string, mensaje: string, detalle?: unknown): string {
  if (codigo === "ENTRADA_FALTANTE") {
    const variable = (detalle as { variable?: string } | undefined)?.variable;
    if (variable === "horas_semanales") {
      return "Falta cargar las horas semanales en la condición laboral del legajo (en Comercio, jornada completa: 48). Completalas en el legajo y volvé a calcular.";
    }
  }
  return mensaje;
}
