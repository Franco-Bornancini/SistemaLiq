import { Router, type Response } from "express";
import { z } from "zod";
import * as costo from "../services/costo.service";
import { requireModulo, requirePermiso } from "../middleware/permisos.middleware";

// Costo laboral (módulo REPORTES): apertura de neto, bruto, aportes y contribuciones por legajo y por liquidación.
// Todo cuelga de la empresa activa; lo de otra empresa responde 404. Es dato salarial: no se cachea.
const router = Router();
const idBig = z.coerce.bigint().positive();
const emp = (req: { empresaActiva?: { idempresa: number } }) => req.empresaActiva!.idempresa;
const modulos = [requireModulo("LIQUIDACION"), requireModulo("REPORTES")];

const sinCache = (res: Response) => res.set("Cache-Control", "no-store");

router.get("/liquidaciones/:id/costo", ...modulos, requirePermiso("reportes.ver"), async (req, res) => {
  const r = await costo.costoLiquidacion(req.usuario!, emp(req), idBig.parse(req.params.id), req.ip);
  sinCache(res).json(r);
});

router.get("/liquidaciones/:id/legajos/:idll/costo", ...modulos, requirePermiso("reportes.ver"), async (req, res) => {
  const r = await costo.costoLegajoLiquidado(req.usuario!, emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idll), req.ip);
  sinCache(res).json(r);
});

router.get("/liquidaciones/:id/costo.xlsx", ...modulos, requirePermiso("reportes.exportar"), async (req, res) => {
  const { buffer, nombre } = await costo.exportarCostoXlsx(req.usuario!, emp(req), idBig.parse(req.params.id), req.ip);
  res.set({
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${nombre.replace(/[^\w.\-]/g, "_")}"`,
    "Content-Length": String(buffer.length),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(buffer);
});

export default router;
