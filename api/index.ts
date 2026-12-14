// Entrada de la API en Vercel (función Node). Reutiliza la misma app de Express del backend, sin listen():
// Vercel le pasa cada pedido a este handler. El navegador llama a /api/...; el backend define sus rutas
// sin ese prefijo (/auth/login, /legajos...), así que acá se lo quitamos antes de pasarle el pedido.
//
// Valores por defecto para Vercel: se pueden pisar con variables de entorno del proyecto.
// No cambian nada fuera de Vercel (en local y en Cloudflare se usa backend/src/index.ts).
import type { IncomingMessage, ServerResponse } from "node:http";

process.env.NODE_ENV ||= "production"; // cookies Secure, CSRF __Host-, pooler en modo transacción
process.env.COOKIE_SAMESITE ||= "lax"; // el navegador ve UN solo origen (el sitio sirve la API en /api)
process.env.TRUST_PROXY ||= "1"; // un salto: el proxy de Vercel pone la IP real en X-Forwarded-For
process.env.VETRIA_POOLER ||= "transaccion"; // pooler de Supabase en puerto 6543 (serverless)

export const config = { maxDuration: 60 };

type Manejador = (req: IncomingMessage, res: ServerResponse) => void;
let app: Manejador | undefined;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // require perezoso: así los valores por defecto de arriba ya están puestos cuando se leen las variables.
  app ??= require("../backend/src/app").crearApp() as Manejador;
  const url = req.url ?? "/";
  if (url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) req.url = url.slice(4) || "/";
  return app(req, res);
}
