import type { Response } from "express";

export const ACCESS_TOKEN_COOKIE = "sb-access-token";
export const REFRESH_TOKEN_COOKIE = "sb-refresh-token";

// Cookies httpOnly: el token nunca queda al alcance de JavaScript del navegador
// (nada en localStorage). sameSite "none" + secure hacen falta en producción
// cuando frontend y backend viven en dominios distintos; en desarrollo, "lax".
// COOKIE_SAMESITE (lax | strict | none) lo fuerza: con el despliegue de Cloudflare, donde
// el navegador ve UN solo origen (la API cuelga de /api), corresponde "lax".
export function sameSiteConfigurado(): "none" | "lax" | "strict" {
  const v = process.env.COOKIE_SAMESITE?.toLowerCase();
  if (v === "none" || v === "lax" || v === "strict") return v;
  return process.env.NODE_ENV === "production" ? "none" : "lax";
}

function baseCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: sameSiteConfigurado(),
    path: "/",
  };
}

export function setSessionCookies(
  res: Response,
  params: { accessToken: string; refreshToken: string; accessTokenExpiresInSeconds: number }
) {
  res.cookie(ACCESS_TOKEN_COOKIE, params.accessToken, {
    ...baseCookieOptions(),
    maxAge: params.accessTokenExpiresInSeconds * 1000,
  });
  res.cookie(REFRESH_TOKEN_COOKIE, params.refreshToken, {
    ...baseCookieOptions(),
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookies(res: Response) {
  res.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions());
  res.clearCookie(REFRESH_TOKEN_COOKIE, baseCookieOptions());
}
