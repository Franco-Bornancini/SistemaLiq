// Piezas comunes de los scripts de carga del catálogo (cargar-convenio-comercio.ts y cargar-sistema-legal.ts):
// reporte del plan, comparaciones y sincronización idempotente de conceptos y parámetros legales.
// No se ejecuta solo.

import { Decimal } from "decimal.js";
import type { Usuario } from "@prisma/client";
import { prisma } from "../src/services/prisma";
import * as convenios from "../src/services/convenios.service";
import * as conceptos from "../src/services/conceptos.service";
import * as parametros from "../src/services/parametros.service";
import { planificarTramo, type Vista } from "../src/services/vigencias";
import { validarFormulas } from "../src/validators/formulas";

export const APLICAR = process.argv.includes("--aplicar");
export const EMAIL_ACTOR = "francobornancini2000@gmail.com";
export const D = (s: string) => new Date(`${s}T00:00:00Z`);
export const DESDE = D("2026-12-01");
export const DESDE_TXT = "2026-12-01";
export const vista: Vista = { idempresa: 0, incluirDemo: true, soloCatalogo: true }; // catálogo global, como lo ve el superadmin sin empresa

export type Param = { clave: string; tipoValor: "IMPORTE" | "PORCENTAJE" | "CANTIDAD" | "BOOLEANO"; valorNumerico: string };
export type TipoConcepto = "REMUNERATIVO" | "NO_REMUNERATIVO" | "APORTE" | "CONTRIBUCION" | "DESCUENTO" | "INFORMATIVO";
export interface DefConcepto {
  codigo: string;
  nombre: string;
  tipo: TipoConcepto;
  formula: string;
  formulaCantidad?: string;
  condicion?: string;
  orden: number;
  bases: string[];
  parametros: Param[];
  activo: boolean;
  imprime?: boolean; // por defecto: verdadero salvo CONTRIBUCION
  observaciones: string;
}
export interface DefParametroLegal { clave: string; descripcion: string; tipoValor: "IMPORTE" | "PORCENTAJE" | "CANTIDAD"; valor: string; fuente: string }

export const igualNum = (a: unknown, b: string | number) => a !== null && a !== undefined && new Decimal(String(a)).eq(new Decimal(String(b)));
export const mismasBases = (existentes: { base: string; signo: number }[], nuevas: string[]) =>
  existentes.length === nuevas.length && nuevas.every((b) => existentes.some((e) => e.base === b && e.signo === 1));
export const mismosParams = (existentes: { clave: string; tipoValor: string; valorNumerico: unknown }[], nuevos: Param[]) =>
  existentes.length === nuevos.length && nuevos.every((n) => existentes.some((e) => e.clave === n.clave && e.tipoValor === n.tipoValor && igualNum(e.valorNumerico, n.valorNumerico)));

/** Sin DATABASE_URL (p. ej. no hay backend/.env) solo se puede planear: todo figura como por crear. */
export const sinBase = () => !process.env.DATABASE_URL;

export class Reporte {
  creados = 0;
  corregidos = 0;
  iguales = 0;
  diferencias: string[] = []; // lo ya cargado que difiere de lo definido: NO se pisa, se informa
  anotar(tipo: "CREAR" | "CORREGIR" | "IGUAL", texto: string) {
    if (tipo === "CREAR") this.creados++;
    else if (tipo === "CORREGIR") this.corregidos++;
    else this.iguales++;
    console.log(`${tipo.padEnd(8)} ${texto}`);
  }
  cierre() {
    console.log(`\nDiferencias con lo ya cargado (NO se pisan): ${this.diferencias.length}`);
    for (const d of this.diferencias) console.log(`  - ${d}`);
    console.log(`\nResumen: ${this.creados} por crear, ${this.corregidos} por corregir, ${this.iguales} ya iguales.`);
    if (!APLICAR) console.log("(En seco: nada se escribió. Para cargar, volver a correr con --aplicar.)");
    else console.log("Carga aplicada. Correrlo de nuevo debe dar 0 por crear y 0 por corregir.");
  }
}

export async function iniciar(): Promise<{ actor: Usuario | null; offline: boolean }> {
  console.log(APLICAR ? "== MODO APLICAR: se escribe en la base ==" : "== MODO EN SECO: no se escribe nada (usar --aplicar para cargar) ==");
  const offline = sinBase();
  if (offline) {
    if (APLICAR) throw new Error("No hay DATABASE_URL (falta backend/.env): no se puede aplicar");
    console.log("AVISO: no hay DATABASE_URL; plan SIN comparar con la base (todo figura como por crear). Solo se validan las fórmulas.\n");
    return { actor: null, offline };
  }
  const actor = await prisma.usuario.findFirst({ where: { email: EMAIL_ACTOR, esSuperadmin: true, activo: true, deletedAt: null } });
  if (!actor) throw new Error(`No se encontró el superadmin ${EMAIL_ACTOR} (activo): no hay actor para la auditoría`);
  console.log(`Actor de auditoría: ${actor.nombreCompleto ?? actor.email} (usuario ${actor.idusuario})\n`);
  return { actor, offline };
}

/** Valida todas las fórmulas de las definiciones (con los códigos propios y los de sistema ya cargados). */
export async function validarDefiniciones(defs: DefConcepto[], codigosVisiblesExtra: Iterable<string>, offline: boolean, alcance: "SISTEMA" | "CONVENIO") {
  const sistema = offline ? new Set<string>() : new Set((await prisma.concepto.findMany({ where: { alcance: "SISTEMA", deletedAt: null }, select: { codigo: true } })).map((c) => c.codigo));
  const propios = new Set(defs.map((c) => c.codigo));
  const visibles = new Set([...sistema, ...propios, ...codigosVisiblesExtra]);
  for (const c of defs) {
    if (alcance === "CONVENIO" && sistema.has(c.codigo)) throw new Error(`El código ${c.codigo} ya lo usa un concepto de sistema`);
    const r = validarFormulas({ formula: c.formula, formulaCantidad: c.formulaCantidad, condicion: c.condicion }, { codigoPropio: c.codigo, codigosVisibles: visibles });
    if (r.errores.length) throw new Error(`Fórmula inválida en ${c.codigo}: ${r.errores.map((e) => `${e.campo}: ${e.mensaje}`).join(" | ")}`);
  }
  const bases = [...new Set(defs.flatMap((d) => d.bases))];
  if (!offline) {
    const hay = await prisma.baseImponible.findMany({ where: { codigo: { in: bases }, deletedAt: null }, select: { codigo: true } });
    if (hay.length !== bases.length) throw new Error(`Faltan bases imponibles en la base de datos (se usan ${bases.join(", ")})`);
  }
  console.log(`Fórmulas validadas con validarFormulas: ${defs.length} conceptos, sin errores.\n`);
}

/**
 * Crea o corrige conceptos, sus versiones y su aplicación a un convenio.
 * - alcance CONVENIO: el concepto es del convenio `idconvenio` y se aplica a él.
 * - alcance SISTEMA: el concepto es global; `idconvenioAplicar` (si hay) es el convenio al que se aplica con los parámetros.
 */
export async function sincronizarConceptos(
  rep: Reporte, actor: Usuario | null, offline: boolean, defs: DefConcepto[],
  alcance: "SISTEMA" | "CONVENIO", idconvenio: number | undefined, idconvenioAplicar: number | undefined,
) {
  const aplicadosActuales = !offline && idconvenioAplicar ? await convenios.listarConvenioConceptos(vista, idconvenioAplicar) : [];
  for (const def of defs) {
    const rotulo = `${def.codigo} ${def.nombre}${def.activo ? "" : " [inactivo]"}`;
    const version = {
      descripcion: def.nombre, tipo: def.tipo, formula: def.formula, formulaCantidad: def.formulaCantidad ?? null, condicion: def.condicion ?? null,
      ordenCalculo: def.orden, imprimeRecibo: def.imprime ?? def.tipo !== "CONTRIBUCION", modoRedondeo: "MATEMATICO" as const, decimalesRedondeo: 2, observaciones: def.observaciones,
      bases: def.bases.map((base) => ({ base, signo: 1 as const })), dependencias: [] as bigint[], vigenteHasta: null,
    };
    const donde = alcance === "CONVENIO" ? { alcance, idconvenio } : { alcance };
    let c = offline || (alcance === "CONVENIO" && !idconvenio) ? null : await prisma.concepto.findFirst({ where: { ...donde, codigo: def.codigo, deletedAt: null } });
    if (!c) {
      rep.anotar("CREAR", `Concepto ${rotulo}: ${def.tipo}, fórmula  ${def.formula}${def.condicion ? `  (si ${def.condicion})` : ""}`);
      if (APLICAR && actor && (alcance === "SISTEMA" || idconvenio)) {
        const r = await conceptos.crearConcepto(actor, vista, { alcance, ...(alcance === "CONVENIO" ? { idconvenio } : {}), codigo: def.codigo, nmconcepto: def.nombre, activo: def.activo, esDemo: false, version: { vigenteDesde: DESDE, ...version } } as Parameters<typeof conceptos.crearConcepto>[2]);
        c = await prisma.concepto.findUniqueOrThrow({ where: { idconcepto: BigInt(String(r.idconcepto)) } });
      }
    } else {
      if (c.nmconcepto !== def.nombre || c.activo !== def.activo || c.esDemo) {
        rep.anotar("CORREGIR", `Concepto ${rotulo}: nombre, estado o esDemo difieren`);
        if (APLICAR && actor) await conceptos.editarConcepto(actor, vista, c.idconcepto, { nmconcepto: def.nombre, activo: def.activo });
      }
      const ver = await prisma.conceptoVersion.findFirst({ where: { idconcepto: c.idconcepto, vigenteDesde: DESDE, deletedAt: null }, include: { bases: { include: { base: { select: { codigo: true } } } } } });
      if (!ver) {
        rep.anotar("CREAR", `Versión de ${rotulo} desde ${DESDE_TXT}`);
        if (APLICAR && actor) await conceptos.crearVersion(actor, vista, c.idconcepto, { vigenteDesde: DESDE, ...version });
      } else {
        const bases = ver.bases.map((b) => ({ base: b.base.codigo, signo: b.signo }));
        const igual = ver.descripcion === def.nombre && ver.tipo === def.tipo && ver.formula === def.formula && (ver.formulaCantidad ?? null) === version.formulaCantidad &&
          (ver.condicion ?? null) === version.condicion && ver.ordenCalculo === def.orden && ver.imprimeRecibo === version.imprimeRecibo && ver.observaciones === def.observaciones && ver.vigenteHasta === null && mismasBases(bases, def.bases);
        if (igual) rep.anotar("IGUAL", `Versión de ${rotulo} desde ${DESDE_TXT}`);
        else {
          rep.anotar("CORREGIR", `Versión de ${rotulo} desde ${DESDE_TXT}: difiere de lo cargado`);
          if (APLICAR && actor) await conceptos.editarVersion(actor, vista, c.idconcepto, ver.idconceptoversion, version);
        }
      }
    }

    if (alcance === "SISTEMA" && !idconvenioAplicar) continue; // sin convenio a mano (o aún no creado): solo el concepto
    const aplicado = c ? aplicadosActuales.find((a) => a.idconcepto === c!.idconcepto && a.vigenteDesde.getTime() === DESDE.getTime()) : undefined;
    const textoParams = def.parametros.length ? def.parametros.map((p) => `param.${p.clave}=${p.valorNumerico}`).join(", ") : "sin parámetros";
    if (!aplicado) {
      rep.anotar("CREAR", `  aplica ${def.codigo} al convenio desde ${DESDE_TXT}: ${textoParams}`);
      if (APLICAR && actor && idconvenioAplicar && c) await convenios.agregarConvenioConcepto(actor, idconvenioAplicar, { idconcepto: c.idconcepto, vigenteDesde: DESDE, vigenteHasta: null, parametros: def.parametros });
    } else if (aplicado.vigenteHasta !== null || !mismosParams(aplicado.parametros, def.parametros)) {
      rep.anotar("CORREGIR", `  aplica ${def.codigo} al convenio: parámetros o fin difieren -> ${textoParams}`);
      if (APLICAR && actor && idconvenioAplicar) await convenios.editarConvenioConcepto(actor, idconvenioAplicar, aplicado.idconvenioconcepto, { vigenteHasta: null, parametros: def.parametros });
    } else rep.anotar("IGUAL", `  aplica ${def.codigo} al convenio: ${textoParams}`);
  }
}

/** Parámetros legales (IMPORTE / PORCENTAJE / CANTIDAD) con vigencia desde DESDE y su fuente. */
export async function sincronizarParametrosLegales(rep: Reporte, actor: Usuario | null, offline: boolean, defs: DefParametroLegal[]) {
  for (const p of defs) {
    const existentes = offline ? [] : await prisma.parametroLegal.findMany({ where: { clave: p.clave, deletedAt: null } });
    const mismo = existentes.find((e) => e.vigenteDesde.getTime() === DESDE.getTime());
    const datos = { descripcion: p.descripcion, tipoValor: p.tipoValor, valorNumerico: p.valor, fuente: p.fuente };
    const rotulo = `legal.${p.clave} = ${p.valor} desde ${DESDE_TXT}`;
    if (!mismo) {
      const { cerrar } = planificarTramo(existentes.map((e) => ({ id: e.idparametro, vigenteDesde: e.vigenteDesde, vigenteHasta: e.vigenteHasta })), { vigenteDesde: DESDE });
      rep.anotar("CREAR", rotulo + (cerrar ? `  [cierra el tramo ${cerrar.id}]` : ""));
      if (APLICAR && actor) await parametros.crearParametro(actor, { clave: p.clave, vigenteDesde: DESDE, vigenteHasta: null, esDemo: false, ...datos });
    } else if (!igualNum(mismo.valorNumerico, p.valor) || mismo.fuente !== p.fuente || mismo.vigenteHasta !== null || mismo.descripcion !== p.descripcion || mismo.tipoValor !== p.tipoValor) {
      rep.anotar("CORREGIR", rotulo);
      if (APLICAR && actor) await parametros.editarParametro(actor, mismo.idparametro, { vigenteHasta: null, ...datos });
    } else rep.anotar("IGUAL", rotulo);
  }
}
