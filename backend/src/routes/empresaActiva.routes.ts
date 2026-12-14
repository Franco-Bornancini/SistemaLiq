import { Router } from "express";
import { z } from "zod";
import { AccionAuditoria, ModuloAuditoria } from "@prisma/client";
import * as lectura from "../services/lectura.service";
import { listarActividad } from "../services/auditoria.service";
import * as usuarios from "../services/usuarios.service";
import * as roles from "../services/roles.service";
import { requireSuperadmin } from "../middleware/auth.middleware";
import { requirePermiso } from "../middleware/permisos.middleware";
import { dniSchema, idParam } from "../validators/comunes";
import { TipoPermisoOverride } from "@prisma/client";

// Recursos de la EMPRESA ACTIVA (X-Empresa-Id): usuarios, roles, permisos y
// auditoría. Todo se filtra por la empresa activa que resolvió el middleware.
const router = Router();
// La sesión y la empresa activa las resuelve una sola vez el guard común de app.ts.

router.get("/usuarios", requirePermiso("usuarios.ver"), async (req, res) =>
  res.json(await lectura.listarUsuariosDeEmpresa(req.empresaActiva!.idempresa, { incluirSuperadmins: req.usuario!.esSuperadmin }))
);
router.get("/usuarios/:id", requirePermiso("usuarios.ver"), async (req, res) =>
  res.json(await lectura.obtenerUsuarioDeEmpresa(req.empresaActiva!.idempresa, idParam.parse(req.params.id), { incluirSuperadmins: req.usuario!.esSuperadmin }))
);
const usuarioNuevoSchema = z.object({
  nmusuario: z.string().trim().min(3),
  nombreCompleto: z.string().trim().min(1),
  // Opcional: sin email el acceso es solo por DNI (se genera un email interno).
  email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.email().nullish()),
  dni: dniSchema,
  telefono: z.string().trim().nullish(),
  idrol: z.number().int().positive(),
  password: z.string().min(10, "La contraseña inicial tiene que tener al menos 10 caracteres"),
});
const usuarioEdicionSchema = z.object({
  nombreCompleto: z.string().trim().min(1),
  telefono: z.string().trim().nullish(),
  idrol: z.number().int().positive(),
});

router.post("/usuarios", requirePermiso("usuarios.crear"), async (req, res) =>
  res.status(201).json(await usuarios.crearUsuario(req.usuario!, req.empresaActiva!.idempresa, usuarioNuevoSchema.parse(req.body)))
);
router.put("/usuarios/:id", requirePermiso("usuarios.editar"), async (req, res) =>
  res.json(await usuarios.editarUsuario(req.usuario!, req.empresaActiva!.idempresa, idParam.parse(req.params.id), usuarioEdicionSchema.parse(req.body)))
);
// Saca al usuario de la empresa activa (no de las demás ni del sistema).
router.delete("/usuarios/:id", requirePermiso("usuarios.eliminar"), async (req, res) => {
  await usuarios.quitarUsuarioDeEmpresa(req.usuario!, req.empresaActiva!.idempresa, idParam.parse(req.params.id));
  res.status(204).end();
});
// Activar o desactivar la CUENTA es global: solo superadmin.
router.patch("/usuarios/:id/estado", requireSuperadmin, async (req, res) => {
  const { activo } = z.object({ activo: z.boolean() }).parse(req.body);
  await usuarios.cambiarEstadoCuenta(req.usuario!, idParam.parse(req.params.id), activo);
  res.status(204).end();
});
router.get("/usuarios/:id/permisos", requirePermiso("usuarios.ver"), async (req, res) =>
  res.json(await usuarios.listarExcepciones(req.empresaActiva!.idempresa, idParam.parse(req.params.id)))
);
// Excepción puntual ALLOW/DENY (tipo null la quita).
router.put("/usuarios/:id/permisos", requirePermiso("usuarios.editar"), async (req, res) => {
  const { clave, tipo } = z.object({ clave: z.string().min(1), tipo: z.enum(TipoPermisoOverride).nullable() }).parse(req.body);
  await usuarios.fijarExcepcionPermiso(req.usuario!, req.empresaActiva!.idempresa, idParam.parse(req.params.id), clave, tipo);
  res.status(204).end();
});

const rolSchema = z.object({ nmrol: z.string().trim().min(1), permisos: z.array(z.string().min(1)) });
router.post("/roles", requirePermiso("roles.crear"), async (req, res) => {
  const { nmrol, permisos } = rolSchema.parse(req.body);
  res.status(201).json(await roles.crearRol(req.usuario!, req.empresaActiva!.idempresa, nmrol, permisos));
});
router.put("/roles/:id", requirePermiso("roles.editar"), async (req, res) => {
  const { nmrol, permisos, aplicarACascada } = rolSchema.extend({ aplicarACascada: z.boolean().default(true) }).parse(req.body);
  res.json(await roles.editarRol(req.usuario!, req.empresaActiva!.idempresa, idParam.parse(req.params.id), { nmrol, claves: permisos, aplicarACascada }));
});
router.delete("/roles/:id", requirePermiso("roles.eliminar"), async (req, res) => {
  await roles.eliminarRol(req.usuario!, req.empresaActiva!.idempresa, idParam.parse(req.params.id));
  res.status(204).end();
});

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
