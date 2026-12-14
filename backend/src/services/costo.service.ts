import type { Usuario } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "./prisma";
import { registrarConsultaSensible } from "./auditoria.service";
import { armarCostoLegajo, sumarCostos, type CostoLegajo, type ItemCosto } from "../liquidacion/costo";
import { noEncontrado } from "../utils/errores";

// Costo laboral por legajo y por liquidación (apertura de neto, bruto, aportes y contribuciones).
// Lee solo lo congelado de la liquidación (totales e ítems). Lo único "vivo" es la etiqueta `costo:` de las
// observaciones del concepto, que sirve para agrupar (ver liquidacion/costo.ts); no cambia ningún importe.
const txt = (d: { toFixed(): string } | null | undefined) => (d ? d.toFixed() : "0");
const etiquetaPeriodo = (p: { anio: number; mes: number }) => `${String(p.mes).padStart(2, "0")}/${p.anio}`;

async function liquidacionDeEmpresa(idempresa: number, id: bigint) {
  const l = await prisma.liquidacion.findFirst({ where: { idliquidacion: id, idempresa }, include: { periodo: true } });
  if (!l) throw noEncontrado("Liquidación");
  return l;
}

type LegajoConItems = Awaited<ReturnType<typeof legajosConItems>>[number];

function legajosConItems(id: bigint, idll?: bigint) {
  return prisma.liquidacionLegajo.findMany({
    where: { idliquidacion: id, estado: "CALCULADO", ...(idll ? { idliquidacionlegajo: idll } : {}) },
    orderBy: { nrolegajo: "asc" },
    include: { items: { where: { tipo: { in: ["APORTE", "DESCUENTO", "CONTRIBUCION"] } }, orderBy: { orden: "asc" } } },
  });
}

async function observacionesPorVersion(filas: LegajoConItems[]) {
  const ids = [...new Set(filas.flatMap((f) => f.items.map((i) => i.idconceptoversion)).filter((x): x is bigint => x != null))];
  if (ids.length === 0) return new Map<string, string | null>();
  const vs = await prisma.conceptoVersion.findMany({ where: { idconceptoversion: { in: ids } }, select: { idconceptoversion: true, observaciones: true } });
  return new Map(vs.map((v) => [String(v.idconceptoversion), v.observaciones]));
}

function costoDe(f: LegajoConItems, obs: Map<string, string | null>): CostoLegajo {
  const items: ItemCosto[] = f.items.map((i) => ({
    codigo: i.codigo, descripcion: i.descripcion, tipo: i.tipo, importe: txt(i.importe),
    observaciones: i.idconceptoversion != null ? obs.get(String(i.idconceptoversion)) ?? null : null,
  }));
  return armarCostoLegajo(
    { totalRemunerativo: txt(f.totalRemunerativo), totalNoRemunerativo: txt(f.totalNoRemunerativo), totalDescuentos: txt(f.totalDescuentos), neto: txt(f.neto), totalContribuciones: txt(f.totalContribuciones) },
    items
  );
}

export async function costoLiquidacion(actor: Usuario, idempresa: number, id: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const filas = await legajosConItems(id);
  const obs = await observacionesPorVersion(filas);
  const legajos = filas.map((f) => ({ idliquidacionlegajo: f.idliquidacionlegajo, nrolegajo: f.nrolegajo, apellidoNombre: f.apellidoNombre, ...costoDe(f, obs) }));
  await registrarConsultaSensible(actor, "Liquidaciones", id, { idempresa, entidadNombre: `Costo laboral ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`, que: "consultar_costo_liquidacion", ip });
  const { grupos, ...totales } = sumarCostos(legajos);
  return { idliquidacion: id, estado: liq.estado, legajos: legajos.length, totales, grupos, porLegajo: legajos.map(({ detalle: _d, ...r }) => r) };
}

export async function costoLegajoLiquidado(actor: Usuario, idempresa: number, id: bigint, idll: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const [fila] = await legajosConItems(id, idll);
  if (!fila) throw noEncontrado("Legajo liquidado");
  const obs = await observacionesPorVersion([fila]);
  await registrarConsultaSensible(actor, "Liquidaciones", id, { idempresa, entidadNombre: `Costo laboral legajo ${fila.nrolegajo} ${etiquetaPeriodo(liq.periodo)}`, que: "consultar_costo_legajo", ip });
  return { idliquidacion: id, idliquidacionlegajo: fila.idliquidacionlegajo, nrolegajo: fila.nrolegajo, apellidoNombre: fila.apellidoNombre, ...costoDe(fila, obs) };
}

export async function exportarCostoXlsx(actor: Usuario, idempresa: number, id: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const filas = await legajosConItems(id);
  const obs = await observacionesPorVersion(filas);
  const costos = filas.map((f) => ({ f, c: costoDe(f, obs) }));
  const total = sumarCostos(costos.map((x) => x.c));
  await registrarConsultaSensible(actor, "Liquidaciones", id, { idempresa, entidadNombre: `Exportación costo laboral ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`, que: "exportar_costo_laboral", ip });

  const wb = new ExcelJS.Workbook();
  wb.creator = "VETRIA";
  const n = (v: string) => Number(v);
  const hoja = (nombre: string, cols: Array<{ header: string; key: string; width: number; money?: boolean }>) => {
    const ws = wb.addWorksheet(nombre);
    ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: "#,##0.00" } : {} }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    return ws;
  };
  const wsR = hoja("Resumen", [{ header: "Concepto", key: "c", width: 44 }, { header: "Trabajador", key: "t", width: 18, money: true }, { header: "Empleador", key: "e", width: 18, money: true }, { header: "Total", key: "total", width: 18, money: true }]);
  for (const [c, v] of [["Remunerativo", total.remunerativo], ["No remunerativo", total.noRemunerativo], ["Bruto", total.bruto], ["Aportes y descuentos del trabajador", total.descuentos], ["Neto", total.neto], ["Contribuciones del empleador", total.contribuciones], ["Costo total del empleador", total.costoTotal]] as const) wsR.addRow({ c, total: n(v) });
  wsR.addRow({});
  wsR.addRow({ c: "Apertura por grupo" }).font = { bold: true };
  for (const g of total.grupos) wsR.addRow({ c: g.etiqueta, t: n(g.trabajador), e: n(g.empleador), total: n(g.total) });
  const wsL = hoja("Legajos", [
    { header: "Legajo", key: "nro", width: 9 }, { header: "Apellido y nombre", key: "nombre", width: 32 }, { header: "Remunerativo", key: "rem", width: 16, money: true }, { header: "No remunerativo", key: "nr", width: 16, money: true },
    { header: "Bruto", key: "bruto", width: 16, money: true }, { header: "Aportes y descuentos", key: "desc", width: 18, money: true }, { header: "Neto", key: "neto", width: 16, money: true },
    { header: "Contribuciones", key: "contrib", width: 16, money: true }, { header: "Costo total", key: "costo", width: 16, money: true },
  ]);
  for (const { f, c } of costos) wsL.addRow({ nro: f.nrolegajo, nombre: f.apellidoNombre, rem: n(c.remunerativo), nr: n(c.noRemunerativo), bruto: n(c.bruto), desc: n(c.descuentos), neto: n(c.neto), contrib: n(c.contribuciones), costo: n(c.costoTotal) });
  const wsD = hoja("Detalle", [{ header: "Legajo", key: "nro", width: 9 }, { header: "Apellido y nombre", key: "nombre", width: 32 }, { header: "Código", key: "codigo", width: 10 }, { header: "Concepto", key: "desc", width: 38 }, { header: "Lado", key: "lado", width: 12 }, { header: "Grupo", key: "grupo", width: 20 }, { header: "Importe", key: "importe", width: 16, money: true }]);
  for (const { f, c } of costos) for (const d of c.detalle) wsD.addRow({ nro: f.nrolegajo, nombre: f.apellidoNombre, codigo: d.codigo, desc: d.descripcion, lado: d.lado, grupo: d.grupo, importe: n(d.importe) });
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), nombre: `costo-laboral-${liq.periodo.anio}-${String(liq.periodo.mes).padStart(2, "0")}-${liq.nro}.xlsx` };
}
