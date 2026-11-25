import type { NextFunction, Request, Response } from "express";
import { prisma } from "../services/prisma";
import { supabaseAuth } from "../services/supabase";
import { ACCESS_TOKEN_COOKIE } from "../utils/cookies";

// Valida la sesión de Supabase (cookie httpOnly) y carga req.usuario.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (!accessToken) return res.status(401).json({ error: "No autenticado" });

  const { data, error } = await supabaseAuth().auth.getUser(accessToken);
  if (error || !data.user) return res.status(401).json({ error: "Sesión inválida o expirada" });

  const usuario = await prisma.usuario.findUnique({ where: { authId: data.user.id } });
  if (!usuario || usuario.deletedAt) return res.status(401).json({ error: "Usuario no encontrado" });
  if (!usuario.activo) return res.status(403).json({ error: "Usuario inactivo" });

  req.usuario = usuario;
  next();
}

export function requireSuperadmin(req: Request, res: Response, next: NextFunction) {
  if (!req.usuario) return res.status(401).json({ error: "No autenticado" });
  if (!req.usuario.esSuperadmin) return res.status(403).json({ error: "Solo un superadmin puede hacer esto" });
  next();
}
