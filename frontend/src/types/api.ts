// Formas que devuelve el backend (ver docs/backend-base.md). Los ids Int llegan
// como number; los BigInt (auditoría, legajos, períodos...) como string.

export interface EmpresaAcceso {
  idempresa: number;
  nmempresa: string;
  nmgrupo: string | null;
  nmrol: string;
  idrol: number;
  logoUrl: string | null;
  activa: boolean;
  /** Claves tipo "legajos.ver". */
  permisos: string[];
  /** Códigos de módulos activos; null = todavía no se pidieron (superadmin sin membresía). */
  modulos: string[] | null;
}

export interface UsuarioSesion {
  idusuario: number;
  nombreCompleto: string | null;
  nmusuario: string;
  email: string;
  dni: string | null;
  telefono: string | null;
  fotoUrl: string | null;
  esSuperadmin: boolean;
  empresas: EmpresaAcceso[];
  grupos: { idgrupo: number; nmgrupo: string; idrol: number; nmrol: string }[];
}

export type CodigoModulo = "LIQUIDACION" | "IMPORTACION" | "LEGAJOS" | "PRESENTISMO" | "REPORTES" | "RRHH";
