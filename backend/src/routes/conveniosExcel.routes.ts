import { Router } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth, requireEditorCatalogo } from "../middleware/auth.middleware";
import { puedeVerCatalogo } from "../services/equipo.service";
import * as excel from "../services/conveniosExcel.service";
import { LIMITES } from "../importacion/lector";
import { idParam } from "../validators/comunes";
import { ServiceError } from "../utils/errores";

// Planilla Excel de convenios (docs/convenios-excel-formato.md): descargar plantilla y exportación, vista previa e importación.
// Catálogo GLOBAL sin empresa activa, antes del guard de empresa en app.ts. Ver/descargar: catalogo.ver (o editar, o superadmin).
// Subir y aplicar: catalogo.editar o superadmin (un administrador de empresa recibe 403).
const router = Router();
router.use(requireAuth);

router.use(async (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD") {
    if (!(await puedeVerCatalogo(req.usuario!))) return res.status(403).json({ error: "No tenés permiso para ver el catálogo de convenios" });
    return next();
  }
  return requireEditorCatalogo(req, res, next);
});

// El archivo vive solo en memoria y solo se acepta uno.
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITES.bytes, files: 1, fields: 4, parts: 6 } });
const limitar = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Demasiadas subidas seguidas. Probá de nuevo en unos minutos." } });

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function descargar(res: import("express").Response, f: { buffer: Buffer; nombre: string }) {
  res.setHeader("Content-Type", XLSX);
  res.setHeader("Content-Disposition", `attachment; filename="${f.nombre.replace(/[^A-Za-z0-9._-]/g, "_")}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(f.buffer);
}

router.get("/plantilla", async (req, res) => {
  const { ejemplo } = z.object({ ejemplo: z.enum(["comercio"]).optional() }).parse(req.query);
  descargar(res, await excel.plantilla(ejemplo ?? null));
});

router.get("/exportar/:idconvenio", async (req, res) => {
  const { legales } = z.object({ legales: z.enum(["usados", "todos"]).optional() }).parse(req.query);
  descargar(res, await excel.exportarConvenio(idParam.parse(req.params.idconvenio), legales));
});

const archivoDe = (req: import("express").Request) => {
  if (!req.file) throw new ServiceError("Falta el archivo (campo 'archivo')", 400);
  // multer entrega el nombre en latin1: solo se usa para mostrar y para controlar la extensión.
  return { buf: req.file.buffer, nombre: req.file.originalname.replace(/[\u0000-\u001f]/g, "").slice(0, 200) };
};

// En seco: nunca escribe.
router.post("/vista-previa", limitar, subida.single("archivo"), async (req, res) => {
  const { buf, nombre } = archivoDe(req);
  res.json(await excel.vistaPrevia(buf, nombre));
});

// Aplica lo que mostró la vista previa del MISMO archivo (la huella lo prueba).
router.post("/aplicar", limitar, subida.single("archivo"), async (req, res) => {
  const { buf, nombre } = archivoDe(req);
  const cuerpo = z.object({ huella: z.string().regex(/^[0-9a-f]{64}$/, "Falta la huella de la vista previa"), omitirCorrecciones: z.enum(["true", "false"]).optional() }).parse(req.body);
  res.json(await excel.aplicarImportacion(req.usuario!, buf, nombre, { huella: cuerpo.huella, omitirCorrecciones: cuerpo.omitirCorrecciones === "true" }));
});

export default router;
