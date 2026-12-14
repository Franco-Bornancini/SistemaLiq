import type { NextFunction, Request, Response } from "express";
import { prisma } from "../services/prisma";
import { puedeEditarCatalogo } from "../services/equipo.service";
import { supabaseAuth } from "../services/supabase";
import { ACCESS_TOKEN_COOKIE } from "../utils/cookies";

// `sub` del JWT SIN verificar. Solo sirve para pedir el usuario a la base mientras
// Supabase valida el token; nunca para autorizar.
function subSinVerificar(token: string): string | null {
  try {
    const { sub } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

const buscarUsuario = (authId: string) => prisma.usuario.findUnique({ where: { authId } });

// Valida la sesión de Supabase (cookie httpOnly) y carga req.usuario.
//
// La validación (HTTP a Supabase) y la lectura del usuario (base) corren en
// paralelo para no sumar las dos demoras. Se sigue confiando SOLO en lo que
// responde getUser: si rechaza el token, o el id no coincide, lo leído se descarta.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (!accessToken) return res.status(401).json({ error: "No autenticado" });

  const sub = subSinVerificar(accessToken);
  const adelantado = sub
    ? buscarUsuario(sub).then(
        (usuario) => ({ usuario }),
        (error: unknown) => ({ error })
      )
    : null;

  const { data, error } = await supabaseAuth().auth.getUser(accessToken);
  if (error || !data.user) return res.status(401).json({ error: "Sesión inválida o expirada" });

  const leido = adelantado && data.user.id === sub ? await adelantado : { usuario: await buscarUsuario(data.user.id) };
  if ("error" in leido) throw leido.error;
  const { usuario } = leido;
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

// Escribir el catálogo GLOBAL (convenios, categorías, escalas, parámetros legales, conceptos de sistema y de
// convenio): superadmin, o miembro del equipo de Vetria con `catalogo.editar`. Va después de requireAuth y NO
// necesita empresa activa ni cartera. Ningún permiso de una empresa cliente (convenios.editar, conceptos.editar…)
// alcanza: el administrador de un cliente nunca pasa por acá.
export async function requireEditorCatalogo(req: Request, res: Response, next: NextFunction) {
  if (!req.usuario) return res.status(401).json({ error: "No autenticado" });
  if (!(await puedeEditarCatalogo(req.usuario))) {
    return res.status(403).json({ error: "El catálogo general lo edita solo el equipo de Vetria con permiso para eso" });
  }
  next();
}
