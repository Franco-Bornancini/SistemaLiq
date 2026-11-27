import { Router, type Response } from "express";
import { z } from "zod";
import * as liq from "../services/liquidaciones.service";
import { requireModulo, requirePermiso } from "../middleware/permisos.middleware";

// Liquidación de sueldos: crear, calcular (preliquidación), revisar con trazabilidad,
// cerrar (numera los recibos), reabrir con motivo, anular, recibos en PDF y reportes.
// Todo cuelga de la empresa activa; lo de otra empresa responde 404.
const router = Router();
const idBig = z.coerce.bigint().positive();
const emp = (req: { empresaActiva?: { idempresa: number } }) => req.empresaActiva!.idempresa;
const soloLiquidacion = requireModulo("LIQUIDACION");
const soloReportes = requireModulo("REPORTES");

function enviarArchivo(res: Response, buffer: Buffer, nombre: string, tipo: string) {
  res.set({
    "Content-Type": tipo,
    "Content-Disposition": `attachment; filename="${nombre.replace(/[^\w.\-]/g, "_")}"`,
    "Content-Length": String(buffer.length),
    // Datos salariales: nada queda en cachés intermedias ni en el navegador.
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(buffer);
}

// --- Liquidaciones ----------------------------------------------------------------------------

router.get("/liquidaciones", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) => {
  const { idperiodo } = z.object({ idperiodo: idBig.optional() }).parse(req.query);
  res.json(await liq.listarLiquidaciones(emp(req), idperiodo));
});

router.post("/liquidaciones", soloLiquidacion, requirePermiso("liquidaciones.calcular"), async (req, res) => {
  const body = z
    .object({
      idperiodo: idBig,
      tipo: z.enum(["ORDINARIA", "COMPLEMENTARIA", "SAC", "VACACIONES", "FINAL", "RETROACTIVO"]).default("ORDINARIA"),
      fechaPago: z.coerce.date().nullish(),
      fechaReglas: z.coerce.date().nullish(),
      descripcion: z.string().trim().max(200).nullish(),
    })
    .parse(req.body);
  res.status(201).json(await liq.crearLiquidacion(req.usuario!, emp(req), body));
});

router.get("/liquidaciones/:id", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) =>
  res.json(await liq.obtenerLiquidacion(emp(req), idBig.parse(req.params.id)))
);

// Reglas exactas con las que se calculó (conceptos, fórmulas, parámetros, escalas) y su hash.
router.get("/liquidaciones/:id/snapshot", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) =>
  res.json(await liq.obtenerSnapshot(emp(req), idBig.parse(req.params.id)))
);

router.post("/liquidaciones/:id/calcular", soloLiquidacion, requirePermiso("liquidaciones.calcular"), async (req, res) =>
  res.json(await liq.calcular(req.usuario!, emp(req), idBig.parse(req.params.id)))
);

router.get("/liquidaciones/:id/legajos", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) => {
  const f = z
    .object({
      q: z.string().trim().optional(),
      estado: z.enum(["CALCULADO", "CON_ERROR", "EXCLUIDO"]).optional(),
      pagina: z.coerce.number().int().positive().optional(),
      limite: z.coerce.number().int().positive().max(500).optional(),
    })
    .parse(req.query);
  res.json(await liq.listarLegajosLiquidados(emp(req), idBig.parse(req.params.id), f));
});

router.get("/liquidaciones/:id/legajos/:idll", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) =>
  res.json(await liq.detalleLegajoLiquidado(emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idll)))
);

router.get("/liquidaciones/:id/comparacion", soloLiquidacion, requirePermiso("liquidaciones.ver"), async (req, res) => {
  const { umbral } = z.object({ umbral: z.string().regex(/^\d+(\.\d+)?$/).optional() }).parse(req.query);
  res.json(await liq.comparacion(emp(req), idBig.parse(req.params.id), umbral));
});

router.post("/liquidaciones/:id/cerrar", soloLiquidacion, requirePermiso("liquidaciones.cerrar"), async (req, res) => {
  const { omitirConError } = z.object({ omitirConError: z.boolean().optional() }).parse(req.body ?? {});
  res.json(await liq.cerrar(req.usuario!, emp(req), idBig.parse(req.params.id), { omitirConError }));
});

const motivo = z.object({ motivo: z.string().trim().min(5, "Indicá el motivo") });

router.post("/liquidaciones/:id/reabrir", soloLiquidacion, requirePermiso("liquidaciones.reabrir"), async (req, res) => {
  await liq.reabrir(req.usuario!, emp(req), idBig.parse(req.params.id), motivo.parse(req.body).motivo);
  res.status(204).end();
});

router.post("/liquidaciones/:id/anular", soloLiquidacion, requirePermiso("liquidaciones.anular"), async (req, res) => {
  await liq.anular(req.usuario!, emp(req), idBig.parse(req.params.id), motivo.parse(req.body).motivo);
  res.status(204).end();
});

// --- Recibos -------------------------------------------------------------------------------------------

router.get("/liquidaciones/:id/legajos/:idll/recibo.pdf", soloLiquidacion, requirePermiso("recibos.ver"), async (req, res) => {
  const { pdf, nombre } = await liq.reciboPdf(req.usuario!, emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idll), req.ip);
  enviarArchivo(res, pdf, nombre, "application/pdf");
});

router.get("/liquidaciones/:id/recibos.pdf", soloLiquidacion, requirePermiso("recibos.exportar"), async (req, res) => {
  const { pdf, nombre } = await liq.recibosLotePdf(req.usuario!, emp(req), idBig.parse(req.params.id), req.ip);
  enviarArchivo(res, pdf, nombre, "application/pdf");
});

// --- Reportes (módulo REPORTES) ------------------------------------------------------------------------------

router.get("/liquidaciones/:id/resumen", soloLiquidacion, soloReportes, requirePermiso("reportes.ver"), async (req, res) =>
  res.json(await liq.resumenLiquidacion(emp(req), idBig.parse(req.params.id)))
);

router.get("/liquidaciones/:id/exportar.xlsx", soloLiquidacion, soloReportes, requirePermiso("reportes.exportar"), async (req, res) => {
  const { buffer, nombre } = await liq.exportarXlsx(req.usuario!, emp(req), idBig.parse(req.params.id), req.ip);
  enviarArchivo(res, buffer, nombre, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
});

export default router;
