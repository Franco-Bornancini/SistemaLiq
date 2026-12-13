import type { Usuario } from "@prisma/client";

export interface EmpresaActiva {
  idempresa: number;
  idrol: number;
  // Solo si entró por la cartera del equipo de Vetria: los módulos que el miembro puede ver. Los módulos
  // efectivos son los de la empresa ∩ estos.
  modulosPermitidos?: Set<string>;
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
