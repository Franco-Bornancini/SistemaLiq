import type { NextFunction, Request, Response } from "express";
import { modulosEfectivosDeEmpresa } from "../services/modulos.service";

// Deben correr después de requireAuth + resolveEmpresaActiva + requireEmpresaActiva.
// resolveEmpresaActiva ya adelanta los permisos (camino rápido), así que acá no
// se consulta nada. El superadmin bypassea todo el chequeo.

async function permisosDe(req: Request): Promise<Set<string> | null> {
  const a = req.permisosAdelantados;
  if (!a || !req.empresaActiva) return null;
  if (a.idempresa !== req.empresaActiva.idempresa) return null;
  return a.permisos;
}

// DENY en usuario_empresa_permisos gana incluso si el rol lo permitía (ya
// resuelto en el set de permisos).
export function requirePermiso(clave: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.usuario) return res.status(401).json({ error: "No autenticado" });
    if (req.usuario.esSuperadmin) return next();
    const permisos = await permisosDe(req);
    if (!permisos) return res.status(401).json({ error: "No autenticado" });
    if (!permisos.has(clave)) return res.status(403).json({ error: "No tenés permiso para esta acción" });
    next();
  };
}

// Alcanza con tener al menos uno.
export function requireAlgunPermiso(...claves: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.usuario) return res.status(401).json({ error: "No autenticado" });
    if (req.usuario.esSuperadmin) return next();
    const permisos = await permisosDe(req);
    if (!permisos) return res.status(401).json({ error: "No autenticado" });
    if (!claves.some((c) => permisos.has(c))) return res.status(403).json({ error: "No tenés permiso para esta acción" });
    next();
  };
}

// Varios guards de módulo en una misma ruta consultan una sola vez (dura lo que la request).
const modulosPorRequest = new WeakMap<Request, Promise<Set<string>>>();
function modulosDe(req: Request): Promise<Set<string>> {
  let p = modulosPorRequest.get(req);
  if (!p) modulosPorRequest.set(req, (p = modulosEfectivosDeEmpresa(req.empresaActiva!.idempresa, req.empresaActiva!.modulosPermitidos)));
  return p;
}

// El módulo tiene que estar activo para la empresa (regla empresa > grupo >
// apagado). Ocultar un menú nunca alcanza: el backend lo valida. Un superadmin
// también está sujeto: un módulo apagado se apaga para todos.
export function requireModulo(codigo: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.empresaActiva) return res.status(400).json({ error: "Falta X-Empresa-Id: elegí una empresa" });
    const activos = await modulosDe(req);
    if (!activos.has(codigo)) return res.status(403).json({ error: "El módulo no está habilitado para esta empresa" });
    next();
  };
}

// Para decisiones DENTRO de un handler (p. ej. ocultar la remuneración): ¿tiene el
// permiso en la empresa activa? El superadmin siempre.
export async function tienePermisoEnRequest(req: Request, clave: string): Promise<boolean> {
  if (!req.usuario) return false;
  if (req.usuario.esSuperadmin) return true;
  const permisos = await permisosDe(req);
  return !!permisos && permisos.has(clave);
}

// Alcanza con tener activo AL MENOS UNO de los módulos (por ejemplo las novedades se
// pueden cargar a mano con PRESENTISMO o llegar por planilla con IMPORTACION).
export function requireAlgunModulo(...codigos: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.empresaActiva) return res.status(400).json({ error: "Falta X-Empresa-Id: elegí una empresa" });
    const activos = await modulosDe(req);
    if (!codigos.some((c) => activos.has(c))) return res.status(403).json({ error: "El módulo no está habilitado para esta empresa" });
    next();
  };
}
