// Enrutado por dificultad: modelo barato por defecto (ASISTENTE_MODELO) y modelo fuerte (ASISTENTE_MODELO_FUERTE)
// solo para lo que lo necesita: explicar fórmulas/importes y diagnosticar problemas de cálculo. Todo lo demás
// («cómo hago», «qué puedo hacer», estado, módulos) lo resuelve bien el barato con las herramientas.
// Sin ASISTENTE_MODELO_FUERTE no hay enrutado. Las funciones son puras: se prueban sin red.
import type { ConfigAsistente } from "./config";

const sinTildes = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Pistas de una pregunta de cálculo o diagnóstico (el importe, la fórmula, un error del motor, una diferencia).
const PISTAS_DIFICILES: RegExp[] = [
  /formula|variable|divisor|proporcional|base imponible|\bbase\b|redondeo|escala|alicuota|porcentaje|antiguedad/,
  /como se calcul|de donde sale|por que (da|dio|me da|me dio|sale|figura)|no coincide|no cuadra|diferencia|en cero|da cero|dio cero/,
  /error|ciclo_|entrada_faltante|sin_escala|no me deja|no puedo (calcular|cerrar)|datos cambiaron/,
  /neto|bruto|descuento|contribucion|sipa|detraccion|jubilacion|presentismo|aguinaldo|sac\b/,
];

export type MotivoModelo = "base" | "dificil" | "escalado";

export interface DecisionModelo {
  modelo: string;
  motivo: MotivoModelo;
}

export function esPreguntaDificil(mensaje: string, pantalla?: string): boolean {
  const t = sinTildes(mensaje);
  if (PISTAS_DIFICILES.some((r) => r.test(t))) return true;
  // Dentro de un recibo o legajo liquidado, un «por qué» casi siempre es de cálculo.
  return /^\/liquidaciones\/\d+/.test(pantalla ?? "") && /por que|como se|de donde/.test(t);
}

// La pregunta toca algo que esta persona NO puede hacer («¿cómo reabro…?» con un rol sin ese permiso) o dice que no ve algo.
// Es donde los modelos chicos fallan más (dan los pasos como si pudiera), así que va al fuerte.
export function tocaLimiteDelRol(mensaje: string, noPuede: string[] = []): boolean {
  const t = sinTildes(mensaje);
  if (/\bno (veo|aparece|me aparece|encuentro|esta|me deja|puedo)\b/.test(t)) return true;
  const raices = new Set<string>();
  for (const frase of noPuede) for (const w of sinTildes(frase).split(/[^a-z]+/)) if (/(ar|er|ir)$/.test(w) && w.length >= 6) raices.add(w.slice(0, -2));
  return [...raices].some((r) => t.includes(r));
}

export function elegirModelo(config: Pick<ConfigAsistente, "modelo" | "modeloFuerte">, mensaje: string, pantalla?: string, noPuede: string[] = []): DecisionModelo {
  if (config.modeloFuerte && config.modeloFuerte !== config.modelo && (esPreguntaDificil(mensaje, pantalla) || tocaLimiteDelRol(mensaje, noPuede))) {
    return { modelo: config.modeloFuerte, motivo: "dificil" };
  }
  return { modelo: config.modelo, motivo: "base" };
}

// Si el barato no llamó a ninguna herramienta cuando era obligatorio (contestó de memoria), se repite UNA vez con el fuerte.
export function puedeEscalar(config: Pick<ConfigAsistente, "modelo" | "modeloFuerte">, actual: string): boolean {
  return Boolean(config.modeloFuerte) && config.modeloFuerte !== actual;
}
