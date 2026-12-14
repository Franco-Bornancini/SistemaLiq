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
      // Una ruta de conceptos pasó solo por catalogo.editar (sin el permiso de la empresa activa).
      soloCatalogo?: boolean;
      // Lectura/escritura del catálogo global sin empresa activa (catalogo.ver / catalogo.editar).
      sinEmpresa?: boolean;
    }
  }
}

export {};
