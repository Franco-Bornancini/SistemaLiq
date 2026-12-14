// Herramientas de LECTURA de la fase F1: explicar fórmulas, escalas y parámetros, resumen de la empresa, diagnóstico
// de liquidaciones y legajos, y guía paso a paso. Siguen la misma regla que las de F0: lista cerrada, sin SQL libre, con
// la empresa activa, y cada una valida módulo + permiso como la ruta equivalente (si falta uno no se ejecuta nada).
// Devuelven listas blancas de campos (sin nombres de personas, DNI, CUIL ni CBU). Los enlaces los arma el servidor
// (rutas.ts) y solo salen si la persona puede abrir esa pantalla. Ninguna escribe.
import { z } from "zod";
import { clasificarVariable, FUNCIONES } from "../motor/variables";
import { capacidadesDe, MENSAJE_SOLO_LECTURA } from "./capacidades";
import { buscarEnAyudas, buscarEnManual, buscarGuias, type Conocimiento } from "./conocimiento";
import { fechaTexto, idComoTexto, type ContextoUsuario, type Enlace, type FuentesDatos, type Herramienta } from "./herramientasTipos";
import { enlaceA, PANTALLAS_ENLAZABLES, puedeAbrirRuta, type ClavePantalla } from "./rutas";
import { solucionDeError } from "./soluciones";

// Los datos de los servicios son filas de Prisma/JSON: se leen de forma defensiva.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fila = Record<string, any>;
const fila = (x: unknown): Fila => (x && typeof x === "object" ? (x as Fila) : {});
const lista = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : []);
const txt = (x: unknown): string | null => (x === null || x === undefined ? null : String(x));
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const tiene = (ctx: ContextoUsuario, permiso: string) => ctx.esSuperadmin || ctx.permisos.has(permiso);
const hoyUtc = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
};
const aFecha = (f?: string) => (f ? new Date(`${f}T00:00:00Z`) : hoyUtc());
const dia = (x: unknown) => (x instanceof Date ? x.toISOString().slice(0, 10) : x ? String(x).slice(0, 10) : null);
const vigenteA = (r: Fila, fecha: Date) => {
  const d = dia(r.vigenteDesde);
  const h = dia(r.vigenteHasta);
  const f = fecha.toISOString().slice(0, 10);
  return !!d && d <= f && (!h || h >= f);
};

function juntar(...e: Array<Enlace | null | undefined>): Enlace[] {
  const out: Enlace[] = [];
  for (const x of e) if (x && !out.some((o) => o.ruta === x.ruta)) out.push(x);
  return out;
}

function valorParametro(p: Fila): string | null {
  return p.valorNumerico !== null && p.valorNumerico !== undefined ? String(p.valorNumerico) : txt(p.valorTexto);
}

// Variables que usa un texto de fórmula/condición, ya clasificadas por el propio motor (lista cerrada).
const RESERVADAS = new Set(["y", "o", "no", "verdadero", "falso", ...Object.keys(FUNCIONES)]);
function variablesDe(...textos: Array<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const t of textos) {
    for (const m of (t ?? "").match(/[A-Za-z_][A-Za-z0-9_.]*/g) ?? []) {
      const nombre = m.replace(/\.+$/, "");
      if (RESERVADAS.has(nombre)) continue;
      if (clasificarVariable(nombre)) out.add(nombre);
    }
  }
  return [...out];
}

// Condición del motor en palabras: los modelos chicos se confunden con «>=» o «y». Es una traducción mecánica, sin cálculo.
export function condicionEnPalabras(cond: string | null | undefined, k: Conocimiento): string | null {
  if (!cond) return null;
  const ent = k.glosario?.variablesDeEntrada ?? {};
  // Primero los conectores lógicos y los operadores (sobre el texto original); al final los nombres de variable, cuyas
  // descripciones tienen sus propias «y» y «o».
  return cond
    .replace(/&&/g, " Y ")
    .replace(/\|\|/g, " O ")
    .replace(/(\s)y(\s)/g, "$1Y$2")
    .replace(/(\s)o(\s)/g, "$1O$2")
    .replace(/>=/g, " es mayor o igual a ")
    .replace(/<=/g, " es menor o igual a ")
    .replace(/==/g, " es igual a ")
    .replace(/!=/g, " es distinto de ")
    .replace(/>/g, " es mayor que ")
    .replace(/</g, " es menor que ")
    .replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (m) => (ent[m] ? `«${ent[m].descripcion.replace(/:.*$/, "")}»` : m))
    .replace(/\s+/g, " ")
    .trim();
}

interface ContextoVariables {
  k: Conocimiento;
  nombreConcepto: (codigo: string) => string | null;
  param: (clave: string) => string | null;
  legal: (clave: string) => string | null;
  integranBase: (base: string) => string[];
}

function describirVariable(nombre: string, c: ContextoVariables): Fila {
  const cl = clasificarVariable(nombre);
  const g = c.k.glosario;
  if (!cl) return { variable: nombre, clase: "desconocida" };
  switch (cl.tipo) {
    case "concepto": {
      const n = c.nombreConcepto(cl.codigo);
      return { variable: nombre, clase: "otro concepto", significado: `Importe del concepto ${cl.codigo}${n ? ` (${n})` : ""}, ya redondeado; vale 0 si ese concepto no aplicó.` };
    }
    case "param":
      return { variable: nombre, clase: "parámetro del concepto", significado: "Valor propio del concepto: lo define el convenio y la empresa puede pisarlo.", valor: c.param(cl.clave) };
    case "legal":
      return { variable: nombre, clase: "parámetro legal", significado: "Valor de ley o de convenio vigente a la fecha de las reglas (alícuota, tope, detracción…).", valor: c.legal(cl.clave) };
    case "escala":
    case "basico_escala":
      return { variable: nombre, clase: "escala salarial", significado: "Valor de la escala salarial vigente de la categoría del legajo (el básico o un adicional del convenio). Cambia por categoría y por mes." };
    case "base":
      return {
        variable: nombre,
        clase: "base",
        significado: `${g?.bases[cl.clave] ?? "Base"}: suma de los conceptos que la integran, con sus importes ya redondeados.`,
        conceptosQueLaIntegran: c.integranBase(cl.clave).slice(0, 20),
      };
    case "cantidad":
      return { variable: nombre, clase: "cantidad", significado: "Resultado de la «fórmula de cantidad» del mismo concepto (por ejemplo, las horas o los días)." };
    default:
      return { variable: nombre, clase: "dato del cálculo", significado: g?.variablesDeEntrada[nombre]?.descripcion ?? "Dato que arma el sistema para cada legajo y período." };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. explicar_formula_concepto
// ---------------------------------------------------------------------------------------------------------------------
interface ArgsFormula { codigo: string; idliquidacion?: string; fecha?: string }

const explicarFormula: Herramienta<ArgsFormula> = {
  nombre: "explicar_formula_concepto",
  descripcion:
    "Explica cómo se calcula un concepto del recibo (ej. 1020 presentismo, 1010 antigüedad): su fórmula, la condición para que aplique, las variables que usa " +
    "(escala, parámetros del convenio, parámetros legales, otros conceptos), las bases que integra y el redondeo. " +
    "Sin `idliquidacion` usa el catálogo vigente (fecha opcional); con `idliquidacion` usa las reglas CONGELADAS de esa liquidación. No calcula importes.",
  parametros: {
    type: "object",
    properties: {
      codigo: { type: "string", description: "Código del concepto, ej. 1020" },
      idliquidacion: { type: "string", description: "Opcional: id de una liquidación calculada, para usar las reglas con las que se calculó" },
      fecha: { type: "string", description: "Opcional: AAAA-MM-DD; por defecto hoy (solo catálogo)" },
    },
    required: ["codigo"],
  },
  esquema: z.object({ codigo: z.string().trim().min(1).max(30), idliquidacion: idComoTexto.optional(), fecha: fechaTexto.optional() }).strict(),
  modulos: [],
  permiso: "conceptos.ver",
  permisosAlternos: ["liquidaciones.ver"],
  async ejecutar(ctx, a, f, k) {
    if (a.idliquidacion) return explicarDesdeSnapshot(ctx, a, f, k);
    return explicarDesdeCatalogo(ctx, a, f, k);
  },
};

async function explicarDesdeSnapshot(ctx: ContextoUsuario, a: ArgsFormula, f: FuentesDatos, k: Conocimiento) {
  if (!ctx.modulos.has("LIQUIDACION") || !tiene(ctx, "liquidaciones.ver")) return { error: "Para ver las reglas de una liquidación hace falta el módulo de Liquidación y el permiso de ver liquidaciones." };
  const l = await f.snapshotLiquidacion(ctx.idempresa, BigInt(a.idliquidacion!)); // 404 si es de otra empresa
  const snap = fila(l.reglasSnapshot);
  const conceptos = lista(snap.conceptos);
  if (conceptos.length === 0) return { error: "Esa liquidación todavía no se calculó: no tiene reglas congeladas. Calculala o consultá el catálogo sin `idliquidacion`." };
  const c = conceptos.find((x) => String(x.codigo) === a.codigo);
  if (!c) return { error: `Esa liquidación no usó el concepto ${a.codigo}.`, conceptosDeLaLiquidacion: conceptos.slice(0, 40).map((x) => ({ codigo: x.codigo, descripcion: x.descripcion })) };
  const legales = fila(snap.parametrosLegales);
  const parametros = fila(c.parametros);
  const variables = variablesDe(c.formula, c.formulaCantidad, c.condicion).map((v) =>
    describirVariable(v, {
      k,
      nombreConcepto: (cod) => txt(conceptos.find((x) => String(x.codigo) === cod)?.descripcion),
      param: (cl) => txt(parametros[cl]),
      legal: (cl) => txt(legales[cl]),
      integranBase: (b) => conceptos.filter((x) => lista(x.bases).some((y) => y.base === b)).map((x) => String(x.codigo)),
    })
  );
  return {
    origen: "reglas congeladas de la liquidación (las que usó el cálculo)",
    fechaReglas: snap.fechaReglas ?? null,
    concepto: { codigo: c.codigo, descripcionEnRecibo: c.descripcion, tipo: c.tipo },
    formula: c.formula ?? null,
    formulaCantidad: c.formulaCantidad ?? null,
    condicion: c.condicion ?? null,
    condicionEnPalabras: condicionEnPalabras(c.condicion, k),
    redondeo: { modo: c.modoRedondeo, decimales: c.decimalesRedondeo },
    integraBases: lista(c.bases).map((b) => ({ base: b.base, signo: b.signo > 0 ? "suma" : "resta" })),
    variables,
    nota: "Explicá la fórmula con estas variables. El importe de cada legajo lo calculó el motor: para verlo, usá explicar_traza_concepto.",
    enlaces: juntar(enlaceA(ctx, "liquidacion", { id: a.idliquidacion }, "Abrir la liquidación")),
  };
}

async function explicarDesdeCatalogo(ctx: ContextoUsuario, a: ArgsFormula, f: FuentesDatos, k: Conocimiento) {
  const fecha = aFecha(a.fecha);
  const todos = await f.conceptosVigentes(ctx.idempresa, ctx.esSuperadmin, "", fecha);
  const c = todos.find((x) => String(x.codigo) === a.codigo);
  if (!c) return { error: `No encontré el concepto ${a.codigo} en el catálogo visible para esta empresa.`, parecidos: todos.filter((x) => String(x.codigo).startsWith(a.codigo.slice(0, 2))).slice(0, 15).map((x) => ({ codigo: x.codigo, nombre: x.nmconcepto })) };
  const v = fila(c.versionVigente);
  if (!c.versionVigente) return { error: `El concepto ${a.codigo} (${c.nmconcepto}) no tiene una versión vigente a esa fecha, por eso no se aplica.` };
  const detalle = await f.detalleConcepto(ctx.idempresa, ctx.esSuperadmin, BigInt(c.idconcepto));
  const porConvenio = lista(detalle.convenios).filter((cc) => vigenteA(cc, fecha));
  const sobre = lista(detalle.sobrescrituras).find((s) => vigenteA(s, fecha)) ?? fila(c.sobrescrituraVigente);
  const params: Record<string, string | null> = {};
  for (const cc of porConvenio) for (const p of lista(cc.parametros)) params[String(p.clave)] ??= valorParametro(p);
  for (const p of lista(sobre.parametros)) params[String(p.clave)] = valorParametro(p);
  // Los valores de los parámetros legales se muestran solo a quien puede verlos (igual que la pantalla de parámetros).
  const verLegales = tiene(ctx, "parametros.ver");
  const legales: Record<string, string | null> = {};
  if (verLegales) for (const p of await f.parametrosLegales(ctx.idempresa, ctx.esSuperadmin, fecha)) if (vigenteA(p, fecha)) legales[String(p.clave)] = valorParametro(p);
  const nombres = new Map(todos.map((x) => [String(x.codigo), String(x.nmconcepto)]));
  const formula = txt(sobre.formula) ?? txt(v.formula);
  const variables = variablesDe(formula, v.formulaCantidad, v.condicion).map((n) =>
    describirVariable(n, {
      k,
      nombreConcepto: (cod) => nombres.get(cod) ?? null,
      param: (cl) => params[cl] ?? null,
      legal: (cl) => (verLegales ? (legales[cl] ?? null) : null),
      integranBase: (b) => todos.filter((x) => lista(fila(x.versionVigente).bases).some((y) => y.base === b)).map((x) => String(x.codigo)),
    })
  );
  const legalesNoVisibles = !verLegales && variables.some((x) => x.clase === "parámetro legal");
  return {
    origen: "catálogo vigente",
    fechaConsultada: fecha.toISOString().slice(0, 10),
    concepto: { codigo: c.codigo, nombre: c.nmconcepto, descripcionEnRecibo: v.descripcion, tipo: v.tipo, alcance: c.alcance, activo: c.activo },
    formula,
    formulaPropiaDeLaEmpresa: !!sobre.formula,
    formulaCantidad: v.formulaCantidad ?? null,
    condicion: v.condicion ?? null,
    condicionEnPalabras: condicionEnPalabras(v.condicion, k),
    redondeo: { modo: v.modoRedondeo, decimales: v.decimalesRedondeo },
    integraBases: lista(v.bases).map((b) => ({ base: b.base, signo: b.signo > 0 ? "suma" : "resta" })),
    desactivadoPorLaEmpresa: sobre.activo === false,
    aplicaEnConvenios: porConvenio.map((cc) => txt(fila(cc.convenio).codigo)).filter(Boolean),
    variables,
    ...(legalesNoVisibles ? { aviso: "Esta persona no puede ver los valores de los parámetros legales; solo se explica qué son." } : {}),
    nota: "Es la regla vigente en el catálogo. El importe de una persona lo calcula el motor: para verlo en un recibo, usá explicar_traza_concepto.",
    enlaces: juntar(enlaceA(ctx, "concepto", { id: c.idconcepto }, `Abrir el concepto ${c.codigo}`)),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// 2. ver_escala_convenio
// ---------------------------------------------------------------------------------------------------------------------
const verEscala: Herramienta<{ convenio?: string; categoria?: string; fecha?: string }> = {
  nombre: "ver_escala_convenio",
  descripcion:
    "Muestra los convenios cargados y la escala salarial vigente (básico y adicionales) de sus categorías a una fecha. " +
    "Sin `convenio` lista los convenios; con `convenio` (código o parte del nombre) y opcionalmente `categoria`, la escala vigente. Datos de catálogo, sin personas.",
  parametros: {
    type: "object",
    properties: {
      convenio: { type: "string", description: "Código o parte del nombre del convenio, ej. 130-75" },
      categoria: { type: "string", description: "Código o parte del nombre de la categoría, ej. ADM-A" },
      fecha: { type: "string", description: "AAAA-MM-DD; por defecto hoy" },
    },
  },
  esquema: z.object({ convenio: z.string().trim().max(80).optional(), categoria: z.string().trim().max(80).optional(), fecha: fechaTexto.optional() }).strict(),
  modulos: [],
  permiso: "convenios.ver",
  async ejecutar(ctx, a, f) {
    const fecha = aFecha(a.fecha);
    const convs = (await f.listarConvenios(ctx.idempresa, ctx.esSuperadmin)).filter((c) => c.activo !== false);
    const resumen = convs.slice(0, 30).map((c) => ({ codigo: c.codigo, nombre: c.nmconvenio, rubro: c.rubro ?? null, categorias: c.cantidadCategorias ?? null }));
    if (!a.convenio) return { convenios: resumen, nota: "Indicá el convenio (código o nombre) para ver la escala de sus categorías.", enlaces: juntar(enlaceA(ctx, "convenios")) };
    const q = sinTildes(a.convenio);
    const hallados = convs.filter((c) => sinTildes(String(c.codigo)) === q || sinTildes(String(c.nmconvenio)).includes(q) || sinTildes(String(c.codigo)).includes(q));
    if (hallados.length !== 1) return { error: hallados.length ? "Hay varios convenios que coinciden: indicá el código." : "No encontré ese convenio.", convenios: (hallados.length ? hallados : convs).slice(0, 30).map((c) => ({ codigo: c.codigo, nombre: c.nmconvenio })) };
    const det = await f.detalleConvenio(ctx.idempresa, ctx.esSuperadmin, Number(hallados[0].idconvenio), fecha);
    const qc = a.categoria ? sinTildes(a.categoria) : null;
    const cats = lista(det.categorias).filter((c) => c.activa !== false && (!qc || sinTildes(String(c.codigo)) === qc || sinTildes(String(c.nmcategoria)).includes(qc)));
    return {
      convenio: { codigo: det.codigo, nombre: det.nmconvenio },
      fechaConsultada: fecha.toISOString().slice(0, 10),
      categoriasEncontradas: cats.length,
      categorias: cats.slice(0, 30).map((c) => {
        const e = fila(c.escalaVigente);
        return c.escalaVigente
          ? {
              codigo: c.codigo,
              nombre: c.nmcategoria,
              basico: txt(e.basico),
              vigenteDesde: dia(e.vigenteDesde),
              vigenteHasta: dia(e.vigenteHasta),
              origen: e.origen ?? null,
              adicionales: Object.fromEntries(lista(e.valores).map((x) => [String(x.clave), txt(x.valor)])),
            }
          : { codigo: c.codigo, nombre: c.nmcategoria, sinEscalaVigente: true };
      }),
      nota: "Si una categoría figura «sinEscalaVigente», en ese mes no se puede liquidar con convenio hasta cargar la escala.",
      enlaces: juntar(enlaceA(ctx, "convenio", { id: det.idconvenio }, `Abrir el convenio ${det.codigo}`)),
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// 3. parametros_legales_vigentes
// ---------------------------------------------------------------------------------------------------------------------
const parametrosVigentes: Herramienta<{ buscar?: string; fecha?: string }> = {
  nombre: "parametros_legales_vigentes",
  descripcion:
    "Lista los parámetros legales vigentes a una fecha (alícuotas, topes, detracciones) con su valor, vigencia y fuente, y avisa si están marcados como provisorios o pendientes de validar. " +
    "Con `buscar` filtra por palabra. Sirve para explicar de dónde sale un porcentaje o un tope (`legal.<clave>` en una fórmula).",
  parametros: {
    type: "object",
    properties: { buscar: { type: "string", description: "Palabra a buscar en el nombre o la descripción, ej. sipa" }, fecha: { type: "string", description: "AAAA-MM-DD; por defecto hoy" } },
  },
  esquema: z.object({ buscar: z.string().trim().max(60).optional(), fecha: fechaTexto.optional() }).strict(),
  modulos: [],
  permiso: "parametros.ver",
  async ejecutar(ctx, a, f) {
    const fecha = aFecha(a.fecha);
    const q = a.buscar ? sinTildes(a.buscar) : null;
    const todos = (await f.parametrosLegales(ctx.idempresa, ctx.esSuperadmin, fecha)).filter((p) => vigenteA(p, fecha));
    const filtrados = todos.filter((p) => !q || sinTildes(String(p.clave)).includes(q) || sinTildes(String(p.descripcion ?? "")).includes(q));
    const provisorio = (p: Fila) => p.esDemo === true || /pendiente|provisori|a validar|demo/i.test(`${p.fuente ?? ""} ${p.descripcion ?? ""}`);
    return {
      fechaConsultada: fecha.toISOString().slice(0, 10),
      total: filtrados.length,
      parametros: filtrados.slice(0, 40).map((p) => ({
        parametro: p.clave,
        descripcion: p.descripcion ?? null,
        valor: valorParametro(p),
        vigenteDesde: dia(p.vigenteDesde),
        vigenteHasta: dia(p.vigenteHasta),
        fuente: p.fuente ?? null,
        provisorio: provisorio(p),
      })),
      nota: "Los marcados «provisorio» todavía no los validó el contador: no son definitivos.",
      enlaces: juntar(enlaceA(ctx, "parametros")),
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// 4. resumen_empresa
// ---------------------------------------------------------------------------------------------------------------------
const resumenEmpresa: Herramienta<Record<string, never>> = {
  nombre: "resumen_empresa",
  descripcion:
    "Resume la empresa activa: modalidad (tercerizada o autogestión), módulos activos, qué puede y qué no puede hacer esta persona, estado de los períodos, " +
    "últimas liquidaciones y cuántos legajos hay (con cuántos no se pueden liquidar). Es el punto de partida para «qué falta» o «qué hago ahora».",
  parametros: { type: "object", properties: {} },
  esquema: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
  modulos: [],
  permiso: null,
  async ejecutar(ctx, _a, f) {
    const emp = await f.empresaBasica(ctx.idempresa);
    const cap = capacidadesDe(ctx);
    const out: Fila = {
      empresa: emp.nombre,
      modalidad: emp.modalidad === "TERCERIZADA" ? "Tercerizada: el equipo de Vetria liquida por la empresa." : emp.modalidad === "AUTOGESTION" ? "Autogestión: la empresa liquida; el equipo de Vetria solo mira." : "no informada",
      modulosActivos: [...ctx.modulos].sort(),
      estaPersonaPuede: cap.puede,
      estaPersonaNoPuede: cap.noPuede,
      aclaracion: MENSAJE_SOLO_LECTURA,
    };
    const enlaces: Array<Enlace | null> = [];
    if (tiene(ctx, "periodos.ver") && ["PRESENTISMO", "IMPORTACION", "LIQUIDACION"].some((m) => ctx.modulos.has(m))) {
      const ps = await f.listarPeriodos(ctx.idempresa);
      out.periodos = ps.slice(0, 4).map((p) => {
        const nov = fila(p.novedades);
        const pend = Object.entries(nov).filter(([e]) => e !== "APROBADA").reduce((s, [, n]) => s + Number(n), 0);
        return { idperiodo: p.idperiodo, anio: p.anio, mes: p.mes, estado: p.estado, novedadesPorEstado: nov, novedadesPendientesDeAprobar: pend };
      });
      if (ps.length === 0) out.avisoPeriodos = "Todavía no hay ningún período abierto.";
      enlaces.push(enlaceA(ctx, "novedades"));
    }
    if (tiene(ctx, "liquidaciones.ver") && ctx.modulos.has("LIQUIDACION")) {
      const ls = await f.listarLiquidaciones(ctx.idempresa);
      out.ultimasLiquidaciones = ls.slice(0, 4).map((l) => {
        const p = fila(l.periodo);
        return { idliquidacion: l.idliquidacion, periodo: p.anio ? `${p.anio}-${String(p.mes).padStart(2, "0")}` : null, tipo: l.tipo, nro: l.nro, estado: l.estado, novedadesPendientes: l.novedadesPendientes ?? 0 };
      });
      enlaces.push(enlaceA(ctx, "liquidaciones"));
    }
    if (tiene(ctx, "legajos.ver")) {
      const r = await f.resumenLegajos(ctx.idempresa, hoyUtc());
      out.legajos = { activos: r.activos, sinCondicionLaboralVigente: r.sinCondicionVigente, porConvenio: r.porConvenio.slice(0, 10) };
      enlaces.push(enlaceA(ctx, "legajos"));
    }
    out.enlaces = juntar(...enlaces);
    return out;
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// 5. diagnosticar_liquidacion
// ---------------------------------------------------------------------------------------------------------------------
interface Hallazgo {
  gravedad: "bloquea" | "revisar" | "info";
  que: string;
  porQue?: string;
  queHacer?: string;
  quienLoHace?: string;
}

const diagnosticarLiquidacion: Herramienta<{ idliquidacion: string; idliquidacionlegajo?: string; nrolegajo?: number }> = {
  nombre: "diagnosticar_liquidacion",
  descripcion:
    "Revisa una liquidación y dice qué le falta o qué está mal: estado de la liquidación y del período, novedades sin aprobar, legajos con error (con el motivo y cómo se arregla) " +
    "y, si se indica un legajo, qué conceptos NO se generaron en su recibo y por qué condición. Devuelve hallazgos con la solución propuesta y enlaces a la pantalla. No modifica nada.",
  parametros: {
    type: "object",
    properties: {
      idliquidacion: { type: "string", description: "Id de la liquidación" },
      idliquidacionlegajo: { type: "string", description: "Opcional: id del legajo liquidado, para revisar conceptos faltantes en su recibo" },
      nrolegajo: { type: "integer", description: "Opcional: número de legajo (alternativa a idliquidacionlegajo)" },
    },
    required: ["idliquidacion"],
  },
  esquema: z.object({ idliquidacion: idComoTexto, idliquidacionlegajo: idComoTexto.optional(), nrolegajo: z.number().int().positive().optional() }).strict(),
  modulos: ["LIQUIDACION"],
  permiso: "liquidaciones.ver",
  async ejecutar(ctx, a, f, k) {
    const idLiq = BigInt(a.idliquidacion);
    const liq = await f.obtenerLiquidacion(ctx.idempresa, idLiq); // 404 si es de otra empresa
    const periodo = fila(liq.periodo);
    const legajos = fila(liq.legajos);
    const hallazgos: Hallazgo[] = [];
    const enlaces: Array<Enlace | null> = [enlaceA(ctx, "liquidacion", { id: a.idliquidacion }, "Abrir la liquidación")];
    const puedeCalcular = tiene(ctx, "liquidaciones.calcular");
    const puedeCerrar = tiene(ctx, "liquidaciones.cerrar");

    const calculados = Number(legajos.CALCULADO ?? 0);
    const conError = Number(legajos.CON_ERROR ?? 0);
    const total = Object.values(legajos).reduce((s: number, n) => s + Number(n), 0);
    const cerrada = liq.estado === "CERRADA" || liq.estado === "ANULADA";

    if (!cerrada && !liq.calculadaAt && total === 0) {
      hallazgos.push({ gravedad: "bloquea", que: "La liquidación todavía no se calculó.", queHacer: "Abrirla y usar «Calcular».", quienLoHace: puedeCalcular ? "esta persona" : "quien tenga permiso para calcular liquidaciones" });
    }
    if (conError > 0) {
      hallazgos.push({ gravedad: "bloquea", que: `${conError} legajo(s) quedaron con error y no están en los totales.`, queHacer: "Corregir cada causa (abajo) y volver a calcular; o cerrar omitiendo los que tienen error, si es lo que se quiere." });
      const conErr = await f.legajosLiquidadosConError(ctx.idempresa, idLiq);
      const grupos = new Map<string, { codigo: string; mensaje: string; legajos: number[]; ids: string[] }>();
      for (const l of conErr) {
        for (const e of lista(l.errores)) {
          const g = grupos.get(String(e.codigo)) ?? { codigo: String(e.codigo), mensaje: String(e.mensaje ?? ""), legajos: [], ids: [] };
          g.legajos.push(Number(l.nrolegajo));
          g.ids.push(String(l.idlegajo));
          grupos.set(g.codigo, g);
        }
      }
      for (const g of grupos.values()) {
        const s = solucionDeError(g.codigo, g.mensaje, k);
        hallazgos.push({
          gravedad: "bloquea",
          que: `Error ${g.codigo} en ${g.legajos.length} legajo(s) (n.º ${g.legajos.slice(0, 10).join(", ")}): ${g.mensaje}`,
          porQue: s.porQue,
          queHacer: s.queHacer,
          quienLoHace: s.loCorrigeVetria ? "el equipo de Vetria (reglas del catálogo)" : "quien liquida / carga legajos",
        });
        if (s.pantalla === "legajo") enlaces.push(...g.ids.slice(0, 3).map((id, i) => enlaceA(ctx, "legajo", { id }, `Abrir el legajo n.º ${g.legajos[i]}`)));
        else if (s.pantalla) enlaces.push(enlaceA(ctx, s.pantalla));
      }
    }
    const pend = Number(liq.novedadesPendientes ?? 0);
    if (!cerrada && pend > 0) {
      hallazgos.push({ gravedad: "bloquea", que: `Hay ${pend} novedad(es) sin aprobar en el período.`, porQue: "Para cerrar tienen que estar todas aprobadas; las cargadas u observadas no se cuentan como aprobadas.", queHacer: "Revisarlas y aprobarlas en Novedades.", quienLoHace: tiene(ctx, "novedades.aprobar") ? "esta persona" : "quien tenga permiso para aprobar novedades" });
      enlaces.push(enlaceA(ctx, "novedades"));
    }
    if (!cerrada && periodo.estado === "ABIERTO" && calculados > 0 && conError === 0) {
      hallazgos.push({ gravedad: "info", que: "El período sigue abierto.", porQue: "Para cerrar la liquidación primero hay que cerrar el período (congela las novedades).", queHacer: "Cerrar el período desde el detalle de la liquidación y después cerrar la liquidación.", quienLoHace: puedeCerrar ? "esta persona" : "quien tenga permiso para cerrar" });
    }
    if (liq.estado === "CERRADA") hallazgos.push({ gravedad: "info", que: "La liquidación está cerrada: no se modifica.", queHacer: "Si hay que corregir algo, el equipo de Vetria con permiso puede reabrirla indicando el motivo." });

    // Conceptos que no salieron en el recibo de un legajo (condición falsa o importe 0): se compara contra las reglas congeladas.
    let faltantes: Fila[] | undefined;
    const refLegajo = a.idliquidacionlegajo ?? (a.nrolegajo ? txt(await f.buscarLegajoLiquidado(ctx.idempresa, idLiq, a.nrolegajo)) : null);
    if (refLegajo) {
      const det = await f.detalleLegajoLiquidado(ctx.idempresa, idLiq, BigInt(refLegajo));
      const items = new Set(lista(det.items).map((i) => String(i.codigo)));
      const snap = fila(fila(await f.snapshotLiquidacion(ctx.idempresa, idLiq)).reglasSnapshot);
      const entradas = fila(det.entradas);
      faltantes = lista(snap.conceptos)
        .filter((c) => !items.has(String(c.codigo)))
        .slice(0, 15)
        .map((c) => {
          const usadas = variablesDe(c.condicion).filter((v) => clasificarVariable(v)?.tipo === "entrada");
          return {
            codigo: c.codigo,
            descripcion: c.descripcion,
            condicion: c.condicion ?? null,
            condicionEnPalabras: condicionEnPalabras(c.condicion, k),
            valoresDeEntradaDelLegajo: Object.fromEntries(usadas.map((v) => [v, txt(entradas[v]) ?? "0 (sin novedad)"])),
            motivo: c.condicion ? "La condición del concepto no se cumplió con las entradas de este legajo, o el importe dio 0." : "El importe dio 0.",
          };
        });
      if (faltantes.length) hallazgos.push({ gravedad: "revisar", que: `${faltantes.length} concepto(s) de las reglas no aparecen en el recibo de este legajo.`, porQue: "El motor omite un concepto cuando su condición es falsa o su importe es 0. Puede ser lo esperado (por ejemplo, el presentismo se pierde con ausencias).", queHacer: "Comparar la condición con los valores de entrada del legajo (abajo). Si la entrada está mal (una novedad mal cargada), corregirla en Novedades y recalcular." });
      enlaces.push(enlaceA(ctx, "legajoLiquidado", { id: a.idliquidacion, idll: refLegajo }, "Abrir el recibo del legajo"));
    }

    if (hallazgos.length === 0) hallazgos.push({ gravedad: "info", que: "No encontré problemas: la liquidación está calculada, sin errores ni novedades pendientes." });
    return {
      liquidacion: { estado: liq.estado, tipo: liq.tipo, nro: liq.nro, periodo: periodo.anio ? `${periodo.anio}-${String(periodo.mes).padStart(2, "0")}` : null, estadoDelPeriodo: periodo.estado ?? null, legajosPorEstado: legajos },
      hallazgos,
      ...(faltantes ? { conceptosQueNoSalieronEnElRecibo: faltantes } : {}),
      nota: "Estos hallazgos los calculó el sistema con reglas fijas. Explicalos en orden de gravedad y proponé los pasos; no los cambies ni inventes causas.",
      enlaces: juntar(...enlaces).slice(0, 5),
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// 6. diagnosticar_legajo
// ---------------------------------------------------------------------------------------------------------------------
const diagnosticarLegajo: Herramienta<{ nrolegajo?: number; idlegajo?: string; fecha?: string }> = {
  nombre: "diagnosticar_legajo",
  descripcion:
    "Revisa si un legajo está listo para liquidar: condición laboral vigente, convenio y categoría, horas semanales, escala vigente de la categoría y fechas. " +
    "Se identifica por `nrolegajo` o `idlegajo`. No devuelve nombre, documento ni datos bancarios. Usala ante «no me deja liquidar a esta persona» o «el legajo da error».",
  parametros: {
    type: "object",
    properties: {
      nrolegajo: { type: "integer", description: "Número de legajo" },
      idlegajo: { type: "string", description: "Id del legajo (alternativa)" },
      fecha: { type: "string", description: "AAAA-MM-DD a la que se revisa; por defecto hoy" },
    },
  },
  esquema: z.object({ nrolegajo: z.number().int().positive().optional(), idlegajo: idComoTexto.optional(), fecha: fechaTexto.optional() }).strict(),
  modulos: [],
  permiso: "legajos.ver",
  async ejecutar(ctx, a, f) {
    if (!a.nrolegajo && !a.idlegajo) return { error: "Indicá nrolegajo o idlegajo." };
    const fecha = aFecha(a.fecha);
    const l = await f.datosLegajoParaDiagnostico(ctx.idempresa, { idlegajo: a.idlegajo ? BigInt(a.idlegajo) : undefined, nrolegajo: a.nrolegajo }, fecha);
    if (!l) return { error: "No encontré ese legajo en esta empresa." };
    const c = fila(l.condicion);
    const hallazgos: Hallazgo[] = [];
    const quien = tiene(ctx, "legajos.editar") ? "esta persona" : "quien tenga permiso para editar legajos";
    if (l.fechaEgreso && dia(l.fechaEgreso)! < fecha.toISOString().slice(0, 10)) hallazgos.push({ gravedad: "info", que: `El legajo egresó el ${dia(l.fechaEgreso)}: no se liquida en períodos posteriores.` });
    if (!l.condicion) {
      hallazgos.push({ gravedad: "bloquea", que: "No hay una condición laboral vigente en esa fecha.", porQue: "Sin condición no hay convenio, categoría ni horas para calcular.", queHacer: "En el legajo, agregar una condición laboral vigente desde el ingreso.", quienLoHace: quien });
    } else {
      if (!c.idconvenio || !c.idcategoria) hallazgos.push({ gravedad: "bloquea", que: "La condición no tiene convenio y categoría («fuera de convenio»).", queHacer: "Elegir el convenio y la categoría, o pactar una remuneración si es fuera de convenio.", quienLoHace: quien });
      if (c.idconvenio && !c.horasSemanales) hallazgos.push({ gravedad: "bloquea", que: "Faltan las horas semanales en la condición.", porQue: "El básico de convenio usa las horas para prorratear la jornada.", queHacer: "Completar «Horas semanales» (jornada completa: 48 en Comercio) y volver a calcular.", quienLoHace: quien });
      if (c.idcategoria && c.escalaVigente === false && !c.remuneracionPactada) hallazgos.push({ gravedad: "bloquea", que: "La categoría no tiene escala salarial vigente en esa fecha.", queHacer: "Cargar la escala del mes en el convenio, o liquidar un mes con escala.", quienLoHace: "el equipo de Vetria (catálogo)" });
      if (c.remuneracionPactada) hallazgos.push({ gravedad: "info", que: "El legajo tiene una remuneración pactada: pisa el básico de la escala." });
    }
    if (hallazgos.length === 0) hallazgos.push({ gravedad: "info", que: "El legajo tiene lo necesario para liquidar a esa fecha." });
    return {
      legajo: { nrolegajo: l.nrolegajo, ingreso: dia(l.fechaIngreso), egreso: dia(l.fechaEgreso), antiguedadDesde: dia(l.fechaAntiguedad) },
      condicionVigente: l.condicion ? { convenio: c.convenio ?? null, categoria: c.categoria ?? null, jornada: c.jornada ?? null, horasSemanales: txt(c.horasSemanales), escalaVigente: c.escalaVigente ?? null } : null,
      fechaRevisada: fecha.toISOString().slice(0, 10),
      hallazgos,
      enlaces: juntar(enlaceA(ctx, "legajo", { id: l.idlegajo }, "Abrir el legajo")),
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// 7. guia_paso_a_paso
// ---------------------------------------------------------------------------------------------------------------------
const guiaPasoAPaso: Herramienta<{ tarea: string }> = {
  nombre: "guia_paso_a_paso",
  descripcion:
    "Devuelve cómo se hace una tarea en Vetria paso a paso, según la ayuda oficial y el manual: pantalla, pasos, quién puede hacerlo y si esta persona puede abrir esa pantalla. " +
    "Usala para «cómo hago X», «para qué sirve este módulo» y «quién puede hacer X». Pasá la tarea con palabras clave (ej. «cargar horas extra», «cerrar liquidación»).",
  parametros: { type: "object", properties: { tarea: { type: "string", description: "Qué quiere hacer, con palabras clave" } }, required: ["tarea"] },
  esquema: z.object({ tarea: z.string().trim().min(2).max(200) }).strict(),
  modulos: [],
  permiso: null,
  async ejecutar(ctx, a, _f, k) {
    const ayudas = buscarEnAyudas(a.tarea, 2, k);
    const manual = buscarEnManual(a.tarea, 1, k);
    const flujo = buscarGuias(a.tarea, 3, k);
    if (!ayudas.length && !manual.length && !flujo.length) return { sinCoincidencia: true, nota: "No encontré esa tarea en la ayuda ni en el manual. Decilo y sugerí describirla con otras palabras o consultar al equipo de Vetria." };
    const enlaces: Array<Enlace | null> = [];
    const pantallas = ayudas.map(({ clave }) => {
      const h = k.ayudas[clave];
      const abre = puedeAbrirRuta(ctx, clave);
      const entrada = (Object.entries(PANTALLAS_ENLAZABLES) as Array<[ClavePantalla, { patron: string }]>).find(([, p]) => p.patron === clave);
      if (entrada && !clave.includes(":")) enlaces.push(enlaceA(ctx, entrada[0]));
      return {
        ruta: clave,
        titulo: h.titulo,
        paraQueSirve: h.paraQueSirve ?? h.resumen,
        pasos: h.pasos ?? [],
        quienPuede: h.quienPuede ?? null,
        segunModalidad: h.modalidad ?? null,
        dudasFrecuentes: (h.dudas ?? []).slice(0, 4),
        estaPersonaPuedeAbrirla: abre,
      };
    });
    return {
      pantallas,
      pasosDelFlujoCompleto: flujo.map((g) => ({ paso: g.paso, tarea: g.tarea, pantalla: g.pantalla, quien: g.quien, resultado: g.resultado })),
      manual: manual.map((s) => ({ seccion: s.titulo, texto: s.texto.slice(0, 1500) })),
      nota: "Si `estaPersonaPuedeAbrirla` es false, decile que esa pantalla la usa otro rol y quién (según quienPuede).",
      enlaces: juntar(...enlaces).slice(0, 3),
    };
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const HERRAMIENTAS_F1: Herramienta<any>[] = [
  explicarFormula,
  verEscala,
  parametrosVigentes,
  resumenEmpresa,
  diagnosticarLiquidacion,
  diagnosticarLegajo,
  guiaPasoAPaso,
];
