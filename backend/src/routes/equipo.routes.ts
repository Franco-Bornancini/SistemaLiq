import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireSuperadmin } from "../middleware/auth.middleware";
import * as equipo from "../services/equipo.service";
import { cambiarEstadoCuenta } from "../services/usuarios.service";
import { ServiceError } from "../utils/errores";
import { dniSchema, idParam } from "../validators/comunes";

const router = Router();
router.use(requireAuth, requireSuperadmin);

// Administración del equipo de Vetria: quién es del equipo, qué módulos ve y qué cartera tiene. Solo superadmin.
const configSchema = z.object({
  idrol: z.number().int().positive().optional(),
  modulos: z.array(z.string().trim().min(1)),
  cartera: z.object({ grupos: z.array(z.number().int().positive()).default([]), empresas: z.array(z.number().int().positive()).default([]) }),
  puedeGestionarEmpresas: z.boolean().optional(),
  puedeGestionarGrupos: z.boolean().optional(),
  catalogo: z.enum(["NINGUNO", "VER", "EDITAR"]).optional(),
  // Solo el superadmin llega acá (todo el router lo exige). Sin el campo, conserva el que tenía.
  alcanceEmpresas: z.enum(["CARTERA", "TODAS_LECTURA"]).optional(),
  // Seguimiento de la cartera (docs/equipo-vetria-y-cartera.md). Sin el campo, conserva el que tenía (NINGUNA en un alta).
  vistaSeguimiento: z.enum(["NINGUNA", "ASIGNADAS", "TODAS"]).optional(),
});
const datosSchema = z.object({ nombreCompleto: z.string().trim().min(1), telefono: z.string().trim().nullish() });
const nuevoSchema = configSchema.extend({
  nmusuario: z.string().trim().min(3),
  nombreCompleto: z.string().trim().min(1),
  // Opcional: sin email el acceso es solo por DNI (se genera un email interno).
  email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.email().nullish()),
  dni: dniSchema,
  telefono: z.string().trim().nullish(),
  password: z.string().min(10, "La contraseña inicial tiene que tener al menos 10 caracteres"),
});

router.get("/", async (_req, res) => res.json(await equipo.listarEquipo()));
router.get("/:idusuario", async (req, res) => res.json(await equipo.obtenerMiembro(idParam.parse(req.params.idusuario))));
router.post("/", async (req, res) => res.status(201).json(await equipo.crearMiembro(req.usuario!, nuevoSchema.parse(req.body))));
router.put("/:idusuario", async (req, res) =>
  res.json(await equipo.configurarMiembro(req.usuario!, idParam.parse(req.params.idusuario), configSchema.parse(req.body)))
);
router.put("/:idusuario/datos", async (req, res) =>
  res.json(await equipo.editarDatosMiembro(req.usuario!, idParam.parse(req.params.idusuario), datosSchema.parse(req.body)))
);
router.patch("/:idusuario/estado", async (req, res) => {
  const id = idParam.parse(req.params.idusuario);
  if (id === req.usuario!.idusuario) throw new ServiceError("No podés desactivar tu propia cuenta", 403);
  await equipo.obtenerMiembro(id);
  await cambiarEstadoCuenta(req.usuario!, id, z.object({ activo: z.boolean() }).parse(req.body).activo);
  res.json(await equipo.obtenerMiembro(id));
});
router.delete("/:idusuario", async (req, res) => {
  await equipo.quitarMiembro(req.usuario!, idParam.parse(req.params.idusuario));
  res.status(204).end();
});

export default router;
