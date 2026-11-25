import { Router } from "express";
import { z } from "zod";
import { AccionAuditoria, ModuloAuditoria } from "@prisma/client";
import * as lectura from "../services/lectura.service";
import { listarActividad } from "../services/auditoria.service";
import { requireAuth } from "../middleware/auth.middleware";
import { requireEmpresaActiva, resolveEmpresaActiva } from "../middleware/empresaActiva.middleware";
import { requirePermiso } from "../middleware/permisos.middleware";
import { idParam } from "../validators/comunes";

// Recursos de la EMPRESA ACTIVA (X-Empresa-Id): usuarios, roles, permisos y
// auditoría. Todo se filtra por la empresa activa que resolvió el middleware.
const router = Router();
router.use(requireAuth, resolveEmpresaActiva, requireEmpresaActiva);

router.get("/usuarios", requirePermiso("usuarios.ver"), async (req, res) =>
  res.json(await lectura.listarUsuariosDeEmpresa(req.empresaActiva!.idempresa))
);
router.get("/usuarios/:id", requirePermiso("usuarios.ver"), async (req, res) =>
  res.json(await lectura.obtenerUsuarioDeEmpresa(req.empresaActiva!.idempresa, idParam.parse(req.params.id)))
);
router.get("/roles", requirePermiso("roles.ver"), async (req, res) =>
  res.json(await lectura.listarRolesDeEmpresa(req.empresaActiva!.idempresa))
);
router.get("/permisos", requirePermiso("roles.ver"), async (_req, res) => res.json(await lectura.listarPermisos()));

const filtroAuditoria = z.object({
  modulo: z.enum(ModuloAuditoria).optional(),
  accion: z.enum(AccionAuditoria).optional(),
  cursor: z.coerce.bigint().optional(),
  limite: z.coerce.number().int().positive().max(200).optional(),
});
router.get("/auditoria", requirePermiso("auditoria.ver"), async (req, res) =>
  res.json(await listarActividad({ ...filtroAuditoria.parse(req.query), idempresas: [req.empresaActiva!.idempresa] }))
);

export default router;
