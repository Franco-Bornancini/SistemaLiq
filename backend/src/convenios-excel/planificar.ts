import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import { clasificarVariable } from "../motor/variables";
import { parsearFormula, variablesDe } from "../motor";
import { planificarTramo } from "../services/vigencias";
import { ServiceError } from "../utils/errores";
import type {
  ModeloAplicacion, ModeloCategoria, ModeloConcepto, ModeloConvenio, ModeloConvenioDatos, ModeloEscala, ModeloParametroLegal, ModeloSindicato, ModeloVersion, Origen, Problema,
} from "./formato";

// Compara la planilla (modelo canónico) con el catálogo y decide, elemento por elemento, qué se crea, qué se corrige,
// qué ya está igual y qué NO se pisa (se informa). Es puro: el estado del catálogo llega ya leído y el resultado es una
// lista de ítems para la vista previa y de operaciones para aplicar. Mismas reglas que scripts/cargar-convenio-comercio.ts.

export type Accion = "CREAR" | "CORREGIR" | "IGUAL" | "DIFIERE";

export interface Cambio { campo: string; anterior: unknown; nuevo: unknown }

export interface ItemPlan {
  hoja: string;
  fila: number | null;
  elemento: string;
  accion: Accion;
  detalle: string;
  cambios?: Cambio[];
}

export type Operacion =
  | { tipo: "sindicato.crear"; datos: ModeloSindicato }
  | { tipo: "convenio.crear"; datos: ModeloConvenioDatos }
  | { tipo: "convenio.asignarSindicato"; sindicato: string }
  | { tipo: "categoria.crear"; datos: ModeloCategoria }
  | { tipo: "escala.crear"; datos: ModeloEscala }
  | { tipo: "concepto.crear"; codigo: string; nombre: string; activo: boolean; version: ModeloVersion }
  | { tipo: "concepto.editar"; codigo: string; nombre: string; activo: boolean }
  | { tipo: "version.crear"; concepto: string; version: ModeloVersion }
  | { tipo: "version.editar"; concepto: string; version: ModeloVersion }
  | { tipo: "aplicacion.crear"; datos: ModeloAplicacion }
  | { tipo: "aplicacion.editar"; datos: ModeloAplicacion }
  | { tipo: "legal.crear"; datos: ModeloParametroLegal };

export interface ItemConOperacion extends ItemPlan {
  operacion?: Operacion; // solo CREAR y CORREGIR
}

// --- Estado del catálogo (lo arma el servicio desde la base; los tests, a mano) -----------------------

export interface EstadoConvenio {
  id: number;
  datos: ModeloConvenioDatos;
  categorias: ModeloCategoria[];
  escalas: ModeloEscala[];
  conceptos: ModeloConcepto[];
  /** Incluye las aplicaciones de conceptos de sistema (concepto = código). */
  aplicaciones: ModeloAplicacion[];
}

export interface EstadoCatalogo {
  /** Por código en minúsculas. */
  sindicatos: Map<string, ModeloSindicato>;
  /** Códigos de conceptos de sistema. */
  sistema: ReadonlySet<string>;
  /** Por clave: todos sus tramos. */
  parametrosLegales: Map<string, ModeloParametroLegal[]>;
  convenio: EstadoConvenio | null;
}

export interface Plan {
  items: ItemConOperacion[];
  errores: Problema[];
}

// --- Utilidades ---------------------------------------------------------------------------------------

const eqNum = (a: string | null, b: string | null) => (a === null || b === null ? a === b : new Decimal(a).eq(new Decimal(b)));
const eqTxt = (a: string | null | undefined, b: string | null | undefined) => (a ?? null) === (b ?? null);
const txt = (v: unknown) => (v === null || v === undefined ? "(vacío)" : String(v));

function diffs(pares: [campo: string, a: unknown, b: unknown, eq?: (a: never, b: never) => boolean][]): Cambio[] {
  const res: Cambio[] = [];
  for (const [campo, a, b, eq] of pares) {
    const igual = eq ? (eq as (x: unknown, y: unknown) => boolean)(a, b) : (a ?? null) === (b ?? null);
    if (!igual) res.push({ campo, anterior: a ?? null, nuevo: b ?? null });
  }
  return res;
}

const textoBases = (b: ModeloVersion["bases"]) => [...b].sort((x, y) => x.base.localeCompare(y.base)).map((x) => (x.signo === -1 ? "-" : "") + x.base).join(";");
const textoParams = (p: ModeloAplicacion["parametros"]) => [...p].sort((x, y) => x.clave.localeCompare(y.clave)).map((x) => `${x.clave}[${x.tipo}]=${x.valor}`).join("; ");
const textoValores = (p: ModeloEscala["valores"]) => [...p].sort((x, y) => x.clave.localeCompare(y.clave)).map((x) => `${x.clave}[${x.tipo}]=${x.valor}`).join("; ");
const mismosParams = (a: ModeloAplicacion["parametros"], b: ModeloAplicacion["parametros"]) =>
  a.length === b.length && b.every((n) => a.some((e) => e.clave === n.clave && e.tipo === n.tipo && eqNum(e.valor, n.valor)));
const mismosValores = (a: ModeloEscala["valores"], b: ModeloEscala["valores"]) =>
  a.length === b.length && b.every((n) => a.some((e) => e.clave === n.clave && e.tipo === n.tipo && eqNum(e.valor, n.valor) && eqTxt(e.descripcion, n.descripcion)));

interface TramoPlan { desde: string; hasta: string | null; id: bigint }
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Aplica la regla de vigencias del catálogo (POST = tramo nuevo, cierra el anterior). Devuelve null si no entra. */
function entraTramo(trabajo: TramoPlan[], nuevo: { desde: string; hasta: string | null }): { cierra: string | null } | { conflicto: string } {
  try {
    const { cerrar } = planificarTramo(trabajo.map((t) => ({ id: t.id, vigenteDesde: D(t.desde), vigenteHasta: t.hasta ? D(t.hasta) : null })), { vigenteDesde: D(nuevo.desde), vigenteHasta: nuevo.hasta ? D(nuevo.hasta) : null });
    let cierra: string | null = null;
    if (cerrar) {
      const t = trabajo.find((x) => x.id === cerrar.id)!;
      cierra = `cierra el tramo que empieza el ${t.desde} al ${dia(cerrar.vigenteHasta)}`;
      t.hasta = dia(cerrar.vigenteHasta);
    }
    trabajo.push({ desde: nuevo.desde, hasta: nuevo.hasta, id: BigInt(trabajo.length + 1_000_000) });
    return { cierra };
  } catch (e) {
    if (e instanceof ServiceError) return { conflicto: e.message };
    throw e;
  }
}

const porDesde = <T extends { desde: string }>(xs: T[]) => [...xs].sort((a, b) => a.desde.localeCompare(b.desde));
const tramosDe = <T extends { desde: string; hasta: string | null }>(xs: T[]): TramoPlan[] => xs.map((x, i) => ({ desde: x.desde, hasta: x.hasta, id: BigInt(i + 1) }));
const ubic = (o: Origen | undefined, def: string) => ({ hoja: o?.hoja ?? def, fila: o?.fila ?? null });

// --- Plan ---------------------------------------------------------------------------------------------

export function planificarImportacion(m: ModeloConvenio, e: EstadoCatalogo): Plan {
  const items: ItemConOperacion[] = [];
  const errores: Problema[] = [];
  const add = (origen: Origen | undefined, hojaPorOmision: string, elemento: string, accion: Accion, detalle: string, extra: { cambios?: Cambio[]; operacion?: Operacion } = {}) =>
    items.push({ ...ubic(origen, hojaPorOmision), elemento, accion, detalle, ...extra });
  const diferido = (origen: Origen | undefined, hoja: string, elemento: string, motivo: string, cambios?: Cambio[]) => add(origen, hoja, elemento, "DIFIERE", `${motivo}. No se pisa.`, { cambios });

  const conv = e.convenio;

  // 1) Sindicato ------------------------------------------------------------------------------------------
  const codigoSind = m.sindicato?.codigo ?? m.convenio.sindicato;
  if (m.sindicato) {
    const hay = e.sindicatos.get(m.sindicato.codigo.toLowerCase());
    if (!hay) add(m.sindicato.origen, "Sindicato", `Sindicato ${m.sindicato.codigo}`, "CREAR", m.sindicato.nombre, { operacion: { tipo: "sindicato.crear", datos: m.sindicato } });
    else {
      const c = diffs([["nombre", hay.nombre, m.sindicato.nombre], ["sigla", hay.sigla, m.sindicato.sigla], ["cuit", hay.cuit, m.sindicato.cuit]]);
      if (c.length) diferido(m.sindicato.origen, "Sindicato", `Sindicato ${m.sindicato.codigo}`, "El sindicato ya existe y difiere (es compartido con otros convenios: se corrige desde Catálogos generales)", c);
      else add(m.sindicato.origen, "Sindicato", `Sindicato ${m.sindicato.codigo}`, "IGUAL", "Ya cargado");
    }
  } else if (m.convenio.sindicato && !e.sindicatos.has(m.convenio.sindicato.toLowerCase())) {
    errores.push({ hoja: "Convenio", fila: m.convenio.origen?.fila ?? null, columna: "sindicato", codigo: "REFERENCIA_INEXISTENTE", mensaje: `sindicato: "${m.convenio.sindicato}" no existe en el catálogo general y la hoja Sindicato está vacía` });
  }

  // 2) Convenio -------------------------------------------------------------------------------------------
  const nombreConv = `Convenio ${m.convenio.codigo}`;
  if (!conv) add(m.convenio.origen, "Convenio", nombreConv, "CREAR", m.convenio.nombre, { operacion: { tipo: "convenio.crear", datos: m.convenio } });
  else {
    const c = diffs([
      ["nombre", conv.datos.nombre, m.convenio.nombre],
      ["rubro", conv.datos.rubro, m.convenio.rubro],
      ["activo", conv.datos.activo, m.convenio.activo],
      ["sindicato", conv.datos.sindicato, m.convenio.sindicato, (a, b) => !b || String(a ?? "").toLowerCase() === String(b).toLowerCase()],
    ]);
    const completaSindicato = !conv.datos.sindicato && !!m.convenio.sindicato;
    const otros = c.filter((x) => !(x.campo === "sindicato" && completaSindicato));
    if (completaSindicato) add(m.convenio.origen, "Convenio", nombreConv, "CORREGIR", `El convenio no tenía sindicato: se le asigna ${m.convenio.sindicato}`, { cambios: [{ campo: "sindicato", anterior: null, nuevo: m.convenio.sindicato }], operacion: { tipo: "convenio.asignarSindicato", sindicato: m.convenio.sindicato! } });
    if (otros.length) diferido(m.convenio.origen, "Convenio", nombreConv, "El convenio ya existe y difiere", otros);
    else if (!completaSindicato) add(m.convenio.origen, "Convenio", nombreConv, "IGUAL", `Ya cargado (id ${conv.id})`);
  }

  // 3) Categorías -----------------------------------------------------------------------------------------
  for (const c of m.categorias) {
    const hay = conv?.categorias.find((x) => x.codigo === c.codigo);
    const nombre = `Categoría ${c.codigo}`;
    if (!hay) add(c.origen, "Categorias", nombre, "CREAR", c.nombre, { operacion: { tipo: "categoria.crear", datos: c } });
    else {
      const cambios = diffs([["nombre", hay.nombre, c.nombre], ["orden", hay.orden, c.orden], ["activa", hay.activa, c.activa]]);
      if (cambios.length) diferido(c.origen, "Categorias", nombre, "La categoría ya existe y difiere", cambios);
      else add(c.origen, "Categorias", nombre, "IGUAL", "Ya cargada");
    }
  }

  // 4) Escalas ---------------------------------------------------------------------------------------------
  const categoriasEscalas = [...new Set(m.escalas.map((x) => x.categoria))];
  for (const cat of categoriasEscalas) {
    const existentes = (conv?.escalas ?? []).filter((x) => x.categoria === cat);
    const trabajo = tramosDe(existentes);
    for (const esc of porDesde(m.escalas.filter((x) => x.categoria === cat))) {
      const nombre = `Escala ${cat} desde ${esc.desde}`;
      const hay = existentes.find((x) => x.desde === esc.desde);
      if (hay) {
        const cambios = diffs([
          ["basico", hay.basico, esc.basico, eqNum],
          ["vigente_hasta", hay.hasta, esc.hasta],
          ["tipo_valor", hay.tipoValor, esc.tipoValor],
          ["fuente", hay.fuente, esc.fuente],
          ["adicionales", textoValores(hay.valores), textoValores(esc.valores), (a, b) => mismosValores(hay.valores, esc.valores) || a === b],
        ]);
        if (cambios.length) diferido(esc.origen, "Escalas", nombre, "El tramo de escala ya está cargado y difiere (para cambiar un valor, corregilo en pantalla o cargá un tramo nuevo con otra fecha)", cambios);
        else add(esc.origen, "Escalas", nombre, "IGUAL", `Básico ${esc.basico}`);
        continue;
      }
      const r = entraTramo(trabajo, esc);
      if ("conflicto" in r) diferido(esc.origen, "Escalas", nombre, `No se crea: ${r.conflicto}`);
      else add(esc.origen, "Escalas", nombre, "CREAR", `Básico ${esc.basico}${esc.hasta ? ` hasta ${esc.hasta}` : " (sin fin)"}${esc.valores.length ? `, ${esc.valores.length} adicional(es)` : ""}${r.cierra ? `; ${r.cierra}` : ""}`, { operacion: { tipo: "escala.crear", datos: esc } });
    }
  }

  // 5) Conceptos y sus versiones --------------------------------------------------------------------------------
  for (const c of m.conceptos) {
    const hay = conv?.conceptos.find((x) => x.codigo === c.codigo);
    const nombre = `Concepto ${c.codigo}`;
    const versiones = porDesde(c.versiones);
    if (!hay) {
      const primera = versiones[0];
      add(c.origen, "Conceptos", nombre, "CREAR", `${c.nombre}${c.activo ? "" : " [inactivo]"}: ${primera.tipo}, fórmula ${primera.formula}${primera.condicion ? ` (si ${primera.condicion})` : ""}`, { operacion: { tipo: "concepto.crear", codigo: c.codigo, nombre: c.nombre, activo: c.activo, version: primera } });
      for (const v of versiones.slice(1)) add(v.origen, "Conceptos", `${nombre} desde ${v.desde}`, "CREAR", `Versión desde ${v.desde}: fórmula ${v.formula}`, { operacion: { tipo: "version.crear", concepto: c.codigo, version: v } });
      continue;
    }
    const cambiosC = diffs([["nombre", hay.nombre, c.nombre], ["activo", hay.activo, c.activo]]);
    if (cambiosC.length) add(c.origen, "Conceptos", nombre, "CORREGIR", "Nombre o estado del concepto difieren", { cambios: cambiosC, operacion: { tipo: "concepto.editar", codigo: c.codigo, nombre: c.nombre, activo: c.activo } });
    const trabajo = tramosDe(hay.versiones);
    for (const v of versiones) {
      const etiqueta = `${nombre} desde ${v.desde}`;
      const previa = hay.versiones.find((x) => x.desde === v.desde);
      if (previa) {
        const cambios = diffs([
          ["vigente_hasta", previa.hasta, v.hasta], ["tipo", previa.tipo, v.tipo], ["formula", previa.formula, v.formula], ["cantidad", previa.cantidad, v.cantidad],
          ["condicion", previa.condicion, v.condicion], ["orden", previa.orden, v.orden], ["imprime_recibo", previa.imprime, v.imprime], ["redondeo", previa.redondeo, v.redondeo],
          ["decimales", previa.decimales, v.decimales], ["bases", textoBases(previa.bases), textoBases(v.bases)], ["observaciones", previa.observaciones, v.observaciones],
        ]);
        if (cambios.length) add(v.origen, "Conceptos", etiqueta, "CORREGIR", `La versión difiere de lo cargado: ${cambios.map((x) => x.campo).join(", ")}`, { cambios, operacion: { tipo: "version.editar", concepto: c.codigo, version: v } });
        else add(v.origen, "Conceptos", etiqueta, "IGUAL", "Ya cargada");
        continue;
      }
      const r = entraTramo(trabajo, { desde: v.desde, hasta: v.hasta });
      if ("conflicto" in r) diferido(v.origen, "Conceptos", etiqueta, `No se crea: ${r.conflicto}`);
      else add(v.origen, "Conceptos", etiqueta, "CREAR", `Versión desde ${v.desde}: fórmula ${v.formula}${r.cierra ? `; ${r.cierra}` : ""}`, { operacion: { tipo: "version.crear", concepto: c.codigo, version: v } });
    }
  }

  // 6) Aplicación al convenio y parámetros --------------------------------------------------------------------------
  for (const codigo of [...new Set(m.aplicaciones.map((a) => a.concepto))]) {
    const existentes = (conv?.aplicaciones ?? []).filter((x) => x.concepto === codigo);
    const trabajo = tramosDe(existentes);
    for (const ap of porDesde(m.aplicaciones.filter((a) => a.concepto === codigo))) {
      const etiqueta = `Aplica ${codigo} al convenio desde ${ap.desde}`;
      const textoPar = ap.parametros.length ? ap.parametros.map((p) => `param.${p.clave}=${p.valor}`).join(", ") : "sin parámetros";
      const hay = existentes.find((x) => x.desde === ap.desde);
      if (hay) {
        const cambios = diffs([["vigente_hasta", hay.hasta, ap.hasta], ["parametros", textoParams(hay.parametros), textoParams(ap.parametros), () => mismosParams(hay.parametros, ap.parametros)]]);
        if (cambios.length) add(ap.origen, "Aplicacion", etiqueta, "CORREGIR", `Fin o parámetros difieren: ${textoPar}`, { cambios, operacion: { tipo: "aplicacion.editar", datos: ap } });
        else add(ap.origen, "Aplicacion", etiqueta, "IGUAL", textoPar);
        continue;
      }
      const r = entraTramo(trabajo, ap);
      if ("conflicto" in r) diferido(ap.origen, "Aplicacion", etiqueta, `No se crea: ${r.conflicto}`);
      else add(ap.origen, "Aplicacion", etiqueta, "CREAR", `${textoPar}${r.cierra ? `; ${r.cierra}` : ""}`, { operacion: { tipo: "aplicacion.crear", datos: ap } });
    }
  }

  // 7) Parámetros legales (globales: se crean tramos nuevos; si ya existe el tramo y difiere, no se pisa) -------------------
  for (const clave of [...new Set(m.parametrosLegales.map((p) => p.clave))]) {
    const existentes = e.parametrosLegales.get(clave) ?? [];
    const trabajo = tramosDe(existentes);
    for (const p of porDesde(m.parametrosLegales.filter((x) => x.clave === clave))) {
      const etiqueta = `Parámetro legal ${clave} desde ${p.desde}`;
      const hay = existentes.find((x) => x.desde === p.desde);
      if (hay) {
        const cambios = diffs([
          ["tipo", hay.tipo, p.tipo], ["valor", hay.valor, p.valor, (a, b) => (p.tipo === "TEXTO" ? a === b : eqNum(a as string, b as string))],
          ["vigente_hasta", hay.hasta, p.hasta], ["descripcion", hay.descripcion, p.descripcion], ["fuente", hay.fuente, p.fuente],
        ]);
        if (cambios.length) diferido(p.origen, "Parametros legales", etiqueta, "El parámetro legal es global (lo usan todos los convenios y empresas) y ya está cargado distinto: se corrige desde Parámetros legales", cambios);
        else add(p.origen, "Parametros legales", etiqueta, "IGUAL", `${p.valor}`);
        continue;
      }
      const r = entraTramo(trabajo, p);
      if ("conflicto" in r) diferido(p.origen, "Parametros legales", etiqueta, `No se crea: ${r.conflicto}`);
      else add(p.origen, "Parametros legales", etiqueta, "CREAR", `${p.valor}${r.cierra ? `; ${r.cierra}` : ""}`, { operacion: { tipo: "legal.crear", datos: p } });
    }
  }

  return { items, errores };
}

export function resumirPlan(items: ItemPlan[]) {
  const n = (a: Accion) => items.filter((i) => i.accion === a).length;
  return { crear: n("CREAR"), corregir: n("CORREGIR"), igual: n("IGUAL"), difiere: n("DIFIERE") };
}

/** Huella de lo que se muestra: archivo + plan (sin operaciones internas). Si el catálogo cambia, cambia. */
export function huellaDelPlan(sha256Archivo: string, items: ItemPlan[]): string {
  const canon = items.map((i) => [i.hoja, i.fila, i.elemento, i.accion, i.detalle, i.cambios ?? null]);
  return createHash("sha256").update(sha256Archivo).update("\n").update(JSON.stringify(canon)).digest("hex");
}

export const sinOperaciones = (items: ItemConOperacion[]): ItemPlan[] => items.map(({ operacion: _o, ...i }) => i);

// --- Del catálogo a la planilla ---------------------------------------------------------------------------------

/** Claves `legal.<clave>` que usan las fórmulas del convenio. */
function clavesLegalesUsadas(c: EstadoConvenio): Set<string> {
  const claves = new Set<string>();
  for (const concepto of c.conceptos) {
    for (const v of concepto.versiones) {
      for (const f of [v.formula, v.cantidad, v.condicion]) {
        if (!f?.trim()) continue;
        try {
          for (const nombre of variablesDe(parsearFormula(f))) {
            const cl = clasificarVariable(nombre);
            if (cl?.tipo === "legal") claves.add(cl.clave);
          }
        } catch {
          /* una fórmula vieja cargada a mano no impide exportar el resto */
        }
      }
    }
  }
  return claves;
}

/** El convenio del catálogo expresado como modelo de planilla (con los parámetros legales que usan sus fórmulas, o todos). */
export function modeloDesdeEstado(e: EstadoCatalogo, opciones: { legales?: "usados" | "todos" } = {}): ModeloConvenio | null {
  const c = e.convenio;
  if (!c) return null;
  // Los parámetros legales son globales y no están ligados a un convenio: por omisión se exportan los que usan sus fórmulas.
  const claves = opciones.legales === "todos" ? [...e.parametrosLegales.keys()] : [...clavesLegalesUsadas(c)];
  const legales = claves.flatMap((k) => e.parametrosLegales.get(k) ?? []);
  return {
    sindicato: c.datos.sindicato ? (e.sindicatos.get(c.datos.sindicato.toLowerCase()) ?? null) : null,
    convenio: c.datos,
    categorias: c.categorias,
    escalas: c.escalas,
    conceptos: c.conceptos,
    aplicaciones: c.aplicaciones,
    parametrosLegales: legales,
  };
}
