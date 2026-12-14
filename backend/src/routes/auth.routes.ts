import { Router } from "express";
import { z } from "zod";
import * as authService from "../services/auth.service";
import { requireAuth } from "../middleware/auth.middleware";
import { loginRateLimiter } from "../middleware/rateLimit.middleware";
import { dniSchema } from "../validators/comunes";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, clearSessionCookies, setSessionCookies } from "../utils/cookies";

const router = Router();

const loginSchema = z.object({ identificador: z.string().trim().min(1), password: z.string().min(1) });

router.post("/login", loginRateLimiter, async (req, res) => {
  const { identificador, password } = loginSchema.parse(req.body);
  const { session, usuario } = await authService.login(identificador, password);
  setSessionCookies(res, {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    accessTokenExpiresInSeconds: session.expires_in ?? 3600,
  });
  res.json({ usuario: await authService.serializeUsuario(usuario) });
});

router.post("/refresh", async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
  if (!refreshToken) return res.status(401).json({ error: "No hay sesión para refrescar" });
  try {
    const session = await authService.refresh(refreshToken);
    setSessionCookies(res, {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      accessTokenExpiresInSeconds: session.expires_in ?? 3600,
    });
    res.json({ status: "ok" });
  } catch (e) {
    clearSessionCookies(res);
    throw e;
  }
});

router.post("/logout", async (req, res) => {
  await authService.logout(req.cookies?.[ACCESS_TOKEN_COOKIE]);
  clearSessionCookies(res);
  res.json({ status: "ok" });
});

// Cierra la sesión en todos los dispositivos (a diferencia de /logout, que cierra solo la actual).
router.post("/logout-todos", requireAuth, async (req, res) => {
  await authService.logout(req.cookies?.[ACCESS_TOKEN_COOKIE], "global");
  clearSessionCookies(res);
  res.json({ status: "ok" });
});

const perfilSchema = z.object({
  nombreCompleto: z.string().trim().min(1, "Ingresá tu nombre"),
  // Vacío: se conserva el actual (una cuenta solo-DNI sigue sin email real).
  email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.email().nullish()),
  dni: dniSchema,
  telefono: z.string().trim().max(40).nullish(),
  fotoUrl: z.url({ protocol: /^https?$/ }).max(500).nullish(),
});
const passwordSchema = z.object({
  actual: z.string().min(1),
  nueva: z.string().min(10, "La contraseña nueva tiene que tener al menos 10 caracteres").max(72),
});

// Edición del PROPIO perfil (cualquier rol). Solo estos campos: nunca roles, permisos, activo ni esSuperadmin.
router.patch("/me", requireAuth, async (req, res) => {
  const actualizado = await authService.editarPerfil(req.usuario!, perfilSchema.parse(req.body));
  res.json({ usuario: await authService.serializeUsuario(actualizado) });
});

router.post("/me/password", requireAuth, loginRateLimiter, async (req, res) => {
  const { actual, nueva } = passwordSchema.parse(req.body);
  await authService.cambiarPassword(req.usuario!, actual, nueva);
  res.json({ status: "ok" });
});

router.get("/me", requireAuth, async (req, res) => res.json({ usuario: await authService.serializeUsuario(req.usuario!) }));

export default router;
