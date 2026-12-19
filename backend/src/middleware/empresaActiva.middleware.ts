import type { NextFunction, Request, Response } from "express";
import { resolverAccesoEmpresas, resolverEmpresaYPermisos } from "../services/permisos.service";
import { prisma } from "../services/prisma";
import { registrarAccesoEquipoSiCorresponde } from "../services/accesoEquipo.service";
import { esMiembroDelEquipo } from "../services/equipo.service";

// Debe correr después de requireAuth. Resuelve a qué empresa pertenece la request
// y con qué rol: header X-Empresa-Id si viene, o la primera empresa accesible (el equipo de Vetria no: elige).
// Siempre valida membresía real: nunca confía en un idempresa del cliente.
//
// Una empresa a la que el usuario no pertenece responde 403 "No pertenecés a esa
// empresa" (es una empresa que el usuario conoce porque la eligió en el selector).
// Los recursos DENTRO de una empresa (un legajo de otra empresa, por id) responden
// 404 desde los services, para no revelar que existen.
//
// Un superadmin puede no tener membresía: bypassea membresía y permisos. Un miembro del equipo de
// Vetria entra por su CARTERA (no es miembro de la empresa del cliente) con permisos y módulos
// recortados. En los dos casos, al entrar a una empresa en la que NO es miembro se registra
// ACCESO_EQUIPO en la auditoría de esa empresa, una vez por hora (ver accesoEquipo.service.ts).
type Resuelto = NonNullable<Awaited<ReturnType<typeof resolverEmpresaYPermisos>>>;

// Deja la empresa activa y los permisos en la request. Si el acceso viene de la cartera del equipo, además
// fija los módulos que el miembro puede ver y registra el ACCESO_EQUIPO.
async function fijarEmpresa(req: Request, idempresa: number, resuelto: Resuelto) {
  req.empresaActiva = { idempresa, idrol: resuelto.idrol, ...(resuelto.equipo ? { modulosPermitidos: resuelto.equipo.modulosPermitidos } : {}) };
  req.permisosAdelantados = { idempresa, idrol: resuelto.idrol, permisos: Promise.resolve(resuelto.permisos) };
  if (resuelto.equipo) await registrarAccesoEquipoSiCorresponde(req.usuario!, idempresa, resuelto.equipo.fueraDeCartera ? "lectura_global" : "cartera", req.ip);
}

export async function resolveEmpresaActiva(req: Request, res: Response, next: NextFunction) {
  if (!req.usuario) return res.status(401).json({ error: "No autenticado" });
  const usuario = req.usuario;

  const header = req.headers["x-empresa-id"];
  const solicitada = Array.isArray(header) ? header[0] : header;
  const explicita = solicitada !== undefined && solicitada !== "" && solicitada !== "all";
  const idExplicito = Number(solicitada);

  if (explicita && !Number.isSafeInteger(idExplicito)) {
    return res.status(400).json({ error: "X-Empresa-Id inválido" });
  }

  // Camino rápido (usuario normal, empresa explícita): membresía, rol, empresa
  // suspendida y permisos salen de UNA consulta y requirePermiso ya no consulta.
  if (explicita && !usuario.esSuperadmin) {
    const resuelto = await resolverEmpresaYPermisos(usuario.idusuario, idExplicito);
    if (!resuelto) return res.status(403).json({ error: "No pertenecés a esa empresa" });
    if (resuelto.activa === false) return res.status(403).json({ error: "Esta empresa está suspendida" });
    await fijarEmpresa(req, idExplicito, resuelto);
    return next();
  }

  if (usuario.esSuperadmin) {
    if (explicita) {
      const existe = await prisma.empresa.findFirst({ where: { idempresa: idExplicito, deletedAt: null }, select: { idempresa: true } });
      if (!existe) return res.status(404).json({ error: "Empresa no encontrada" });
      await registrarAccesoEquipoSiCorresponde(usuario, idExplicito, "superadmin", req.ip);
      req.empresaActiva = { idempresa: idExplicito, idrol: 0 };
    }
    return next();
  }

  // Sin header: el equipo de Vetria NO queda pegado a una empresa (igual que el superadmin): tiene que elegir una
  // (docs/equipo-vetria-y-cartera.md §2). Las rutas de empresa responden 400 «elegí una empresa».
  if (await esMiembroDelEquipo(usuario.idusuario)) return next();

  // Sin header (usuario de una empresa cliente): la primera empresa accesible (menor id).
  const accesos = await resolverAccesoEmpresas(usuario.idusuario, false);
  if (accesos.size === 0) return res.status(403).json({ error: "El usuario no pertenece a ninguna empresa" });
  const idempresa = [...accesos.keys()].sort((a, b) => a - b)[0];
  const resuelto = await resolverEmpresaYPermisos(usuario.idusuario, idempresa);
  if (!resuelto) return res.status(403).json({ error: "No pertenecés a esa empresa" });
  if (resuelto.activa === false) return res.status(403).json({ error: "Esta empresa está suspendida" });
  await fijarEmpresa(req, idempresa, resuelto);
  next();
}

// Para rutas que necesitan una empresa concreta (todo lo de negocio): un
// superadmin sin X-Empresa-Id no tiene empresa activa y tiene que elegir una.
export function requireEmpresaActiva(req: Request, res: Response, next: NextFunction) {
  if (!req.empresaActiva) return res.status(400).json({ error: "Falta X-Empresa-Id: elegí una empresa" });
  next();
}
