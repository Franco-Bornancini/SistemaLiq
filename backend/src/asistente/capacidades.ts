// Qué puede y qué NO puede hacer esta persona en esta empresa, según sus permisos y los módulos activos. Es lo que le
// permite al asistente orientar «por rol»: si el paso lo hace otro rol, lo dice en vez de mandar a una pantalla cerrada.
// Los permisos y módulos son los mismos de /auth/me (el servidor los resuelve; el asistente no los inventa).
import type { ContextoUsuario } from "./herramientasTipos";

interface Capacidad {
  texto: string;
  permiso?: string;
  /** Todos activos. */
  modulos?: string[];
  /** Alcanza con uno. */
  algunModulo?: string[];
}

const CAPACIDADES: Capacidad[] = [
  { texto: "ver legajos", permiso: "legajos.ver" },
  { texto: "crear y editar legajos", permiso: "legajos.editar" },
  { texto: "cargar novedades", permiso: "novedades.crear", algunModulo: ["PRESENTISMO", "IMPORTACION"] },
  { texto: "aprobar novedades", permiso: "novedades.aprobar", algunModulo: ["PRESENTISMO", "IMPORTACION"] },
  { texto: "importar novedades desde planilla", permiso: "importaciones.importar", modulos: ["IMPORTACION"] },
  { texto: "abrir períodos", permiso: "periodos.crear" },
  { texto: "cerrar períodos", permiso: "periodos.cerrar" },
  { texto: "reabrir períodos", permiso: "periodos.reabrir" },
  { texto: "ver liquidaciones, recibos y el simulador", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"] },
  { texto: "crear y calcular liquidaciones", permiso: "liquidaciones.calcular", modulos: ["LIQUIDACION"] },
  { texto: "cerrar liquidaciones", permiso: "liquidaciones.cerrar", modulos: ["LIQUIDACION"] },
  { texto: "reabrir o anular liquidaciones", permiso: "liquidaciones.reabrir", modulos: ["LIQUIDACION"] },
  { texto: "bajar recibos en PDF", permiso: "recibos.exportar", modulos: ["LIQUIDACION"] },
  { texto: "ver y exportar reportes", permiso: "reportes.ver", algunModulo: ["LIQUIDACION", "REPORTES"] },
  { texto: "ver conceptos, convenios y parámetros legales", permiso: "conceptos.ver" },
  { texto: "administrar usuarios y roles de la empresa", permiso: "usuarios.crear" },
  { texto: "ver la auditoría", permiso: "auditoria.ver" },
];

function tiene(ctx: ContextoUsuario, c: Capacidad): boolean {
  if (c.modulos && !c.modulos.every((m) => ctx.modulos.has(m))) return false;
  if (c.algunModulo && !c.algunModulo.some((m) => ctx.modulos.has(m))) return false;
  if (c.permiso && !ctx.esSuperadmin && !ctx.permisos.has(c.permiso)) return false;
  return true;
}

export function capacidadesDe(ctx: ContextoUsuario): { puede: string[]; noPuede: string[] } {
  const puede: string[] = [];
  const noPuede: string[] = [];
  for (const c of CAPACIDADES) (tiene(ctx, c) ? puede : noPuede).push(c.texto);
  return { puede, noPuede };
}

export const MENSAJE_SOLO_LECTURA =
  "Si la empresa es de autogestión y la persona es del equipo de Vetria, solo puede mirar: la empresa es quien carga y liquida.";
