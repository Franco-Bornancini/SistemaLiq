import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import * as simulaciones from "../services/simulaciones.service";
import { ErrorSimulacion } from "../liquidacion/simulacion";
import { ErrorMotor } from "../motor";
import { simulacionSchema } from "../validators/simulaciones";
import { requireModulo, requirePermiso } from "../middleware/permisos.middleware";

// Simulador de costo (docs/simulador-contrato.md): cálculo en memoria, no escribe nada. Se monta bajo la empresa activa.
// Misma puerta que ver una liquidación (módulo LIQUIDACION + liquidaciones.ver). Es solo lectura, pero es POST por el cuerpo.
const router = Router();

// Cada llamada carga conceptos y escala: tope por usuario para que no sirva de martillo contra la base.
const limitar = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.usuario ? `u${req.usuario.idusuario}` : ipKeyGenerator(req.ip ?? "")),
  message: { error: "Demasiadas simulaciones seguidas. Probá de nuevo en un minuto." },
});

router.post("/simulaciones/liquidacion", requireModulo("LIQUIDACION"), requirePermiso("liquidaciones.ver"), limitar, async (req, res) => {
  const entrada = simulacionSchema.parse(req.body); // ZodError -> 400 con detalle por campo (manejador global)
  res.set("Cache-Control", "no-store");
  try {
    res.json(await simulaciones.simular(req.empresaActiva!.idempresa, entrada));
  } catch (e) {
    if (e instanceof ErrorSimulacion) return res.status(e.statusCode).json({ error: e.message, codigo: e.codigo });
    if (e instanceof ErrorMotor) return res.status(422).json({ error: e.message, codigo: e.codigo, ...(e.detalle !== undefined ? { detalle: e.detalle } : {}) });
    throw e;
  }
});

export default router;
