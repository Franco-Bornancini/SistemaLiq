import "./utils/bigint-json";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import { prisma } from "./services/prisma";
import { AuthError } from "./services/auth.service";
import { ServiceError } from "./utils/errores";
import { csrfProtection, issueCsrfToken } from "./middleware/csrf.middleware";
import authRoutes from "./routes/auth.routes";
import empresasRoutes from "./routes/empresas.routes";
import gruposRoutes from "./routes/grupos.routes";
import modulosRoutes from "./routes/modulos.routes";
import empresaActivaRoutes from "./routes/empresaActiva.routes";

// Fábrica de la app (sin listen): index.ts la levanta y los tests la importan.
export function crearApp() {
  const app = express();

  const frontend = process.env.FRONTEND_URL;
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
  // Todo lo que cuelga de la empresa activa (X-Empresa-Id).
  app.use("/", empresaActivaRoutes);

  app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ServiceError || err instanceof AuthError) return res.status(err.statusCode).json({ error: err.message });
    if (err instanceof ZodError) return res.status(400).json({ error: "Datos inválidos", detalles: err.flatten() });
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "EBADCSRFTOKEN") {
      return res.status(403).json({ error: "Token CSRF inválido o ausente" });
    }
    console.error(err);
    res.status(500).json({ error: "Error interno del servidor" });
  });

  return app;
}
