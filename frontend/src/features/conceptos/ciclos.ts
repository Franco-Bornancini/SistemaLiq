import type { ConceptoListado } from "./api";

// El backend todavía no detecta ciclos entre conceptos al guardar (c9901 usa c9902 y c9902 usa c9901):
// se guardan igual y la liquidación da CICLO_DEPENDENCIAS por legajo. Para avisar antes, se arma el grafo
// con las fórmulas vigentes de la lista de conceptos más las que se están escribiendo.
// Es una pista, no una garantía: no mira las bases (base.X) ni las versiones futuras, y si dos conceptos de
// convenios distintos comparten código los considera a ambos.

const REFERENCIA = /(?<![\w.])c(\d\w*)/g;

function codigosUsados(textos: (string | null | undefined)[]): Set<string> {
  const usados = new Set<string>();
  for (const t of textos) for (const m of t?.matchAll(REFERENCIA) ?? []) usados.add(m[1]);
  return usados;
}

/** Camino de códigos que vuelve al concepto (`["9901", "9902", "9901"]`), o null si no hay ciclo. */
export function detectarCiclo(
  propio: { idconcepto: string; codigo: string },
  textosNuevos: (string | null | undefined)[],
  conceptos: ConceptoListado[]
): string[] | null {
  const porCodigo = new Map<string, ConceptoListado[]>();
  for (const c of conceptos) if (c.idconcepto !== propio.idconcepto) porCodigo.set(c.codigo, [...(porCodigo.get(c.codigo) ?? []), c]);

  const visitados = new Set<string>();
  function buscar(usados: Set<string>, camino: string[]): string[] | null {
    for (const codigo of usados) {
      if (codigo === propio.codigo) return [...camino, propio.codigo];
      for (const c of porCodigo.get(codigo) ?? []) {
        if (visitados.has(c.idconcepto)) continue;
        visitados.add(c.idconcepto);
        const v = c.versionVigente;
        const r = buscar(codigosUsados([v?.formula, v?.condicion, v?.formulaCantidad]), [...camino, c.codigo]);
        if (r) return r;
      }
    }
    return null;
  }
  return buscar(codigosUsados(textosNuevos), [propio.codigo]);
}
