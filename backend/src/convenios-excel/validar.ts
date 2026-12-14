import { validarFormulas } from "../validators/formulas";
import { clasificarVariable } from "../motor/variables";
import type { ModeloConvenio, Origen, Problema } from "./formato";

// Validación de coherencia de un modelo ya leído (puro: sin base ni archivo). Todo lo que depende del catálogo
// (códigos de sistema, bases existentes, parámetros legales ya cargados) llega en `ContextoValidacion`.

export interface ContextoValidacion {
  /** Códigos de conceptos de alcance SISTEMA. */
  codigosSistema: ReadonlySet<string>;
  /** Códigos de las bases imponibles del catálogo. */
  basesExistentes: ReadonlySet<string>;
  /** Claves de parámetros legales que ya existen en el catálogo (para avisar de los que faltan). */
  clavesLegalesExistentes: ReadonlySet<string>;
}

export interface ResultadoValidacion {
  errores: Problema[];
  advertencias: Problema[];
}

const RE_CODIGO_CONCEPTO = /^[0-9][A-Za-z0-9_]{0,19}$/;
const RE_CLAVE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;
const RE_NUMERICO = /^-?\d{1,12}(\.\d{1,6})?$/;
const RE_IMPORTE = /^\d{1,13}(\.\d{1,2})?$/;

interface Tramo { desde: string; hasta: string | null; origen?: Origen }

export function validarModelo(m: ModeloConvenio, cx: ContextoValidacion): ResultadoValidacion {
  const errores: Problema[] = [];
  const advertencias: Problema[] = [];
  const err = (o: Origen | undefined, columna: string | null, codigo: string, mensaje: string) =>
    errores.push({ hoja: o?.hoja ?? "?", fila: o?.fila ?? null, columna, codigo, mensaje });
  const aviso = (o: Origen | undefined, columna: string | null, codigo: string, mensaje: string) =>
    advertencias.push({ hoja: o?.hoja ?? "?", fila: o?.fila ?? null, columna, codigo, mensaje });

  /** Un tramo con fin anterior a su inicio, y tramos que se superponen (extremos inclusive). */
  function revisarTramos(que: string, tramos: Tramo[]) {
    for (const t of tramos) if (t.hasta !== null && t.hasta < t.desde) err(t.origen, "vigente_hasta", "VIGENCIA_INVERTIDA", `${que}: vigente_hasta (${t.hasta}) es anterior a vigente_desde (${t.desde})`);
    const ordenados = tramos.filter((t) => t.hasta === null || t.hasta >= t.desde).sort((a, b) => a.desde.localeCompare(b.desde));
    for (let i = 1; i < ordenados.length; i++) {
      const prev = ordenados[i - 1];
      const t = ordenados[i];
      if (t.desde === prev.desde) err(t.origen, "vigente_desde", "DUPLICADO", `${que}: ya hay otro tramo que empieza el ${t.desde} (fila ${prev.origen?.fila ?? "?"})`);
      else if (prev.hasta === null || prev.hasta >= t.desde) {
        err(t.origen, "vigente_desde", "VIGENCIA_SOLAPADA", `${que}: el tramo desde ${t.desde} se superpone con el que empieza el ${prev.desde} (fila ${prev.origen?.fila ?? "?"}, hasta ${prev.hasta ?? "sin fin"}). Cerrá el anterior con vigente_hasta`);
      }
    }
  }

  // Sindicato y convenio
  if (m.sindicato) {
    if (m.sindicato.codigo.length > 30) err(m.sindicato.origen, "codigo", "VALOR_INVALIDO", "codigo: máximo 30 caracteres");
    if ((m.sindicato.sigla?.length ?? 0) > 30) err(m.sindicato.origen, "sigla", "VALOR_INVALIDO", "sigla: máximo 30 caracteres");
    if (m.sindicato.cuit && !/^\d{11}$/.test(m.sindicato.cuit)) err(m.sindicato.origen, "cuit", "VALOR_INVALIDO", "cuit: tienen que ser 11 números, sin guiones");
    if (m.convenio.sindicato && m.convenio.sindicato.toLowerCase() !== m.sindicato.codigo.toLowerCase()) {
      err(m.convenio.origen, "sindicato", "REFERENCIA_INEXISTENTE", `sindicato: la hoja Sindicato define "${m.sindicato.codigo}" y el convenio nombra "${m.convenio.sindicato}"`);
    } else if (!m.convenio.sindicato) aviso(m.convenio.origen, "sindicato", "SINDICATO_SIN_ASIGNAR", `La hoja Sindicato trae "${m.sindicato.codigo}" pero el convenio no lo nombra en su columna sindicato: se crea el sindicato y el convenio queda sin sindicato`);
  }

  // Categorías
  const catPorCodigo = new Map<string, Origen | undefined>();
  for (const c of m.categorias) {
    if (catPorCodigo.has(c.codigo)) err(c.origen, "codigo", "DUPLICADO", `codigo: la categoría ${c.codigo} está repetida (fila ${catPorCodigo.get(c.codigo)?.fila ?? "?"})`);
    else catPorCodigo.set(c.codigo, c.origen);
    if (c.orden < 0) err(c.origen, "orden", "VALOR_INVALIDO", "orden: no puede ser negativo");
  }

  // Escalas
  const porCategoria = new Map<string, Tramo[]>();
  for (const e of m.escalas) {
    if (!catPorCodigo.has(e.categoria)) err(e.origen, "categoria", "REFERENCIA_INEXISTENTE", `categoria: "${e.categoria}" no está en la hoja Categorias`);
    if (!RE_IMPORTE.test(e.basico)) err(e.origen, "basico", "VALOR_INVALIDO", `basico: "${e.basico}" no es un importe válido (hasta 13 enteros y 2 decimales, sin negativos)`);
    (porCategoria.get(e.categoria) ?? porCategoria.set(e.categoria, []).get(e.categoria)!).push({ desde: e.desde, hasta: e.hasta, origen: e.origen });
    const claves = new Set<string>();
    for (const v of e.valores) {
      if (!RE_CLAVE.test(v.clave)) err(v.origen, "clave", "VALOR_INVALIDO", `clave: "${v.clave}" no es válida (letras, números y _, con puntos para agrupar)`);
      else if (v.clave === "basico") err(v.origen, "clave", "VALOR_INVALIDO", `clave: "basico" está reservada (es la columna basico de Escalas)`);
      if (claves.has(v.clave)) err(v.origen, "clave", "DUPLICADO", `clave: el adicional ${v.clave} está repetido en ese tramo`);
      claves.add(v.clave);
      if (!RE_NUMERICO.test(v.valor)) err(v.origen, "valor", "VALOR_INVALIDO", `valor: "${v.valor}" no es un número válido (hasta 12 enteros y 6 decimales)`);
    }
  }
  for (const [cat, tramos] of porCategoria) revisarTramos(`Escala de ${cat}`, tramos);
  for (const c of m.categorias) if (!porCategoria.has(c.codigo)) aviso(c.origen, null, "CATEGORIA_SIN_ESCALA", `La categoría ${c.codigo} no tiene escala: no se podrá liquidar hasta cargarla`);

  // Conceptos
  const codigosPropios = new Set(m.conceptos.map((c) => c.codigo));
  const visibles = new Set([...cx.codigosSistema, ...codigosPropios]);
  const legalesDelArchivo = new Set(m.parametrosLegales.map((p) => p.clave));
  const aplicacionesDe = (codigo: string) => m.aplicaciones.filter((a) => a.concepto === codigo);
  for (const c of m.conceptos) {
    if (!RE_CODIGO_CONCEPTO.test(c.codigo)) err(c.origen, "codigo", "VALOR_INVALIDO", `codigo: "${c.codigo}" no es válido (empieza con un número; letras, números o _; máximo 20)`);
    if (cx.codigosSistema.has(c.codigo)) err(c.origen, "codigo", "CODIGO_DE_SISTEMA", `codigo: ${c.codigo} ya lo usa un concepto de sistema; usá otro código`);
    revisarTramos(`Concepto ${c.codigo}`, c.versiones.map((v) => ({ desde: v.desde, hasta: v.hasta, origen: v.origen })));
    for (const v of c.versiones) {
      const r = validarFormulas({ formula: v.formula, formulaCantidad: v.cantidad, condicion: v.condicion }, { codigoPropio: c.codigo, codigosVisibles: visibles });
      const columna = { formula: "formula", formulaCantidad: "cantidad", condicion: "condicion" } as const;
      for (const e of r.errores) err(v.origen, columna[e.campo], "FORMULA_INVALIDA", `${columna[e.campo]}: ${e.mensaje}`);
      for (const b of v.bases) if (!cx.basesExistentes.has(b.base)) err(v.origen, "bases", "BASE_INEXISTENTE", `bases: la base "${b.base}" no existe (bases: ${[...cx.basesExistentes].sort().join(", ")})`);
      // Advertencias: variables que van a faltar al liquidar.
      const aplic = aplicacionesDe(c.codigo);
      for (const nombre of r.variables) {
        const cl = clasificarVariable(nombre);
        if (cl?.tipo === "param") {
          const sinValor = aplic.filter((a) => !a.parametros.some((p) => p.clave === cl.clave));
          if (aplic.length && sinValor.length) aviso(v.origen, "formula", "PARAMETRO_SIN_VALOR", `${nombre} no tiene valor en ${sinValor.length === aplic.length ? "ningún tramo" : "algún tramo"} de Aplicacion/Parametros concepto: la liquidación va a fallar hasta cargarlo`);
        } else if (cl?.tipo === "legal" && !legalesDelArchivo.has(cl.clave) && !cx.clavesLegalesExistentes.has(cl.clave)) {
          aviso(v.origen, "formula", "LEGAL_SIN_VALOR", `${nombre}: no hay un parámetro legal "${cl.clave}" cargado ni en la planilla: la liquidación va a fallar hasta cargarlo`);
        }
      }
    }
    if (c.activo && !aplicacionesDe(c.codigo).length) aviso(c.origen, null, "CONCEPTO_SIN_APLICACION", `El concepto ${c.codigo} no tiene filas en la hoja Aplicacion: no se liquida hasta aplicarlo al convenio`);
  }

  // Aplicaciones y parámetros
  const porConcepto = new Map<string, Tramo[]>();
  for (const a of m.aplicaciones) {
    if (!codigosPropios.has(a.concepto) && !cx.codigosSistema.has(a.concepto)) {
      err(a.origen, "concepto", "REFERENCIA_INEXISTENTE", `concepto: "${a.concepto}" no está en la hoja Conceptos ni es un concepto de sistema cargado`);
    }
    (porConcepto.get(a.concepto) ?? porConcepto.set(a.concepto, []).get(a.concepto)!).push({ desde: a.desde, hasta: a.hasta, origen: a.origen });
    for (const p of a.parametros) {
      if (!RE_CLAVE.test(p.clave)) err(p.origen, "clave", "VALOR_INVALIDO", `clave: "${p.clave}" no es válida (letras, números y _)`);
      if (!RE_NUMERICO.test(p.valor)) err(p.origen, "valor", "VALOR_INVALIDO", `valor: "${p.valor}" no es un número válido (hasta 12 enteros y 6 decimales)`);
    }
  }
  for (const [codigo, tramos] of porConcepto) revisarTramos(`Aplicación de ${codigo}`, tramos);

  // Parámetros legales
  const porClave = new Map<string, Tramo[]>();
  for (const p of m.parametrosLegales) {
    if (!RE_CLAVE.test(p.clave)) err(p.origen, "clave", "VALOR_INVALIDO", `clave: "${p.clave}" no es válida (letras, números y _, con puntos para agrupar)`);
    if (p.tipo !== "TEXTO" && !RE_NUMERICO.test(p.valor)) err(p.origen, "valor", "VALOR_INVALIDO", `valor: "${p.valor}" no es un número válido (hasta 12 enteros y 6 decimales)`);
    (porClave.get(p.clave) ?? porClave.set(p.clave, []).get(p.clave)!).push({ desde: p.desde, hasta: p.hasta, origen: p.origen });
  }
  for (const [clave, tramos] of porClave) revisarTramos(`Parámetro legal ${clave}`, tramos);

  return { errores, advertencias };
}
