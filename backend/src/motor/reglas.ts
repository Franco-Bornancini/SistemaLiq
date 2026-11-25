// Resolución de reglas vigentes a una fecha, sobre datos ya cargados.
// Función pura: el que llama (S5) hace las consultas y le pasa las filas.
// Las fechas son strings YYYY-MM-DD (se comparan como texto, sin zonas horarias).
import { jsonCanonico, sha256Hex } from "./canonico";
import type { ModoRedondeo } from "./decimal";
import { ErrorMotor } from "./errores";
import { parsearFormula, variablesDe } from "./formula/parser";
import type { ConceptoRegla, EscalaRegla, ReglasCalculo, TipoConcepto } from "./tipos";
import { clasificarVariable } from "./variables";

/** Versión del código del motor; se guarda en liquidaciones.version_motor. */
export const VERSION_MOTOR = "1.0.0";

// --- Filas cargadas (formas simples; los BigInt van como string) ---

export interface ParametroDato { clave: string; valor: string }

export interface VersionConceptoDato {
  idconceptoversion: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  descripcion: string;
  tipo: TipoConcepto;
  formula: string | null;
  formulaCantidad: string | null;
  condicion: string | null;
  ordenCalculo: number;
  imprimeRecibo: boolean;
  modoRedondeo: ModoRedondeo;
  decimalesRedondeo: number;
  bases: { base: string; signo: number }[];
  /** idconcepto de los conceptos que declara como dependencia. */
  dependencias: string[];
}

export interface ConceptoDato {
  idconcepto: string;
  alcance: "SISTEMA" | "CONVENIO" | "EMPRESA";
  idconvenio: number | null;
  idempresa: number | null;
  codigo: string;
  activo: boolean;
  versiones: VersionConceptoDato[];
}

export interface ConvenioConceptoDato {
  idconvenio: number;
  idconcepto: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  parametros: ParametroDato[];
}

export interface EmpresaConceptoDato {
  idempresa: number;
  idconcepto: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  activo: boolean;
  formula: string | null;
  descripcion: string | null;
  parametros: ParametroDato[];
}

export interface ParametroLegalDato { clave: string; vigenteDesde: string; vigenteHasta: string | null; valor: string }

export interface EscalaDato {
  idescala?: string | null;
  idcategoria: number;
  vigenteDesde: string;
  vigenteHasta: string | null;
  basico: string;
  valores: ParametroDato[];
}

export interface DatosReglas {
  conceptos: ConceptoDato[];
  convenioConceptos: ConvenioConceptoDato[];
  empresaConceptos: EmpresaConceptoDato[];
  parametrosLegales: ParametroLegalDato[];
  escalas: EscalaDato[];
}

export interface ContextoReglas {
  fechaReglas: string;
  idempresa: number;
  idconvenio: number;
  idcategoria: number;
}

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function vigentes<T extends { vigenteDesde: string; vigenteHasta: string | null }>(filas: T[], fecha: string): T[] {
  return filas.filter((f) => f.vigenteDesde <= fecha && (f.vigenteHasta === null || f.vigenteHasta >= fecha));
}

function unico<T>(filas: T[], que: string): T | null {
  if (filas.length > 1) throw new ErrorMotor("REGLAS_AMBIGUAS", `hay ${filas.length} filas vigentes para ${que} (las vigencias no pueden superponerse)`, { que });
  return filas[0] ?? null;
}

/**
 * Precedencia de docs/modelo-de-datos.md 4.4:
 * 1. Entran los conceptos de alcance CONVENIO del convenio del legajo, los de
 *    convenio_conceptos vigentes y los de alcance EMPRESA de la empresa.
 * 2. empresa_conceptos vigente: activo=false lo saca, formula reemplaza la
 *    fórmula y sus parámetros pisan los del convenio.
 * 3. Se toma la concepto_versiones vigente a fechaReglas (sin versión vigente,
 *    el concepto no aplica).
 * 4. param.* sale de convenio/empresa, legal.* de parametros_legales y
 *    escala.* de la escala vigente de la categoría.
 */
export function resolverReglas(datos: DatosReglas, ctx: ContextoReglas): ReglasCalculo {
  if (!RE_FECHA.test(ctx.fechaReglas)) throw new ErrorMotor("REGLAS_INVALIDAS", `fechaReglas debe ser YYYY-MM-DD (llegó "${ctx.fechaReglas}")`);
  const f = ctx.fechaReglas;
  const porId = new Map(datos.conceptos.map((c) => [c.idconcepto, c]));

  const delConvenio = vigentes(datos.convenioConceptos.filter((cc) => cc.idconvenio === ctx.idconvenio), f);
  const candidatos = new Map<string, ConceptoDato>();
  for (const c of datos.conceptos) {
    if (!c.activo) continue;
    if (c.alcance === "CONVENIO" && c.idconvenio === ctx.idconvenio) candidatos.set(c.idconcepto, c);
    if (c.alcance === "EMPRESA" && c.idempresa === ctx.idempresa) candidatos.set(c.idconcepto, c);
  }
  for (const cc of delConvenio) {
    const c = porId.get(cc.idconcepto);
    if (!c) throw new ErrorMotor("REGLAS_INVALIDAS", `convenio_conceptos apunta al concepto ${cc.idconcepto}, que no está en los datos cargados`);
    if (!c.activo) continue;
    // Un concepto de otro convenio u otra empresa nunca entra.
    if (c.alcance === "CONVENIO" && c.idconvenio !== ctx.idconvenio) continue;
    if (c.alcance === "EMPRESA" && c.idempresa !== ctx.idempresa) continue;
    candidatos.set(c.idconcepto, c);
  }

  const conceptos: ConceptoRegla[] = [];
  const legalesUsadas = new Set<string>();
  for (const c of candidatos.values()) {
    const emp = unico(vigentes(datos.empresaConceptos.filter((e) => e.idempresa === ctx.idempresa && e.idconcepto === c.idconcepto), f), `la sobrescritura de empresa del concepto ${c.codigo}`);
    if (emp && !emp.activo) continue;
    const v = unico(vigentes(c.versiones, f), `la versión del concepto ${c.codigo}`);
    if (!v) continue;
    const conv = unico(delConvenio.filter((cc) => cc.idconcepto === c.idconcepto), `el concepto ${c.codigo} en el convenio`);

    const parametros: Record<string, string> = {};
    for (const p of conv?.parametros ?? []) parametros[p.clave] = p.valor;
    for (const p of emp?.parametros ?? []) parametros[p.clave] = p.valor;

    const regla: ConceptoRegla = {
      idconcepto: c.idconcepto,
      idconceptoversion: v.idconceptoversion,
      codigo: c.codigo,
      descripcion: emp?.descripcion ?? v.descripcion,
      tipo: v.tipo,
      formula: emp?.formula ?? v.formula,
      formulaCantidad: v.formulaCantidad,
      condicion: v.condicion,
      ordenCalculo: v.ordenCalculo,
      imprimeRecibo: v.imprimeRecibo,
      modoRedondeo: v.modoRedondeo,
      decimalesRedondeo: v.decimalesRedondeo,
      bases: v.bases.map((b) => ({ base: b.base, signo: b.signo })),
      dependencias: v.dependencias.map((id) => porId.get(id)?.codigo).filter((x): x is string => !!x),
      parametros,
    };
    conceptos.push(regla);

    // Parámetros legales que usa de verdad (para que el snapshot lleve solo esos).
    for (const src of [regla.formula, regla.formulaCantidad, regla.condicion]) {
      if (!src) continue;
      for (const nombre of variablesDe(parsearFormula(src))) {
        const cl = clasificarVariable(nombre);
        if (cl?.tipo === "legal") legalesUsadas.add(cl.clave);
      }
    }
  }
  conceptos.sort((a, b) => a.ordenCalculo - b.ordenCalculo || (a.codigo < b.codigo ? -1 : 1));

  const parametrosLegales: Record<string, string> = {};
  for (const clave of [...legalesUsadas].sort()) {
    const p = unico(vigentes(datos.parametrosLegales.filter((x) => x.clave === clave), f), `el parámetro legal ${clave}`);
    if (p) parametrosLegales[clave] = p.valor; // si falta, calcularLegajo lo informa con el nombre y la fecha
  }

  const esc = unico(vigentes(datos.escalas.filter((e) => e.idcategoria === ctx.idcategoria), f), `la escala de la categoría ${ctx.idcategoria}`);
  const escala: EscalaRegla | null = esc
    ? { idcategoria: esc.idcategoria, idescala: esc.idescala ?? null, basico: esc.basico, valores: Object.fromEntries(esc.valores.map((p) => [p.clave, p.valor])) }
    : null;

  return { fechaReglas: f, conceptos, parametrosLegales, escala };
}

// ---------------------------------------------------------------------------
// Snapshot y hash
// ---------------------------------------------------------------------------

export interface ReglasSnapshot {
  esquema: 1;
  fechaReglas: string;
  conceptos: ConceptoRegla[];
  parametrosLegales: Record<string, string>;
  escalas: EscalaRegla[];
}

/**
 * Une las reglas de todos los legajos de una liquidación en un solo snapshot
 * (sin repetidos, ordenado). Es lo que se guarda en liquidaciones.reglas_snapshot.
 */
export function armarSnapshot(reglasPorLegajo: ReglasCalculo[]): ReglasSnapshot {
  if (reglasPorLegajo.length === 0) throw new ErrorMotor("REGLAS_INVALIDAS", "no hay reglas para armar el snapshot");
  const fechaReglas = reglasPorLegajo[0].fechaReglas;
  const conceptos = new Map<string, ConceptoRegla>();
  const escalas = new Map<string, EscalaRegla>();
  const legales: Record<string, string> = {};

  for (const r of reglasPorLegajo) {
    if (r.fechaReglas !== fechaReglas) throw new ErrorMotor("REGLAS_INVALIDAS", `las reglas de la liquidación tienen fechas distintas (${fechaReglas} y ${r.fechaReglas})`);
    for (const c of r.conceptos) {
      const norm: ConceptoRegla = {
        ...c,
        idconcepto: c.idconcepto ?? null,
        idconceptoversion: c.idconceptoversion ?? null,
        formulaCantidad: c.formulaCantidad ?? null,
        condicion: c.condicion ?? null,
        bases: [...c.bases].sort((a, b) => (a.base < b.base ? -1 : 1)),
        dependencias: [...c.dependencias].sort(),
      };
      conceptos.set(jsonCanonico(norm), norm);
    }
    for (const [k, v] of Object.entries(r.parametrosLegales)) {
      if (k in legales && legales[k] !== v) throw new ErrorMotor("REGLAS_AMBIGUAS", `el parámetro legal ${k} tiene dos valores distintos a la misma fecha (${legales[k]} y ${v})`);
      legales[k] = v;
    }
    if (r.escala) escalas.set(jsonCanonico(r.escala), r.escala);
  }

  return {
    esquema: 1,
    fechaReglas,
    conceptos: [...conceptos.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, c]) => c)
      .sort((a, b) => (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0) || String(a.idconceptoversion).localeCompare(String(b.idconceptoversion))),
    parametrosLegales: Object.fromEntries(Object.entries(legales).sort((a, b) => (a[0] < b[0] ? -1 : 1))),
    escalas: [...escalas.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, e]) => e),
  };
}

/** SHA-256 (hex) del JSON canónico del snapshot: claves ordenadas, sin espacios. */
export function hashReglas(snapshot: unknown): string {
  return sha256Hex(jsonCanonico(snapshot));
}
