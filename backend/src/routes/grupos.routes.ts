import { Router } from "express";
import { z } from "zod";
import * as grupos from "../services/grupos.service";
import { requireAuth } from "../middleware/auth.middleware";
import { idParam } from "../validators/comunes";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res) => res.json(await grupos.listarGrupos(req.usuario!)));
// Crear y editar: superadmin o miembro del equipo con `puedeGestionarGrupos` (lo resuelve el service).
router.post("/", async (req, res) => {
  const { nmgrupo } = z.object({ nmgrupo: z.string().trim().min(1) }).parse(req.body);
  res.status(201).json(await grupos.crearGrupo(req.usuario!, nmgrupo));
});
router.put("/:id", async (req, res) => {
  const input = z.object({ nmgrupo: z.string().trim().min(1), activo: z.boolean().optional() }).parse(req.body);
  res.json(await grupos.editarGrupo(req.usuario!, idParam.parse(req.params.id), input));
});

export default router;
