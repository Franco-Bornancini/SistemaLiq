import { ErrorMotor } from "./errores";

export interface NodoOrden {
  codigo: string;
  ordenCalculo: number;
  dependencias: Set<string>; // códigos
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orden topológico (Kahn). Dentro de lo que ya se puede calcular, desempata
 * por ordenCalculo y después por código, para que el resultado sea
 * determinista. Ante un ciclo lanza CICLO_DEPENDENCIAS con el camino.
 * Las dependencias hacia códigos que no están en la lista deben filtrarse
 * antes de llamar.
 */
export function ordenTopologico(nodos: NodoOrden[]): string[] {
  const porCodigo = new Map(nodos.map((n) => [n.codigo, n]));
  const pendientes = new Map<string, Set<string>>();
  for (const n of nodos) pendientes.set(n.codigo, new Set(n.dependencias));

  const orden: string[] = [];
  while (pendientes.size > 0) {
    const listos = [...pendientes.entries()].filter(([, deps]) => deps.size === 0).map(([c]) => c);
    if (listos.length === 0) throw errorCiclo(pendientes);
    listos.sort((a, b) => porCodigo.get(a)!.ordenCalculo - porCodigo.get(b)!.ordenCalculo || cmp(a, b));
    // Se toma de a uno: así el desempate por ordenCalculo se respeta aunque
    // al sacar un concepto aparezcan otros con menor ordenCalculo.
    const c = listos[0];
    orden.push(c);
    pendientes.delete(c);
    for (const deps of pendientes.values()) deps.delete(c);
  }
  return orden;
}

function errorCiclo(pendientes: Map<string, Set<string>>): ErrorMotor {
  // Todos los que quedan tienen al menos una dependencia que también queda:
  // seguir esa cadena termina en un ciclo.
  const inicio = [...pendientes.keys()].sort(cmp)[0];
  const camino: string[] = [];
  let actual = inicio;
  while (!camino.includes(actual)) {
    camino.push(actual);
    actual = [...pendientes.get(actual)!].sort(cmp)[0];
  }
  const ciclo = [...camino.slice(camino.indexOf(actual)), actual];
  return new ErrorMotor(
    "CICLO_DEPENDENCIAS",
    `Ciclo de dependencias entre conceptos: ${ciclo.join(" -> ")} (cada uno usa el resultado del siguiente)`,
    { ciclo },
  );
}
