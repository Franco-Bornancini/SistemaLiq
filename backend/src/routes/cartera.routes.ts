import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.middleware";
import { panelDeCartera } from "../services/cartera.service";

const router = Router();
router.use(requireAuth);

// Panel del equipo de Vetria: una fila por empresa de su cartera (el superadmin ve todas), solo datos agregados.
const filtros = z.object({
  idgrupo: z.coerce.number().int().positive().optional(),
  modalidad: z.enum(["TERCERIZADA", "AUTOGESTION"]).optional(),
});
router.get("/", async (req, res) => res.json(await panelDeCartera(req.usuario!, filtros.parse(req.query))));

export default router;
