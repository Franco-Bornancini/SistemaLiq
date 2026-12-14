import type { Request, Response } from "express";
import { doubleCsrf } from "csrf-csrf";
import { sameSiteConfigurado } from "../utils/cookies";

const isProd = process.env.NODE_ENV === "production";

// Doble envío de cookie + header. Sin identificador de sesión aleatorio: el
// token queda atado solo al secreto del servidor (HMAC) y al match cookie/header.
// Con un id de sesión anónimo en otra cookie, dos requests concurrentes sin
// sesión generaban dos ids distintos y daban 403 en requests legítimos (ver wiki:
// fixflota-csrf-race-condition-psid). SameSite + el secreto dan la protección real.
const { doubleCsrfProtection, generateCsrfToken } = doubleCsrf({
  getSecret: () => {
    const secreto = process.env.CSRF_SECRET;
    if (!secreto) throw new Error("Falta CSRF_SECRET en el entorno");
    return secreto;
  },
  getSessionIdentifier: () => "vetria",
  cookieName: isProd ? "__Host-csrf-token" : "csrf-token",
  cookieOptions: {
    httpOnly: false, // el frontend lo lee para reenviarlo en el header
    secure: isProd,
    sameSite: sameSiteConfigurado(),
    path: "/",
  },
  getCsrfTokenFromRequest: (req) => req.headers["x-csrf-token"],
});

export const csrfProtection = doubleCsrfProtection;

// GET /csrf-token: siembra la cookie y devuelve el token para el header X-CSRF-Token.
export function issueCsrfToken(req: Request, res: Response) {
  res.json({ csrfToken: generateCsrfToken(req, res) });
}
