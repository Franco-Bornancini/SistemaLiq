import { valorDesdeInput, valorParaInput, type TipoValor } from "./valores";
import type { ParametroConcepto, ParametroEnvio } from "./api";

// Filas del formulario de parámetros param.<clave> de un concepto y su paso a la API.

export type TipoParametro = Exclude<TipoValor, "TEXTO">;
export interface FilaParametro {
  clave: string;
  tipo: TipoParametro;
  valor: string;
}
export const TIPOS: TipoParametro[] = ["IMPORTE", "PORCENTAJE", "CANTIDAD", "BOOLEANO"];

export const filasDesde = (ps: ParametroConcepto[]): FilaParametro[] =>
  ps.map((p) => ({ clave: p.clave, tipo: p.tipoValor, valor: valorParaInput(p.tipoValor, p.valorNumerico) }));

/** Claves param.x que usan unas fórmulas. */
export function clavesUsadas(...formulas: (string | null | undefined)[]): string[] {
  const s = new Set<string>();
  for (const f of formulas) for (const m of (f ?? "").matchAll(/\bparam\.([A-Za-z_]\w*)/g)) s.add(m[1]);
  return [...s];
}

/** De las filas del formulario a lo que espera la API; lanza Error con el motivo si algo no sirve. */
export function filasParaApi(filas: FilaParametro[]): ParametroEnvio[] {
  const vistas = new Set<string>();
  return filas.map((f) => {
    const clave = f.clave.trim();
    if (!/^[A-Za-z_]\w*$/.test(clave)) throw new Error(`El nombre del parámetro «${clave || "(vacío)"}» no sirve: usá letras, números y guion bajo, sin espacios (por ejemplo monto_viatico)`);
    if (vistas.has(clave)) throw new Error(`El parámetro «${clave}» está repetido`);
    vistas.add(clave);
    try {
      return { clave, tipoValor: f.tipo, valorNumerico: valorDesdeInput(f.tipo, f.valor) };
    } catch (e) {
      throw new Error(`Parámetro «${clave}»: ${e instanceof Error ? e.message : "valor inválido"}`);
    }
  });
}

