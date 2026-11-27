import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import * as importaciones from "../services/importaciones.service";
import { LIMITES } from "../importacion/lector";
import { requireModulo, requirePermiso } from "../middleware/permisos.middleware";
import { ServiceError } from "../utils/errores";

// Importación de novedades desde Excel/CSV, con mapeo de columnas por empresa.
// Flujo: subir (vista previa con errores por fila) -> revisar -> confirmar | descartar.
// Una importación confirmada se puede deshacer completa mientras el período esté abierto.
const router = Router();
// El módulo se exige SOLO en las rutas de importación: este router está montado en la raíz,
// y un `router.use(requireModulo(...))` sin ruta frenaría también a los routers que se montan después.
router.use(["/importaciones", "/importacion-mapeos"], requireModulo("IMPORTACION"));

const idBig = z.coerce.bigint().positive();
const emp = (req: { empresaActiva?: { idempresa: number } }) => req.empresaActiva!.idempresa;

// El archivo vive solo en memoria (límite de tamaño y de cantidad de partes): no se
// escribe a disco y se descarta apenas se procesa.
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITES.bytes, files: 1, fields: 6, parts: 8 } });

// --- Mapeos --------------------------------------------------------------------------------

const mapeoSchema = z.object({
  nmmapeo: z.string().trim().min(1).max(120),
  formato: z.enum(["XLSX", "CSV"]),
  hoja: z.string().trim().max(120).nullish(),
  filaEncabezado: z.number().int().min(1).max(50).optional(),
  mapeo: z.unknown(),
});

router.get("/importacion-mapeos", requirePermiso("importaciones.ver"), async (req, res) => res.json(await importaciones.listarMapeos(emp(req))));
router.post("/importacion-mapeos", requirePermiso("importaciones.mapeos"), async (req, res) =>
  res.status(201).json(await importaciones.guardarMapeo(req.usuario!, emp(req), mapeoSchema.parse(req.body)))
);
router.put("/importacion-mapeos/:id", requirePermiso("importaciones.mapeos"), async (req, res) =>
  res.json(await importaciones.guardarMapeo(req.usuario!, emp(req), mapeoSchema.parse(req.body), idBig.parse(req.params.id)))
);
router.delete("/importacion-mapeos/:id", requirePermiso("importaciones.mapeos"), async (req, res) => {
  await importaciones.eliminarMapeo(req.usuario!, emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});

// --- Importaciones ---------------------------------------------------------------------------

router.get("/importaciones", requirePermiso("importaciones.ver"), async (req, res) => {
  const { idperiodo } = z.object({ idperiodo: idBig.optional() }).parse(req.query);
  res.json(await importaciones.listarImportaciones(emp(req), idperiodo));
});

router.get("/importaciones/:id", requirePermiso("importaciones.ver"), async (req, res) => {
  const q = z.object({ severidad: z.enum(["ERROR", "ADVERTENCIA"]).optional(), pagina: z.coerce.number().int().positive().optional() }).parse(req.query);
  res.json(await importaciones.obtenerImportacion(emp(req), idBig.parse(req.params.id), q));
});

router.post("/importaciones", requirePermiso("importaciones.importar"), subida.single("archivo"), async (req, res) => {
  if (!req.file) throw new ServiceError("Falta el archivo (campo 'archivo')", 400);
  const { idperiodo, idmapeo } = z.object({ idperiodo: idBig, idmapeo: idBig }).parse(req.body);
  res.status(201).json(await importaciones.previsualizar(req.usuario!, emp(req), { idperiodo, idmapeo, archivo: { buffer: req.file.buffer, nombre: req.file.originalname } }));
});

router.post("/importaciones/:id/confirmar", requirePermiso("importaciones.importar"), async (req, res) => {
  const { omitirErrores } = z.object({ omitirErrores: z.boolean().optional() }).parse(req.body ?? {});
  res.json(await importaciones.confirmar(req.usuario!, emp(req), idBig.parse(req.params.id), { omitirErrores }));
});

router.post("/importaciones/:id/descartar", requirePermiso("importaciones.importar"), async (req, res) => {
  await importaciones.descartar(req.usuario!, emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});

router.post("/importaciones/:id/deshacer", requirePermiso("importaciones.deshacer"), async (req, res) =>
  res.json(await importaciones.deshacer(req.usuario!, emp(req), idBig.parse(req.params.id)))
);

export default router;
