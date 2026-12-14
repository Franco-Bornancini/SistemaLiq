import { Decimal, aTexto } from "../motor";

// Costo laboral de un legajo liquidado: la "composición salarial" y el "costo total empleador"
// del recibo de referencia (docs/liquidacion-comercio-diseno.md, sección 1).
//
// Módulo puro: recibe filas ya congeladas (totales e ítems) y devuelve la apertura. No lee la base.
//
// AGRUPACIÓN (sin código de concepto en el programa). Cada ítem de tipo APORTE, DESCUENTO o
// CONTRIBUCION se asigna a un grupo de costo por, en este orden:
//   1. la etiqueta `costo:CLAVE` declarada en las observaciones de la versión del concepto;
//   2. el mapa configurable código → clave (`MAPA_CODIGO_A_GRUPO`, vacío por defecto; también se puede
//      pasar uno por llamada);
//   3. si no hay ninguna: `OTROS_CCT` (contribución) u `OTROS_TRABAJADOR` (aporte o descuento).
// Un concepto nuevo se clasifica escribiendo `costo:SIPA` (etc.) en sus observaciones. Nunca queda fuera
// del total: sin etiqueta cae en "otros", y la suma de los grupos siempre cierra con los totales.

export const GRUPOS_COSTO = [
  { clave: "SIPA", etiqueta: "Seguridad social (SIPA)" },
  { clave: "SINDICAL", etiqueta: "Costo sindical" },
  { clave: "OBRA_SOCIAL", etiqueta: "Obra social" },
  { clave: "INSSJP", etiqueta: "INSSJP (Ley 19.032)" },
  { clave: "ART", etiqueta: "ART + FFEP" },
  { clave: "FAL", etiqueta: "FAL (Fondo de Asistencia Laboral)" },
  { clave: "SCVO", etiqueta: "Seguro de Vida Obligatorio" },
  { clave: "OTROS_CCT", etiqueta: "Otros del convenio" },
  { clave: "OTROS_TRABAJADOR", etiqueta: "Otros aportes y descuentos del trabajador" },
] as const;

export type ClaveGrupoCosto = (typeof GRUPOS_COSTO)[number]["clave"];
const CLAVES = new Set<string>(GRUPOS_COSTO.map((g) => g.clave));

/** Mapa configurable código de concepto → clave de grupo. Vacío: la fuente de verdad es la etiqueta del concepto. */
export const MAPA_CODIGO_A_GRUPO: Record<string, ClaveGrupoCosto> = {};

const ETIQUETA_OBSERVACIONES = /(?:^|[\s\[(;,])costo:([A-Za-z_]+)/;

/** Clave declarada en las observaciones (`costo:SIPA`), o null si no hay o no existe. */
export function claveDeObservaciones(observaciones: string | null | undefined): ClaveGrupoCosto | null {
  const m = ETIQUETA_OBSERVACIONES.exec(observaciones ?? "");
  const clave = m?.[1].toUpperCase();
  return clave && CLAVES.has(clave) ? (clave as ClaveGrupoCosto) : null;
}

export interface ItemCosto {
  codigo: string;
  descripcion: string;
  tipo: string;
  importe: string;
  /** Observaciones de la versión del concepto (donde puede venir la etiqueta `costo:`). */
  observaciones?: string | null;
}

export interface TotalesCostoEntrada {
  totalRemunerativo: string;
  totalNoRemunerativo: string;
  totalDescuentos: string;
  neto: string;
  totalContribuciones: string;
}

export function grupoDeItem(item: Pick<ItemCosto, "codigo" | "tipo" | "observaciones">, mapa: Record<string, string> = MAPA_CODIGO_A_GRUPO): ClaveGrupoCosto {
  const declarada = claveDeObservaciones(item.observaciones);
  if (declarada) return declarada;
  const delMapa = mapa[item.codigo]?.toUpperCase();
  if (delMapa && CLAVES.has(delMapa)) return delMapa as ClaveGrupoCosto;
  return item.tipo === "CONTRIBUCION" ? "OTROS_CCT" : "OTROS_TRABAJADOR";
}

export interface CostoLegajo {
  remunerativo: string;
  noRemunerativo: string;
  bruto: string;
  /** Aportes y descuentos del trabajador (lo que se descuenta del bruto). */
  descuentos: string;
  neto: string;
  contribuciones: string;
  costoTotal: string;
  grupos: Array<{ clave: string; etiqueta: string; trabajador: string; empleador: string; total: string }>;
  detalle: Array<{ codigo: string; descripcion: string; tipo: string; lado: "TRABAJADOR" | "EMPLEADOR"; grupo: string; importe: string }>;
  /** Diferencias entre la suma de ítems y los totales congelados (deberían ser "0"); si no, hay un dato inconsistente. */
  diferencias: { descuentos: string; contribuciones: string };
}

const cero = () => new Decimal(0);

export function armarCostoLegajo(totales: TotalesCostoEntrada, items: ItemCosto[], mapa?: Record<string, string>): CostoLegajo {
  const rem = new Decimal(totales.totalRemunerativo);
  const nr = new Decimal(totales.totalNoRemunerativo);
  const contrib = new Decimal(totales.totalContribuciones);
  const bruto = rem.plus(nr);

  const acum = new Map<string, { trabajador: Decimal; empleador: Decimal }>(GRUPOS_COSTO.map((g) => [g.clave, { trabajador: cero(), empleador: cero() }]));
  const detalle: CostoLegajo["detalle"] = [];
  let sumaDesc = cero();
  let sumaContrib = cero();
  for (const it of items) {
    if (it.tipo !== "APORTE" && it.tipo !== "DESCUENTO" && it.tipo !== "CONTRIBUCION") continue;
    const importe = new Decimal(it.importe);
    const grupo = grupoDeItem(it, mapa);
    const lado = it.tipo === "CONTRIBUCION" ? "EMPLEADOR" : "TRABAJADOR";
    const a = acum.get(grupo)!;
    if (lado === "EMPLEADOR") { a.empleador = a.empleador.plus(importe); sumaContrib = sumaContrib.plus(importe); }
    else { a.trabajador = a.trabajador.plus(importe); sumaDesc = sumaDesc.plus(importe); }
    detalle.push({ codigo: it.codigo, descripcion: it.descripcion, tipo: it.tipo, lado, grupo, importe: aTexto(importe) });
  }

  return {
    remunerativo: aTexto(rem),
    noRemunerativo: aTexto(nr),
    bruto: aTexto(bruto),
    descuentos: aTexto(new Decimal(totales.totalDescuentos)),
    neto: aTexto(new Decimal(totales.neto)),
    contribuciones: aTexto(contrib),
    costoTotal: aTexto(bruto.plus(contrib)),
    grupos: GRUPOS_COSTO.map((g) => {
      const a = acum.get(g.clave)!;
      return { clave: g.clave, etiqueta: g.etiqueta, trabajador: aTexto(a.trabajador), empleador: aTexto(a.empleador), total: aTexto(a.trabajador.plus(a.empleador)) };
    }).filter((g) => g.total !== "0"),
    detalle,
    diferencias: { descuentos: aTexto(new Decimal(totales.totalDescuentos).minus(sumaDesc)), contribuciones: aTexto(contrib.minus(sumaContrib)) },
  };
}

type Suma = Pick<CostoLegajo, "remunerativo" | "noRemunerativo" | "bruto" | "descuentos" | "neto" | "contribuciones" | "costoTotal">;

/** Suma varios costos de legajo (el de una liquidación entera). */
export function sumarCostos(costos: CostoLegajo[]): Suma & { grupos: CostoLegajo["grupos"] } {
  const campos: Array<keyof Suma> = ["remunerativo", "noRemunerativo", "bruto", "descuentos", "neto", "contribuciones", "costoTotal"];
  const tot = Object.fromEntries(campos.map((c) => [c, cero()])) as Record<keyof Suma, Decimal>;
  const grupos = new Map<string, { etiqueta: string; trabajador: Decimal; empleador: Decimal }>();
  for (const c of costos) {
    for (const k of campos) tot[k] = tot[k].plus(c[k]);
    for (const g of c.grupos) {
      const a = grupos.get(g.clave) ?? { etiqueta: g.etiqueta, trabajador: cero(), empleador: cero() };
      a.trabajador = a.trabajador.plus(g.trabajador);
      a.empleador = a.empleador.plus(g.empleador);
      grupos.set(g.clave, a);
    }
  }
  return {
    ...(Object.fromEntries(campos.map((k) => [k, aTexto(tot[k])])) as Suma),
    grupos: GRUPOS_COSTO.filter((g) => grupos.has(g.clave)).map((g) => {
      const a = grupos.get(g.clave)!;
      return { clave: g.clave, etiqueta: a.etiqueta, trabajador: aTexto(a.trabajador), empleador: aTexto(a.empleador), total: aTexto(a.trabajador.plus(a.empleador)) };
    }),
  };
}
