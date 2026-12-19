// Formas que devuelve el backend (ver docs/backend-base.md). Los ids Int llegan
// como number; los BigInt (auditoría, legajos, períodos...) como string.

export type Modalidad = "TERCERIZADA" | "AUTOGESTION";

export const MODALIDADES: Record<Modalidad, { texto: string; ayuda: string }> = {
  TERCERIZADA: { texto: "Tercerizada", ayuda: "Vetria liquida los sueldos con su sistema." },
  AUTOGESTION: { texto: "Autogestión", ayuda: "La empresa usa el sistema por su cuenta; el equipo de Vetria la acompaña en modo lectura." },
};

export type AlcanceEmpresas = "CARTERA" | "TODAS_LECTURA";
/** Qué ve del seguimiento de la cartera (tablero y panel): nada, solo su cartera, o todo lo que su alcance deja mirar. */
export type VistaSeguimiento = "NINGUNA" | "ASIGNADAS" | "TODAS";
export type AccesoEmpresa = "membresia" | "equipo";

export interface EmpresaAcceso {
  idempresa: number;
  nmempresa: string;
  nmgrupo: string | null;
  nmrol: string;
  idrol: number;
  logoUrl: string | null;
  activa: boolean;
  modalidad: Modalidad;
  /** 'membresia': es miembro de la empresa. 'equipo': entra por la cartera del equipo de Vetria. */
  acceso: AccesoEmpresa;
  /** Empresa «de la casa» de Vetria (p. ej. una de pruebas): no es un cliente. Se muestra aparte y no cuenta en la cartera. */
  interna?: boolean;
  /** El equipo de Vetria solo mira (empresa en autogestión, o fuera de su cartera): no hay acciones de escritura. */
  soloLectura: boolean;
  /** La empresa no está en su cartera: la mira por el alcance «todas las empresas en solo lectura». */
  fueraDeCartera: boolean;
  /** Claves tipo "legajos.ver". */
  permisos: string[];
  /** Códigos de módulos activos; null = todavía no se pidieron (superadmin sin membresía). */
  modulos: string[] | null;
}

export interface PerfilEquipo {
  idrol: number;
  nmrol: string;
  puedeGestionarEmpresas: boolean;
  puedeGestionarGrupos: boolean;
  /** Puede cargar y mantener el catálogo general (convenios, conceptos, parámetros legales). */
  puedeEditarCatalogo: boolean;
  /** Puede ver el catálogo general sin tener una empresa (quien lo edita también lo ve). */
  puedeVerCatalogo: boolean;
  catalogo: "NINGUNO" | "VER" | "EDITAR";
  /** CARTERA: solo las empresas de su cartera. TODAS_LECTURA: además mira (sin escribir) todas las demás. */
  alcanceEmpresas: AlcanceEmpresas;
  /** Seguimiento de la cartera. NINGUNA = no ve el tablero ni el panel de las empresas. */
  vistaSeguimiento: VistaSeguimiento;
  /** Módulos que el superadmin le asignó. */
  modulos: string[];
  /** Grupos (cubren todas sus empresas) y empresas sueltas que tiene asignados. */
  cartera: {
    grupos: { idgrupo: number; nmgrupo: string }[];
    empresas: { idempresa: number; nmempresa: string; idgrupo: number }[];
  };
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
  /** Solo si es miembro del equipo de Vetria (null para el resto y para el superadmin, que ve todo). */
  equipo: PerfilEquipo | null;
  /** `permisos`: lo que puede hacer sobre la cuenta (p. ej. empresas.crear / empresas.editar); no valen dentro de una empresa. */
  grupos: { idgrupo: number; nmgrupo: string; idrol: number; nmrol: string; permisos: string[] }[];
}

export type CodigoModulo = "LIQUIDACION" | "IMPORTACION" | "LEGAJOS" | "PRESENTISMO" | "REPORTES" | "RRHH" | "PORTAL" | "BENEFICIOS" | "DOCUMENTOS" | "ASISTENTE";
