import { api } from "@/lib/api";
import type { CodigoModulo } from "@/types/api";

export interface Rol {
  idrol: number;
  nmrol: string;
  permisos: string[];
}

export interface Permiso {
  idpermiso: number;
  clave: string;
  nmpermiso: string;
  modulo: string;
}

export const listarRoles = () => api.get<Rol[]>("/roles");
export const listarPermisos = () => api.get<Permiso[]>("/permisos");
export const crearRol = (datos: { nmrol: string; permisos: string[] }) => api.post<{ idrol: number }>("/roles", datos);
export const editarRol = (idrol: number, datos: { nmrol: string; permisos: string[]; aplicarACascada: boolean }) =>
  api.put<{ idrol: number; cambios: boolean }>(`/roles/${idrol}`, datos);
export const eliminarRol = (idrol: number) => api.delete(`/roles/${idrol}`);

/** Rol plantilla reservado para el portal del colaborador (todavía no tiene pantallas). */
export const ROL_COLABORADOR = "Colaborador";

const NOMBRES_MODULO: Record<string, string> = {
  LIQUIDACION: "Liquidación",
  IMPORTACION: "Importación",
  PRESENTISMO: "Presentismo",
  REPORTES: "Reportes",
  PORTAL: "Portal del colaborador",
};

/**
 * Módulos que respaldan un permiso (alcanza con uno), o null si no depende de ninguno. Es el mapa del
 * backend (docs/modelo-dos-ramas.md §4): el backend responde 400 si un rol lleva permisos de un módulo
 * que la empresa no tiene habilitado; acá se deshabilitan antes de llegar a eso.
 */
export function modulosDePermiso(clave: string): CodigoModulo[] | null {
  const prefijo = clave.split(".")[0];
  switch (prefijo) {
    case "liquidaciones":
    case "recibos":
      return ["LIQUIDACION"];
    case "importaciones":
      return ["IMPORTACION"];
    case "reportes":
      return ["REPORTES"];
    case "novedades":
      return ["PRESENTISMO", "IMPORTACION"];
    case "periodos":
      return ["PRESENTISMO", "IMPORTACION", "LIQUIDACION"];
    case "portal":
      return ["PORTAL"];
    default:
      return null;
  }
}

/** «Liquidación» o «Presentismo o Importación», para explicar qué módulo falta. */
export const nombreDeModulos = (codigos: string[]) => codigos.map((c) => NOMBRES_MODULO[c] ?? c).join(" o ");

/** Qué hace cada rol plantilla, en palabras simples. Los roles que la empresa crea o renombra usan `descripcionDeRol`. */
const DESCRIPCION_ROL: Record<string, string> = {
  "Administrador de empresa":
    "Maneja todo lo de la empresa: crea cuentas y roles, arma convenios, conceptos y fórmulas, carga y liquida. No da de alta empresas ni habilita módulos: eso lo hace Vetria.",
  Liquidador: "Carga y aprueba novedades, abre y cierra períodos, calcula y cierra liquidaciones y genera recibos y reportes. No administra cuentas ni roles, ni arma fórmulas.",
  "Operador de novedades": "Carga y corrige las novedades del mes (faltas, horas extra, licencias), también desde Excel. Ve legajos y períodos. No las aprueba ni liquida.",
  Consulta: "Solo mira: legajos, novedades, liquidaciones, recibos y reportes. No puede cambiar nada.",
  Contador: "Mira liquidaciones, recibos, reportes y sueldos, y los puede descargar. No carga ni cambia nada.",
  Colaborador: "Reservado para el portal del colaborador: ver su propio recibo y sus datos. Todavía no tiene pantallas.",
  "Equipo de Vetria": "Personal de Vetria. Liquida en las empresas tercerizadas y solo mira en las de autogestión.",
};

/** Descripción corta de un rol: la conocida, o un resumen armado con sus permisos si es un rol propio de la empresa. */
export function descripcionDeRol(nmrol: string, permisos: string[]): string {
  const conocida = DESCRIPCION_ROL[nmrol];
  if (conocida) return conocida;
  if (permisos.length === 0) return "Rol propio de la empresa, sin permisos todavía.";
  const cambia = permisos.some((c) => !c.endsWith(".ver") && !c.endsWith(".exportar"));
  return cambia
    ? `Rol propio de la empresa. Puede ver y también cargar o cambiar datos (${permisos.length} permisos).`
    : `Rol propio de la empresa. Solo puede mirar (${permisos.length} permisos).`;
}

/** Grupos de permisos con un título claro, una explicación y el orden en que se muestran. */
const GRUPOS: Array<[string, string]> = [
  ["Legajos", "Las fichas de las personas que trabajan en la empresa."],
  ["Datos sensibles", "Cuentas bancarias, documentos y sueldos de cada persona."],
  ["Novedades", "Faltas, horas extra, licencias y otros datos del mes."],
  ["Importaciones", "Cargar novedades desde un Excel o CSV."],
  ["Períodos", "Los meses de trabajo: abrirlos, cerrarlos y reabrirlos."],
  ["Liquidaciones", "El cálculo de los sueldos de cada mes."],
  ["Recibos", "Los recibos de sueldo."],
  ["Reportes", "Resúmenes de nómina y por concepto."],
  ["Convenios", "Convenios colectivos y sus escalas salariales."],
  ["Conceptos", "Los conceptos del recibo y sus fórmulas."],
  ["Parámetros legales", "Topes, alícuotas y otros valores de la ley."],
  ["Catálogos", "Listas de apoyo: obras sociales, sindicatos, bancos."],
  ["Usuarios", "Las cuentas de las personas de la empresa."],
  ["Roles", "Qué puede hacer cada rol."],
  ["Auditoría", "El registro de quién hizo qué y cuándo."],
  ["Empresas", "Los datos de la empresa. El alta y la baja las hace Vetria."],
  ["Grupos", "El grupo de empresas. El alta y la baja las hace Vetria."],
  ["Módulos", "Ver qué módulos tiene la empresa. Activarlos lo hace Vetria."],
  ["Portal del colaborador", "Lo que cada persona ve de sí misma (todavía sin pantallas)."],
];

export const explicacionDeGrupo = (grupo: string) => GRUPOS.find(([g]) => g === grupo)?.[1];

/** Aclaraciones de los permisos cuyo nombre solo no alcanza. */
const AYUDA_PERMISO: Record<string, string> = {
  "legajos.ver_datos_bancarios": "CBU y cuentas donde se cobra",
  "legajos.editar_datos_bancarios": "Cambiar el CBU y las cuentas",
  "legajos.ver_documentos": "DNI, contratos y otros archivos",
  "legajos.ver_remuneracion": "Cuánto cobra cada persona",
  "novedades.aprobar": "Dar por buenas las novedades antes de liquidar",
  "importaciones.deshacer": "Anular una carga de Excel ya hecha",
  "importaciones.mapeos": "Guardar cómo se leen las columnas del Excel",
  "periodos.reabrir": "Volver a abrir un mes ya cerrado",
  "liquidaciones.reabrir": "Volver a abrir una liquidación cerrada",
  "liquidaciones.anular": "Dejar sin efecto una liquidación",
  "recibos.generar": "Armar los recibos en PDF",
};

export const ayudaDePermiso = (clave: string) => AYUDA_PERMISO[clave];

/** Permisos agrupados por título, en un orden pensado para leerlos (los grupos desconocidos van al final). */
export function agruparPorModulo(permisos: Permiso[]): [string, Permiso[]][] {
  const grupos = new Map<string, Permiso[]>();
  for (const p of permisos) grupos.set(p.modulo, [...(grupos.get(p.modulo) ?? []), p]);
  const orden = (g: string) => {
    const i = GRUPOS.findIndex(([nombre]) => nombre === g);
    return i === -1 ? GRUPOS.length : i;
  };
  return [...grupos].sort((a, b) => orden(a[0]) - orden(b[0]));
}

/** Nombres de los módulos de la empresa que faltan para los permisos dados (sin repetir). */
export function modulosFaltantes(claves: string[], tieneModulo: (codigo: CodigoModulo) => boolean): string[] {
  const nombres = new Set<string>();
  for (const c of claves) {
    const m = modulosDePermiso(c);
    if (m !== null && !m.some(tieneModulo)) nombres.add(nombreDeModulos(m));
  }
  return [...nombres];
}
