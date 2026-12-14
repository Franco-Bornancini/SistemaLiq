import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import * as convenios from "./convenios.service";
import * as conceptos from "./conceptos.service";
import * as parametros from "./parametros.service";
import { crearEnCatalogoGeneral } from "./catalogosGenerales.service";
import type { Vista } from "./vigencias";
import { noEncontrado, ServiceError } from "../utils/errores";
import { escribirPlanilla } from "../convenios-excel/escribir";
import type { ModeloAplicacion, ModeloConvenio, ModeloParametroLegal, ModeloVersion, Problema } from "../convenios-excel/formato";
import { NOMBRE_FORMATO, VERSION_FORMATO } from "../convenios-excel/formato";
import { leerPlanillaConvenio } from "../convenios-excel/leer";
import {
  huellaDelPlan, modeloDesdeEstado, planificarImportacion, resumirPlan, sinOperaciones,
  type EstadoCatalogo, type ItemConOperacion, type Operacion,
} from "../convenios-excel/planificar";
import { validarModelo } from "../convenios-excel/validar";

// Exportar e importar un convenio completo desde la planilla Excel de formato fijo (docs/convenios-excel-formato.md).
// Todo es catálogo GLOBAL: las rutas exigen catalogo.ver (descargar) o catalogo.editar (subir y aplicar).
// La importación siempre pasa por una vista previa; aplicar recalcula el plan y exige que coincida con la huella
// que el usuario vio. Se escribe con los servicios existentes (cada uno valida y audita).

const vista: Vista = { idempresa: 0, incluirDemo: true, soloCatalogo: true };
const num = (x: unknown) => new Decimal(String(x)).toFixed();
const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

// ---------------------------------------------------------------------------
// Lectura del catálogo
// ---------------------------------------------------------------------------

export interface CatalogoLeido extends EstadoCatalogo {
  basesExistentes: Set<string>;
}

export async function cargarEstado(codigoConvenio: string | null, idconvenio?: number): Promise<CatalogoLeido> {
  const [sindicatos, sistema, bases, legales] = await Promise.all([
    prisma.sindicato.findMany({ where: { deletedAt: null, codigo: { not: null } } }),
    prisma.concepto.findMany({ where: { alcance: "SISTEMA", deletedAt: null }, select: { codigo: true } }),
    prisma.baseImponible.findMany({ where: { deletedAt: null }, select: { codigo: true } }),
    prisma.parametroLegal.findMany({ where: { deletedAt: null }, orderBy: [{ clave: "asc" }, { vigenteDesde: "asc" }] }),
  ]);

  const parametrosLegales = new Map<string, ModeloParametroLegal[]>();
  for (const p of legales) {
    const lista = parametrosLegales.get(p.clave) ?? [];
    lista.push({
      clave: p.clave, tipo: p.tipoValor, valor: p.tipoValor === "TEXTO" ? (p.valorTexto ?? "") : num(p.valorNumerico ?? 0),
      descripcion: p.descripcion, fuente: p.fuente, desde: dia(p.vigenteDesde)!, hasta: dia(p.vigenteHasta),
    });
    parametrosLegales.set(p.clave, lista);
  }

  const c = await prisma.convenio.findFirst({
    where: { deletedAt: null, ...(idconvenio !== undefined ? { idconvenio } : { codigo: codigoConvenio ?? "" }) },
    include: {
      sindicato: true,
      categorias: { where: { deletedAt: null }, include: { escalas: { where: { deletedAt: null }, include: { valores: true } } } },
      conceptos: {
        where: { deletedAt: null, alcance: "CONVENIO" },
        include: { versiones: { where: { deletedAt: null }, include: { bases: { include: { base: { select: { codigo: true } } } } } } },
      },
    },
  });
  const aplicadas = c
    ? await prisma.convenioConcepto.findMany({ where: { idconvenio: c.idconvenio, deletedAt: null, concepto: { deletedAt: null } }, include: { concepto: { select: { codigo: true } }, parametros: true } })
    : [];

  const mapaSind = new Map(sindicatos.map((s) => [s.codigo!.toLowerCase(), { codigo: s.codigo!, nombre: s.nmsindicato, sigla: s.sigla, cuit: s.cuit }]));
  return {
    sindicatos: mapaSind,
    sistema: new Set(sistema.map((s) => s.codigo)),
    basesExistentes: new Set(bases.map((b) => b.codigo)),
    parametrosLegales,
    convenio: !c
      ? null
      : {
          id: c.idconvenio,
          datos: { codigo: c.codigo, nombre: c.nmconvenio, rubro: c.rubro, sindicato: c.sindicato?.codigo ?? null, activo: c.activo },
          categorias: [...c.categorias].sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((x) => ({ codigo: x.codigo, nombre: x.nmcategoria, orden: x.orden, activa: x.activa })),
          escalas: c.categorias.flatMap((cat) =>
            cat.escalas.map((e) => ({
              categoria: cat.codigo, desde: dia(e.vigenteDesde)!, hasta: dia(e.vigenteHasta), basico: num(e.basico), tipoValor: e.tipoValor, fuente: e.origen,
              valores: e.valores.map((v) => ({ clave: v.clave, descripcion: v.descripcion, tipo: v.tipoValor as "IMPORTE", valor: num(v.valor) })),
            }))
          ),
          conceptos: c.conceptos.map((k) => ({
            codigo: k.codigo, nombre: k.nmconcepto, activo: k.activo,
            versiones: k.versiones.map((v) => ({
              desde: dia(v.vigenteDesde)!, hasta: dia(v.vigenteHasta), tipo: v.tipo, formula: v.formula ?? "", cantidad: v.formulaCantidad, condicion: v.condicion, orden: v.ordenCalculo,
              imprime: v.imprimeRecibo, redondeo: v.modoRedondeo, decimales: v.decimalesRedondeo, observaciones: v.observaciones,
              bases: v.bases.map((b) => ({ base: b.base.codigo, signo: b.signo === -1 ? (-1 as const) : (1 as const) })),
            })),
          })),
          aplicaciones: aplicadas.map((a) => ({
            concepto: a.concepto.codigo, desde: dia(a.vigenteDesde)!, hasta: dia(a.vigenteHasta),
            parametros: a.parametros.map((p) => ({ clave: p.clave, tipo: p.tipoValor as "IMPORTE", valor: num(p.valorNumerico ?? 0) })),
          })),
        },
  };
}

// ---------------------------------------------------------------------------
// Descargas
// ---------------------------------------------------------------------------

export async function plantilla(ejemplo: "comercio" | null): Promise<{ buffer: Buffer; nombre: string }> {
  if (ejemplo === "comercio") {
    // Import dinámico: el ejemplo se arma desde los scripts de carga y el servidor no los carga si nadie lo pide.
    const { modeloEjemploComercio } = await import("../convenios-excel/ejemploComercio.js");
    return { buffer: await escribirPlanilla(modeloEjemploComercio(), { origen: "Ejemplo del formato: Comercio (CCT 130/75). No es el catálogo oficial" }), nombre: "plantilla-convenio-ejemplo-comercio.xlsx" };
  }
  return { buffer: await escribirPlanilla(null, { origen: "Plantilla vacía" }), nombre: "plantilla-convenio.xlsx" };
}

export async function exportarConvenio(idconvenio: number, legales: "usados" | "todos" = "usados"): Promise<{ buffer: Buffer; nombre: string }> {
  const estado = await cargarEstado(null, idconvenio);
  const modelo = modeloDesdeEstado(estado, { legales });
  if (!modelo) throw noEncontrado("Convenio");
  const seguro = modelo.convenio.codigo.replace(/[^A-Za-z0-9_-]+/g, "_");
  return { buffer: await escribirPlanilla(modelo, { origen: `Exportada del convenio ${modelo.convenio.codigo} el ${new Date().toISOString().slice(0, 10)}` }), nombre: `convenio-${seguro}.xlsx` };
}

// ---------------------------------------------------------------------------
// Vista previa
// ---------------------------------------------------------------------------

export interface RespuestaPlan {
  formato: { nombre: string; version: number };
  archivo: { nombre: string; bytes: number; sha256: string };
  huella: string | null;
  convenio: { codigo: string; nombre: string; existe: boolean; idconvenio: number | null } | null;
  aplicable: boolean;
  resumen: { crear: number; corregir: number; igual: number; difiere: number; rechazar: number; advertencias: number };
  items: ReturnType<typeof sinOperaciones>;
  errores: Problema[];
  advertencias: Problema[];
}

interface PlanInterno {
  respuesta: RespuestaPlan;
  items: ItemConOperacion[];
  modelo: ModeloConvenio | null;
}

async function calcularPlan(buf: Buffer, nombre: string): Promise<PlanInterno> {
  const hash = sha256(buf);
  const lectura = await leerPlanillaConvenio(buf, nombre);
  const errores = [...lectura.errores];
  const advertencias = [...lectura.advertencias];
  let items: ItemConOperacion[] = [];
  let existe = false;
  let idconvenio: number | null = null;

  if (lectura.modelo) {
    const estado = await cargarEstado(lectura.modelo.convenio.codigo);
    const val = validarModelo(lectura.modelo, {
      codigosSistema: estado.sistema,
      basesExistentes: estado.basesExistentes,
      clavesLegalesExistentes: new Set(estado.parametrosLegales.keys()),
    });
    errores.push(...val.errores);
    advertencias.push(...val.advertencias);
    if (!errores.length) {
      const plan = planificarImportacion(lectura.modelo, estado);
      errores.push(...plan.errores);
      items = plan.items;
    }
    existe = !!estado.convenio;
    idconvenio = estado.convenio?.id ?? null;
  }

  const aplicable = lectura.modelo !== null && errores.length === 0;
  const visibles = sinOperaciones(items);
  const r = resumirPlan(visibles);
  return {
    items,
    modelo: lectura.modelo,
    respuesta: {
      formato: { nombre: NOMBRE_FORMATO, version: VERSION_FORMATO },
      archivo: { nombre, bytes: buf.length, sha256: hash },
      huella: aplicable ? huellaDelPlan(hash, visibles) : null,
      convenio: lectura.modelo ? { codigo: lectura.modelo.convenio.codigo, nombre: lectura.modelo.convenio.nombre, existe, idconvenio } : null,
      aplicable,
      resumen: { ...r, rechazar: errores.length, advertencias: advertencias.length },
      items: visibles,
      errores,
      advertencias,
    },
  };
}

/** En seco: nunca escribe. */
export async function vistaPrevia(buf: Buffer, nombre: string): Promise<RespuestaPlan> {
  return (await calcularPlan(buf, nombre)).respuesta;
}

// ---------------------------------------------------------------------------
// Aplicar
// ---------------------------------------------------------------------------

const versionInput = (v: ModeloVersion, dependencias: bigint[] = []) => ({
  descripcion: "", // se completa abajo con el nombre del concepto
  tipo: v.tipo,
  formula: v.formula,
  formulaCantidad: v.cantidad,
  condicion: v.condicion,
  ordenCalculo: v.orden,
  imprimeRecibo: v.imprime,
  modoRedondeo: v.redondeo,
  decimalesRedondeo: v.decimales,
  observaciones: v.observaciones,
  bases: v.bases.map((b) => ({ base: b.base, signo: b.signo })),
  dependencias,
  vigenteHasta: v.hasta ? D(v.hasta) : null,
});
const paramsInput = (a: ModeloAplicacion) => a.parametros.map((p) => ({ clave: p.clave, tipoValor: p.tipo, valorNumerico: p.valor }));

class Ejecutor {
  idconvenio: number | null = null;
  private categorias = new Map<string, number>();
  private conceptosPropios = new Map<string, bigint>();
  private nombres = new Map<string, string>();
  constructor(private actor: Usuario, private codigoConvenio: string, private modelo: ModeloConvenio) {
    for (const c of modelo.conceptos) this.nombres.set(c.codigo, c.nombre);
  }

  private async convenioId() {
    if (this.idconvenio === null) {
      const c = await prisma.convenio.findFirst({ where: { codigo: this.codigoConvenio, deletedAt: null } });
      if (!c) throw new ServiceError(`El convenio ${this.codigoConvenio} no existe`, 409);
      this.idconvenio = c.idconvenio;
    }
    return this.idconvenio;
  }
  private async categoriaId(codigo: string) {
    let id = this.categorias.get(codigo);
    if (id === undefined) {
      const c = await prisma.convenioCategoria.findFirst({ where: { idconvenio: await this.convenioId(), codigo, deletedAt: null } });
      if (!c) throw new ServiceError(`La categoría ${codigo} no existe`, 409);
      id = c.idcategoria;
      this.categorias.set(codigo, id);
    }
    return id;
  }
  /** Concepto del convenio o de sistema, por código. */
  private async conceptoId(codigo: string) {
    let id = this.conceptosPropios.get(codigo);
    if (id === undefined) {
      const idconvenio = await this.convenioId();
      const c = await prisma.concepto.findFirst({ where: { codigo, deletedAt: null, OR: [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", idconvenio }] } });
      if (!c) throw new ServiceError(`El concepto ${codigo} no existe`, 409);
      id = c.idconcepto;
      this.conceptosPropios.set(codigo, id);
    }
    return id;
  }
  private conVersion(codigo: string, v: ModeloVersion, dependencias: bigint[] = []) {
    return { ...versionInput(v, dependencias), descripcion: this.nombres.get(codigo) ?? codigo };
  }

  async ejecutar(op: Operacion) {
    const a = this.actor;
    switch (op.tipo) {
      case "sindicato.crear":
        await crearEnCatalogoGeneral(a, "sindicatos", { nmsindicato: op.datos.nombre, codigo: op.datos.codigo, ...(op.datos.sigla ? { sigla: op.datos.sigla } : {}), ...(op.datos.cuit ? { cuit: op.datos.cuit } : {}) });
        break;
      case "convenio.crear": {
        const sind = op.datos.sindicato ? await prisma.sindicato.findFirst({ where: { deletedAt: null, codigo: { equals: op.datos.sindicato, mode: "insensitive" } } }) : null;
        const c = await convenios.guardarConvenio(a, { codigo: op.datos.codigo, nmconvenio: op.datos.nombre, rubro: op.datos.rubro, idsindicato: sind?.idsindicato ?? null, activo: op.datos.activo, esDemo: false });
        this.idconvenio = c.idconvenio;
        break;
      }
      case "convenio.asignarSindicato": {
        const idconvenio = await this.convenioId();
        const c = await prisma.convenio.findFirstOrThrow({ where: { idconvenio } });
        const sind = await prisma.sindicato.findFirst({ where: { deletedAt: null, codigo: { equals: op.sindicato, mode: "insensitive" } } });
        if (!sind) throw new ServiceError(`El sindicato ${op.sindicato} no existe`, 409);
        await convenios.guardarConvenio(a, { codigo: c.codigo, nmconvenio: c.nmconvenio, rubro: c.rubro, idsindicato: sind.idsindicato, activo: c.activo, esDemo: c.esDemo }, idconvenio);
        break;
      }
      case "categoria.crear": {
        const c = await convenios.guardarCategoria(a, await this.convenioId(), { codigo: op.datos.codigo, nmcategoria: op.datos.nombre, orden: op.datos.orden, activa: op.datos.activa });
        this.categorias.set(op.datos.codigo, c.idcategoria);
        break;
      }
      case "escala.crear":
        await convenios.crearEscala(a, await this.convenioId(), await this.categoriaId(op.datos.categoria), {
          vigenteDesde: D(op.datos.desde), vigenteHasta: op.datos.hasta ? D(op.datos.hasta) : null, basico: op.datos.basico, tipoValor: op.datos.tipoValor, origen: op.datos.fuente,
          valores: op.datos.valores.map((v) => ({ clave: v.clave, descripcion: v.descripcion, tipoValor: v.tipo, valor: v.valor })),
        });
        break;
      case "concepto.crear": {
        const idconvenio = await this.convenioId();
        const r = await conceptos.crearConcepto(a, vista, {
          alcance: "CONVENIO", idconvenio, codigo: op.codigo, nmconcepto: op.nombre, activo: op.activo, esDemo: false,
          version: { vigenteDesde: D(op.version.desde), ...this.conVersion(op.codigo, op.version) },
        });
        this.conceptosPropios.set(op.codigo, BigInt(String(r.idconcepto)));
        break;
      }
      case "concepto.editar":
        await conceptos.editarConcepto(a, vista, await this.conceptoId(op.codigo), { nmconcepto: op.nombre, activo: op.activo });
        break;
      case "version.crear":
        await conceptos.crearVersion(a, vista, await this.conceptoId(op.concepto), { vigenteDesde: D(op.version.desde), ...this.conVersion(op.concepto, op.version) });
        break;
      case "version.editar": {
        const idconcepto = await this.conceptoId(op.concepto);
        const previa = await prisma.conceptoVersion.findFirst({ where: { idconcepto, vigenteDesde: D(op.version.desde), deletedAt: null }, include: { dependencias: true } });
        if (!previa) throw new ServiceError(`La versión de ${op.concepto} desde ${op.version.desde} no existe`, 409);
        // Las dependencias declaradas a mano se conservan (la planilla no las expresa; el motor ya las deduce de las fórmulas).
        await conceptos.editarVersion(a, vista, idconcepto, previa.idconceptoversion, this.conVersion(op.concepto, op.version, previa.dependencias.map((d) => d.idconceptodepende)));
        break;
      }
      case "aplicacion.crear":
        await convenios.agregarConvenioConcepto(a, await this.convenioId(), {
          idconcepto: await this.conceptoId(op.datos.concepto), vigenteDesde: D(op.datos.desde), vigenteHasta: op.datos.hasta ? D(op.datos.hasta) : null, parametros: paramsInput(op.datos),
        });
        break;
      case "aplicacion.editar": {
        const idconvenio = await this.convenioId();
        const previa = await prisma.convenioConcepto.findFirst({ where: { idconvenio, idconcepto: await this.conceptoId(op.datos.concepto), vigenteDesde: D(op.datos.desde), deletedAt: null } });
        if (!previa) throw new ServiceError(`La aplicación de ${op.datos.concepto} desde ${op.datos.desde} no existe`, 409);
        await convenios.editarConvenioConcepto(a, idconvenio, previa.idconvenioconcepto, { vigenteHasta: op.datos.hasta ? D(op.datos.hasta) : null, parametros: paramsInput(op.datos) });
        break;
      }
      case "legal.crear":
        await parametros.crearParametro(a, {
          clave: op.datos.clave, descripcion: op.datos.descripcion, tipoValor: op.datos.tipo, fuente: op.datos.fuente, vigenteDesde: D(op.datos.desde), vigenteHasta: op.datos.hasta ? D(op.datos.hasta) : null, esDemo: false,
          ...(op.datos.tipo === "TEXTO" ? { valorTexto: op.datos.valor } : { valorNumerico: op.datos.valor }),
        });
        break;
    }
  }
}

export interface ResultadoAplicacion {
  aplicado: true;
  convenio: { idconvenio: number | null; codigo: string };
  resumen: RespuestaPlan["resumen"];
  items: (ReturnType<typeof sinOperaciones>[number] & { estado: "OK" | "SIN_CAMBIOS" | "OMITIDO" })[];
}

export async function aplicarImportacion(actor: Usuario, buf: Buffer, nombre: string, opciones: { huella: string; omitirCorrecciones?: boolean }): Promise<ResultadoAplicacion> {
  const plan = await calcularPlan(buf, nombre);
  const r = plan.respuesta;
  if (!r.aplicable || !plan.modelo) throw new ServiceError(`La planilla tiene ${r.errores.length} error(es): corregilos y revisá la vista previa antes de aplicar`, 400);
  if (!opciones.huella || opciones.huella !== r.huella) {
    throw new ServiceError("La vista previa ya no coincide con el archivo o con el catálogo (puede haber cambiado desde que la revisaste). Volvé a subir la planilla y revisá la vista previa", 409);
  }

  const omitir = opciones.omitirCorrecciones === true;
  const ejecutor = new Ejecutor(actor, plan.modelo.convenio.codigo, plan.modelo);
  const existente = r.convenio?.idconvenio ?? null;
  ejecutor.idconvenio = existente;
  const salida: ResultadoAplicacion["items"] = [];
  let hechas = 0;
  const total = plan.items.filter((i) => i.operacion && !(omitir && i.accion === "CORREGIR")).length;
  const registrar = async (resultado: string) =>
    registrarActividad(prisma, actor, "IMPORTACION", "Convenios", ejecutor.idconvenio ?? 0, {
      entidadNombre: `Importación de planilla de convenio ${plan.modelo!.convenio.codigo}`,
      cambios: { archivo: nombre, sha256: r.archivo.sha256, resultado, omitirCorrecciones: omitir, resumen: r.resumen, aplicados: hechas },
    });

  for (const item of plan.items) {
    const { operacion, ...visible } = item;
    if (!operacion) {
      salida.push({ ...visible, estado: "SIN_CAMBIOS" });
      continue;
    }
    if (omitir && item.accion === "CORREGIR") {
      salida.push({ ...visible, estado: "OMITIDO" });
      continue;
    }
    try {
      await ejecutor.ejecutar(operacion);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await registrar(`FALLO en ${item.elemento}`).catch(() => undefined);
      throw new ServiceError(`Falló «${item.elemento}» (${item.hoja}${item.fila ? `, fila ${item.fila}` : ""}): ${msg}. Se aplicaron ${hechas} de ${total} cambios; volvé a aplicar la misma planilla para continuar (es idempotente)`, e instanceof ServiceError ? e.statusCode : 500);
    }
    hechas++;
    salida.push({ ...visible, estado: "OK" });
  }
  await registrar("OK");
  return { aplicado: true, convenio: { idconvenio: ejecutor.idconvenio, codigo: plan.modelo.convenio.codigo }, resumen: r.resumen, items: salida };
}
