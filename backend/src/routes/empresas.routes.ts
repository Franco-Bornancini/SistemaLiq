import { Router } from "express";
import { z } from "zod";
import * as empresas from "../services/empresas.service";
import * as puesta from "../services/puestaEnMarcha.service";
import * as plantilla from "../services/plantillaCatalogo.service";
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

// Alta: además de los datos, la lista de módulos que Vetria habilita (opcional, ver empresas.service).
const altaSchema = empresaSchema.extend({ modulos: z.array(z.string().trim().min(1)).optional() });

// Lectura: visibilidad por membresía o por cartera del equipo (superadmin todas, admin de grupo las de su
// holding, usuario de empresa la suya, miembro del equipo las de su cartera). Alta y edición (incluida la
// modalidad): el superadmin o un miembro del equipo con `puedeGestionarEmpresas` y la empresa en su cartera
// (lo resuelve el service). Suspender y dar de baja: solo superadmin.
router.get("/", async (req, res) => res.json(await empresas.listarEmpresas(req.usuario!)));
// Puesta en marcha guiada (docs/puesta-en-marcha.md). El estado se calcula en vivo: pedirlo de nuevo = verificar de nuevo.
// Alta de una empresa de prueba limpia (tercerizada, es_demo) para arrancar la guía desde cero.
router.post("/prueba", async (req, res) => {
  const { nombre } = z.object({ nombre: z.string().trim().min(1).max(80).optional() }).parse(req.body ?? {});
  res.status(201).json(await puesta.crearEmpresaDePrueba(req.usuario!, { nombre }));
});
router.get("/:id/puesta-en-marcha", async (req, res) => {
  const q = z.object({ anio: z.coerce.number().int().min(2000).max(2100).optional(), mes: z.coerce.number().int().min(1).max(12).optional(), idconvenio: z.coerce.number().int().positive().optional() }).parse(req.query);
  res.json(await puesta.calcularPuestaEnMarcha(req.usuario!, idParam.parse(req.params.id), q.anio && q.mes ? q : { idconvenio: q.idconvenio }));
});
// «Cargar plantilla» (solo superadmin): da de alta lo que falta del convenio de Comercio en el catálogo global. Idempotente, solo alta.
router.post("/:id/puesta-en-marcha/plantilla", async (req, res) => {
  res.json(await plantilla.cargarPlantillaComercio(req.usuario!, idParam.parse(req.params.id)));
});
router.get("/:id", async (req, res) => res.json(await empresas.obtenerEmpresa(req.usuario!, idParam.parse(req.params.id))));
// Chequeo previo del alta: mismas validaciones, no guarda nada. Devuelve qué se va a crear.
router.post("/resumen", async (req, res) => res.json(await empresas.resumenAltaEmpresa(req.usuario!, altaSchema.parse(req.body))));
router.post("/", async (req, res) =>
  res.status(201).json(await empresas.crearEmpresa(req.usuario!, altaSchema.parse(req.body)))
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
