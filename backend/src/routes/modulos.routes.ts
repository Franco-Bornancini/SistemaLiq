import { Router } from "express";
import { z } from "zod";
import * as modulos from "../services/modulos.service";
import { requireAuth, requireSuperadmin } from "../middleware/auth.middleware";
import { listarGrupos } from "../services/grupos.service";
import { noEncontrado } from "../utils/errores";
import { requireEmpresaActiva, resolveEmpresaActiva } from "../middleware/empresaActiva.middleware";
import { idParam } from "../validators/comunes";

const router = Router();
router.use(requireAuth);

// Módulos activos de la empresa activa (el frontend arma el menú con esto; el
// backend igual valida cada módulo con requireModulo).
router.get("/activos", resolveEmpresaActiva, requireEmpresaActiva, async (req, res) =>
  res.json([...(await modulos.modulosEfectivosDeEmpresa(req.empresaActiva!.idempresa, req.empresaActiva!.modulosPermitidos))].sort())
);

router.get("/", async (_req, res) => res.json(await modulos.listarCatalogoModulos()));

// Administración: activaciones de un grupo y de sus empresas. Solo de grupos que el
// usuario puede ver (404 si no: no se revela que existe).
router.get("/grupos/:idgrupo/activaciones", async (req, res) => {
  const idgrupo = idParam.parse(req.params.idgrupo);
  const visibles = await listarGrupos(req.usuario!);
  if (!visibles.some((g) => g.idgrupo === idgrupo)) throw noEncontrado("Grupo");
  res.json(await modulos.listarActivaciones(idgrupo));
});

const activacionSchema = z
  .object({
    codigoModulo: z.string().min(1),
    idgrupo: z.number().int().positive().optional(),
    idempresa: z.number().int().positive().optional(),
    activo: z.boolean(),
    desde: z.coerce.date().nullish(),
    hasta: z.coerce.date().nullish(),
  })
  .strict();

// Cambiar qué módulos tiene contratado una cuenta es del equipo de VETRIA (superadmin).
router.put("/activaciones", requireSuperadmin, async (req, res) =>
  res.json(await modulos.fijarActivacion(req.usuario!, activacionSchema.parse(req.body)))
);

export default router;
