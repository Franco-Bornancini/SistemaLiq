import "./utils/bigint-json";
import express, { Router } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import { prisma } from "./services/prisma";
import { AuthError } from "./services/auth.service";
import { ServiceError } from "./utils/errores";
import { csrfProtection, issueCsrfToken } from "./middleware/csrf.middleware";
import { requireAuth } from "./middleware/auth.middleware";
import { requireEmpresaActiva, resolveEmpresaActiva } from "./middleware/empresaActiva.middleware";
import authRoutes from "./routes/auth.routes";
import empresasRoutes from "./routes/empresas.routes";
import gruposRoutes from "./routes/grupos.routes";
import modulosRoutes from "./routes/modulos.routes";
import equipoRoutes from "./routes/equipo.routes";
import tableroRoutes from "./routes/tablero.routes";
import carteraRoutes from "./routes/cartera.routes";
import empresaActivaRoutes from "./routes/empresaActiva.routes";
import legajosRoutes from "./routes/legajos.routes";
import presentismoRoutes from "./routes/presentismo.routes";
import importacionesRoutes from "./routes/importaciones.routes";
import liquidacionesRoutes from "./routes/liquidaciones.routes";
import costoRoutes from "./routes/costo.routes";
import simulacionesRoutes from "./routes/simulaciones.routes";
import catalogosGeneralesRoutes from "./routes/catalogosGenerales.routes";
import reglasRoutes, { reglasCatalogoRouter } from "./routes/reglas.routes";
import conveniosExcelRoutes from "./routes/conveniosExcel.routes";
import asistenteRoutes from "./asistente/asistente.routes";
import multer from "multer";

// Fábrica de la app (sin listen): index.ts la levanta y los tests la importan.
export function crearApp() {
  const app = express();

  // Detrás del proxy de Cloudflare la IP real llega en X-Forwarded-For. TRUST_PROXY = cantidad
  // de saltos de confianza (en el despliegue de Cloudflare: 1). Sin la variable, no se confía en nada (local).
  const saltos = Number(process.env.TRUST_PROXY);
  if (Number.isInteger(saltos) && saltos > 0) app.set("trust proxy", saltos);

  // En Vercel el sitio y la API comparten dominio: si no se define FRONTEND_URL se usa la URL de producción del proyecto.
  const frontend = process.env.FRONTEND_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
  if (!frontend) throw new Error("Falta FRONTEND_URL (se usa para CORS con credentials)");
  // Lista separada por comas. Con credentials:true no vale el comodín "*".
  const origenes = frontend.split(",").map((o) => o.trim());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origenes.includes(origin)) return callback(null, true);
        callback(new Error(`Origen no permitido por CORS: ${origin}`));
      },
      credentials: true,
      maxAge: 86400, // el navegador recuerda el preflight que dispara X-Empresa-Id
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/health/db", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", db: "connected" });
    } catch {
      res.status(500).json({ status: "error", db: "unreachable" });
    }
  });
  app.get("/csrf-token", issueCsrfToken);

  // CSRF (doble envío) sobre todo lo que muta; GET/HEAD/OPTIONS pasan solos.
  app.use(csrfProtection);

  app.use("/auth", authRoutes);
  app.use("/empresas", empresasRoutes);
  app.use("/grupos", gruposRoutes);
  app.use("/modulos", modulosRoutes);
  app.use("/equipo", equipoRoutes);
  app.use("/cartera", carteraRoutes);
  app.use("/tablero", tableroRoutes);
  // Catálogos generales (sindicatos, obras sociales, bancos, provincias, motivos de egreso, tipos de novedad): sin empresa activa.
  app.use("/catalogos-generales", catalogosGeneralesRoutes);
  // Planilla Excel de convenios (plantilla, exportar, vista previa e importar): catálogo global, sin empresa activa.
  app.use("/convenios-excel", conveniosExcelRoutes);
  // Escrituras del catálogo global (convenios, escalas, parámetros legales): sin empresa activa.
  app.use("/", reglasCatalogoRouter);
  // Todo lo que cuelga de la empresa activa (X-Empresa-Id). El guard corre UNA vez
  // (sesión + membresía + permisos de la empresa) y después cada router monta sus rutas.
  const deEmpresa = Router();
  deEmpresa.use(requireAuth, resolveEmpresaActiva, requireEmpresaActiva);
  deEmpresa.use(empresaActivaRoutes);
  deEmpresa.use(legajosRoutes);
  deEmpresa.use(presentismoRoutes);
  deEmpresa.use(importacionesRoutes);
  deEmpresa.use(liquidacionesRoutes);
  deEmpresa.use(costoRoutes);
  deEmpresa.use(simulacionesRoutes);
  deEmpresa.use(asistenteRoutes);
  deEmpresa.use(reglasRoutes);
  app.use("/", deEmpresa);

  app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ServiceError || err instanceof AuthError) return res.status(err.statusCode).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      const msg = err.code === "LIMIT_FILE_SIZE" ? "El archivo es demasiado grande (máximo 5 MB)" : "Subida inválida: un solo archivo en el campo 'archivo'";
      return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: msg });
    }
    if (err instanceof ZodError) return res.status(400).json({ error: "Datos inválidos", detalles: err.flatten() });
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "EBADCSRFTOKEN") {
      return res.status(403).json({ error: "Token CSRF inválido o ausente" });
    }
    console.error(err);
    res.status(500).json({ error: "Error interno del servidor" });
  });

  return app;
}
