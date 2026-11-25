import { Router } from "express";
import { z } from "zod";
import * as periodos from "../services/periodos.service";
import * as novedades from "../services/novedades.service";
import { requireAlgunModulo, requirePermiso } from "../middleware/permisos.middleware";

// Períodos y novedades. Los períodos los usan Presentismo, Importación y Liquidación;
// las novedades, Presentismo (carga a mano) e Importación (por planilla).
const router = Router();
const idBig = z.coerce.bigint().positive();
const emp = (req: { empresaActiva?: { idempresa: number } }) => req.empresaActiva!.idempresa;
const modulosPeriodo = requireAlgunModulo("PRESENTISMO", "IMPORTACION", "LIQUIDACION");
const modulosNovedad = requireAlgunModulo("PRESENTISMO", "IMPORTACION");

// ---------------------------------------------------------------------------
// Períodos
// ---------------------------------------------------------------------------

router.get("/periodos", modulosPeriodo, requirePermiso("periodos.ver"), async (req, res) => res.json(await periodos.listarPeriodos(emp(req))));
router.post("/periodos", modulosPeriodo, requirePermiso("periodos.crear"), async (req, res) => {
  const body = z.object({ anio: z.number().int().min(2000).max(2100), mes: z.number().int().min(1).max(12), tipo: z.enum(["MENSUAL", "PRIMERA_QUINCENA", "SEGUNDA_QUINCENA"]).optional() }).parse(req.body);
  res.status(201).json(await periodos.abrirPeriodo(req.usuario!, emp(req), body));
});
router.get("/periodos/:id/resumen", modulosPeriodo, requirePermiso("periodos.ver"), async (req, res) =>
  res.json(await periodos.resumenPeriodo(emp(req), idBig.parse(req.params.id)))
);
router.post("/periodos/:id/cerrar", modulosPeriodo, requirePermiso("periodos.cerrar"), async (req, res) => {
  await periodos.cerrarPeriodo(req.usuario!, emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});
router.post("/periodos/:id/reabrir", modulosPeriodo, requirePermiso("periodos.reabrir"), async (req, res) => {
  const { motivo } = z.object({ motivo: z.string().trim().min(5, "Indicá el motivo de la reapertura") }).parse(req.body);
  await periodos.reabrirPeriodo(req.usuario!, emp(req), idBig.parse(req.params.id), motivo);
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Novedades
// ---------------------------------------------------------------------------

const valor = z.union([z.string(), z.number()]).transform(String).nullish();
const novedadBase = z.object({
  idtiponovedad: z.number().int().positive(),
  cantidad: valor,
  importe: valor,
  fechaDesde: z.coerce.date().nullish(),
  fechaHasta: z.coerce.date().nullish(),
  observacion: z.string().trim().nullish(),
  estado: z.enum(["PENDIENTE", "CARGADA"]).optional(),
});

router.get("/novedades", modulosNovedad, requirePermiso("novedades.ver"), async (req, res) => {
  const f = z
    .object({
      idperiodo: idBig.optional(),
      idlegajo: idBig.optional(),
      estado: z.enum(["PENDIENTE", "CARGADA", "OBSERVADA", "APROBADA"]).optional(),
      idtiponovedad: z.coerce.number().int().positive().optional(),
      pagina: z.coerce.number().int().positive().optional(),
      limite: z.coerce.number().int().positive().max(500).optional(),
    })
    .parse(req.query);
  res.json(await novedades.listarNovedades(emp(req), f));
});
router.post("/novedades", modulosNovedad, requirePermiso("novedades.crear"), async (req, res) => {
  const body = novedadBase.extend({ idperiodo: idBig, idlegajo: idBig }).parse(req.body);
  res.status(201).json(await novedades.crearNovedad(req.usuario!, emp(req), body));
});
// Cambio de estado en bloque (observar, aprobar, devolver a revisión).
router.post("/novedades/estado", modulosNovedad, requirePermiso("novedades.aprobar"), async (req, res) => {
  const body = z.object({ ids: z.array(idBig).min(1).max(2000), estado: z.enum(["CARGADA", "OBSERVADA", "APROBADA"]), observacion: z.string().trim().nullish() }).parse(req.body);
  res.json(await novedades.cambiarEstado(req.usuario!, emp(req), body.ids, body.estado, body.observacion));
});
router.put("/novedades/:id", modulosNovedad, requirePermiso("novedades.editar"), async (req, res) =>
  res.json(await novedades.editarNovedad(req.usuario!, emp(req), idBig.parse(req.params.id), novedadBase.partial({ idtiponovedad: true }).parse(req.body)))
);
router.delete("/novedades/:id", modulosNovedad, requirePermiso("novedades.eliminar"), async (req, res) => {
  await novedades.eliminarNovedad(req.usuario!, emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});

export default router;
