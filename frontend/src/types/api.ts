// Formas que devuelve el backend (ver docs/backend-base.md). Los ids Int llegan
// como number; los BigInt (auditoría, legajos, períodos...) como string.

export type Modalidad = "TERCERIZADA" | "AUTOGESTION";

export const MODALIDADES: Record<Modalidad, { texto: string; ayuda: string }> = {
  TERCERIZADA: { texto: "Tercerizada", ayuda: "Vetria liquida los sueldos con su sistema." },
  AUTOGESTION: { texto: "Autogestión", ayuda: "La empresa usa el sistema; Vetria da soporte y capacitación." },
};

export interface EmpresaAcceso {
  idempresa: number;
  nmempresa: string;
  nmgrupo: string | null;
  nmrol: string;
  idrol: number;
  logoUrl: string | null;
  activa: boolean;
  modalidad: Modalidad;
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
  /** `permisos`: lo que puede hacer sobre la cuenta (p. ej. empresas.crear / empresas.editar); no valen dentro de una empresa. */
  grupos: { idgrupo: number; nmgrupo: string; idrol: number; nmrol: string; permisos: string[] }[];
}

export type CodigoModulo = "LIQUIDACION" | "IMPORTACION" | "LEGAJOS" | "PRESENTISMO" | "REPORTES" | "RRHH";
