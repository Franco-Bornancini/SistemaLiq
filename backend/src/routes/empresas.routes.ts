import { Router } from "express";
import { z } from "zod";
import * as empresas from "../services/empresas.service";
import { requireAuth, requireSuperadmin } from "../middleware/auth.middleware";
import { cuitSchema, idParam } from "../validators/comunes";

const router = Router();
router.use(requireAuth);

const empresaSchema = z.object({
  idgrupo: z.number().int().positive(),
  nmempresa: z.string().trim().min(1),
  razonSocial: z.string().trim().min(1),
  cuit: cuitSchema,
  idcondicioniva: z.number().int().positive().nullish(),
  telefono: z.string().trim().nullish(),
  email: z.email().nullish().or(z.literal("")),
  modalidad: z.enum(["TERCERIZADA", "AUTOGESTION"]).optional(),
});

// Lectura: visibilidad por membresía (superadmin todas, admin de grupo las de su
// holding, usuario de empresa la suya). Alta y edición (incluida la modalidad): el
// superadmin o quien tenga `empresas.crear` / `empresas.editar` en el GRUPO (lo
// resuelve el service). Suspender y dar de baja: solo superadmin.
router.get("/", async (req, res) => res.json(await empresas.listarEmpresas(req.usuario!)));
router.get("/:id", async (req, res) => res.json(await empresas.obtenerEmpresa(req.usuario!, idParam.parse(req.params.id))));
router.post("/", async (req, res) =>
  res.status(201).json(await empresas.crearEmpresa(req.usuario!, empresaSchema.parse(req.body)))
);
router.put("/:id", async (req, res) =>
  res.json(await empresas.editarEmpresa(req.usuario!, idParam.parse(req.params.id), empresaSchema.parse(req.body)))
);
router.patch("/:id/estado", requireSuperadmin, async (req, res) => {
  const { activa } = z.object({ activa: z.boolean() }).parse(req.body);
  res.json(await empresas.cambiarEstadoEmpresa(req.usuario!, idParam.parse(req.params.id), activa));
});
router.delete("/:id", requireSuperadmin, async (req, res) => {
  await empresas.eliminarEmpresa(req.usuario!, idParam.parse(req.params.id));
  res.status(204).end();
});

export default router;
