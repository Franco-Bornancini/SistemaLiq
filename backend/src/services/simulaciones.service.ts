import { prisma } from "./prisma";
import { cargarDatosReglas } from "../liquidacion/calculo";
import { simularLiquidacion, ultimoDiaDelMes, type ContextoSimulacion, type EntradaSimulacion } from "../liquidacion/simulacion";
import { noEncontrado } from "../utils/errores";

// Simulador de costo: SOLO LECTURA. Lee convenio, categoría, conceptos, escala y parámetros vigentes de la empresa activa
// y calcula en memoria. No crea legajos, liquidaciones, recibos ni novedades, y no escribe auditoría (no hay datos personales).

export async function simular(idempresa: number, e: EntradaSimulacion) {
  const convenio = await prisma.convenio.findFirst({ where: { idconvenio: e.idconvenio, deletedAt: null, activo: true }, select: { idconvenio: true, codigo: true, nmconvenio: true } });
  if (!convenio) throw noEncontrado("Convenio");
  const categoria = await prisma.convenioCategoria.findFirst({ where: { idcategoria: e.idcategoria, idconvenio: e.idconvenio, deletedAt: null, activa: true }, select: { idcategoria: true, codigo: true, nmcategoria: true } });
  if (!categoria) throw noEncontrado("Categoría");

  const datos = await cargarDatosReglas(idempresa, [e.idconvenio], [e.idcategoria]);

  const fecha = new Date(`${ultimoDiaDelMes(e.anio, e.mes)}T00:00:00.000Z`);
  const idsVersion = datos.conceptos.flatMap((c) => c.versiones.map((v) => BigInt(v.idconceptoversion)));
  const [versiones, pendientes] = await Promise.all([
    idsVersion.length ? prisma.conceptoVersion.findMany({ where: { idconceptoversion: { in: idsVersion } }, select: { idconceptoversion: true, observaciones: true } }) : [],
    // La fuente de un parámetro cargado como provisorio dice "PENDIENTE de validar".
    prisma.parametroLegal.findMany({
      where: { deletedAt: null, vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }], fuente: { contains: "PENDIENTE", mode: "insensitive" } },
      select: { clave: true },
    }),
  ]);

  const ctx: ContextoSimulacion = {
    idempresa,
    convenio,
    categoria,
    datos,
    observaciones: new Map(versiones.map((v) => [String(v.idconceptoversion), v.observaciones])),
    clavesProvisorias: [...new Set(pendientes.map((p) => p.clave))],
  };
  return simularLiquidacion(ctx, e);
}
