import type { Response } from "express";

export const ACCESS_TOKEN_COOKIE = "sb-access-token";
export const REFRESH_TOKEN_COOKIE = "sb-refresh-token";

// Cookies httpOnly: el token nunca queda al alcance de JavaScript del navegador
// (nada en localStorage). sameSite "none" + secure hacen falta en producción
// cuando frontend y backend viven en dominios distintos; en desarrollo, "lax".
function baseCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? "none" : "lax") as "none" | "lax",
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
