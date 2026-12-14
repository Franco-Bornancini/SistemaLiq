import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import { tableroDeInicio } from "../services/tablero.service";

const router = Router();
router.use(requireAuth);

// Tablero de inicio del equipo de Vetria (superadmin y miembros; el resto 403). Agregados por cartera y módulos del miembro.
// Incluye importes totales de costo laboral: no se cachea.
router.get("/", async (req, res) => res.set("Cache-Control", "no-store").json(await tableroDeInicio(req.usuario!)));

export default router;
