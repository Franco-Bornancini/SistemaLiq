import type { Usuario } from "@prisma/client";

export interface EmpresaActiva {
  idempresa: number;
  idrol: number;
}

// Permisos de la empresa activa, ya resueltos por resolveEmpresaActiva (camino
// rápido) para que requirePermiso no vuelva a consultarlos.
export interface PermisosAdelantados {
  idempresa: number;
  idrol: number;
  permisos: Promise<Set<string>>;
}

declare global {
  namespace Express {
    interface Request {
      usuario?: Usuario;
      empresaActiva?: EmpresaActiva;
      permisosAdelantados?: PermisosAdelantados;
    }
  }
}

export {};
