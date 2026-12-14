import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireEditorCatalogo } from "../middleware/auth.middleware";
import { puedeVerCatalogo } from "../services/equipo.service";
import * as cg from "../services/catalogosGenerales.service";
import { idParam } from "../validators/comunes";

// Catálogos GENERALES (sindicatos, obras sociales, bancos, provincias, motivos de egreso, tipos de novedad):
// globales, sin empresa activa. Leer: catalogo.ver (o editar) o superadmin. Escribir: catalogo.editar o superadmin.
// Va montado ANTES del guard de empresa de app.ts. Ver docs/convenios-api.md.
const router = Router();
router.use(requireAuth);

const tipoSchema = z.enum(cg.TIPOS_CATALOGO_GENERAL as [cg.TipoCatalogoGeneral, ...cg.TipoCatalogoGeneral[]]);
// El cuerpo se valida campo por campo en el service (cada catálogo tiene los suyos); acá solo que sea un objeto plano.
const cuerpo = z.record(z.string(), z.unknown());

router.use(async (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD") {
    if (!(await puedeVerCatalogo(req.usuario!))) return res.status(403).json({ error: "No tenés permiso para ver los catálogos generales" });
    return next();
  }
  return requireEditorCatalogo(req, res, next);
});

router.get("/", (_req, res) => res.json(cg.metadatosCatalogosGenerales()));
router.get("/paises", async (_req, res) => res.json(await cg.listarPaises()));
router.get("/:tipo", async (req, res) => res.json(await cg.listarCatalogoGeneral(tipoSchema.parse(req.params.tipo))));
router.post("/:tipo", async (req, res) => res.status(201).json(await cg.crearEnCatalogoGeneral(req.usuario!, tipoSchema.parse(req.params.tipo), cuerpo.parse(req.body))));
router.put("/:tipo/:id", async (req, res) => res.json(await cg.editarEnCatalogoGeneral(req.usuario!, tipoSchema.parse(req.params.tipo), idParam.parse(req.params.id), cuerpo.parse(req.body))));
router.patch("/:tipo/:id/estado", async (req, res) =>
  res.json(await cg.cambiarEstadoEnCatalogoGeneral(req.usuario!, tipoSchema.parse(req.params.tipo), idParam.parse(req.params.id), z.object({ activo: z.boolean() }).parse(req.body).activo))
);
router.delete("/:tipo/:id", async (req, res) => {
  await cg.eliminarDeCatalogoGeneral(req.usuario!, tipoSchema.parse(req.params.tipo), idParam.parse(req.params.id));
  res.status(204).end();
});

export default router;
