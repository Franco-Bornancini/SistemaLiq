// Enlaces internos que el asistente puede proponer. Lista CERRADA que replica `frontend/src/app/pantallas.ts`
// (misma ruta, mismo permiso, mismos módulos). El modelo nunca arma una ruta: las herramientas piden un enlace por
// clave, con ids numéricos, y solo sale si la persona puede entrar a esa pantalla.
import type { ContextoUsuario, Enlace } from "./herramientasTipos";

interface Pantalla {
  patron: string;
  titulo: string;
  permiso?: string;
  /** Todos tienen que estar activos. */
  modulos?: string[];
  /** Alcanza con uno. */
  algunModulo?: string[];
}

export const PANTALLAS_ENLAZABLES = {
  inicio: { patron: "/", titulo: "Inicio" },
  legajos: { patron: "/legajos", titulo: "Legajos", permiso: "legajos.ver" },
  legajo: { patron: "/legajos/:id", titulo: "Legajo", permiso: "legajos.ver" },
  novedades: { patron: "/novedades", titulo: "Novedades", permiso: "novedades.ver", algunModulo: ["PRESENTISMO", "IMPORTACION"] },
  importacion: { patron: "/importacion", titulo: "Importación", permiso: "importaciones.ver", modulos: ["IMPORTACION"] },
  convenios: { patron: "/convenios", titulo: "Convenios", permiso: "convenios.ver" },
  convenio: { patron: "/convenios/:id", titulo: "Convenio", permiso: "convenios.ver" },
  parametros: { patron: "/parametros", titulo: "Parámetros legales", permiso: "parametros.ver" },
  conceptos: { patron: "/conceptos", titulo: "Conceptos", permiso: "conceptos.ver" },
  concepto: { patron: "/conceptos/:id", titulo: "Concepto", permiso: "conceptos.ver" },
  liquidaciones: { patron: "/liquidaciones", titulo: "Liquidaciones", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"] },
  liquidacion: { patron: "/liquidaciones/:id", titulo: "Liquidación", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"] },
  legajoLiquidado: { patron: "/liquidaciones/:id/legajos/:idll", titulo: "Legajo liquidado", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"] },
  simulador: { patron: "/simulador", titulo: "Simulador de costo", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"] },
  reportes: { patron: "/reportes", titulo: "Reportes", permiso: "reportes.ver", algunModulo: ["LIQUIDACION", "REPORTES"] },
  usuarios: { patron: "/usuarios", titulo: "Usuarios", permiso: "usuarios.ver" },
  roles: { patron: "/roles", titulo: "Roles y permisos", permiso: "roles.ver" },
  auditoria: { patron: "/auditoria", titulo: "Auditoría", permiso: "auditoria.ver" },
} as const satisfies Record<string, Pantalla>;

export type ClavePantalla = keyof typeof PANTALLAS_ENLAZABLES;

const SOLO_DIGITOS = /^\d{1,18}$/;

function puedeEntrar(ctx: ContextoUsuario, p: Pantalla): boolean {
  if (p.modulos && !p.modulos.every((m) => ctx.modulos.has(m))) return false;
  if (p.algunModulo && !p.algunModulo.some((m) => ctx.modulos.has(m))) return false;
  if (p.permiso && !ctx.esSuperadmin && !ctx.permisos.has(p.permiso)) return false;
  return true;
}

/** Enlace a una pantalla, o null si faltan ids, no son numéricos, o la persona no puede entrar. */
export function enlaceA(ctx: ContextoUsuario, clave: ClavePantalla, ids: { id?: string | number | bigint; idll?: string | number | bigint } = {}, texto?: string): Enlace | null {
  const p: Pantalla = PANTALLAS_ENLAZABLES[clave];
  if (!puedeEntrar(ctx, p)) return null;
  let ruta = p.patron;
  if (ruta.includes(":id")) {
    const id = String(ids.id ?? "");
    if (!SOLO_DIGITOS.test(id)) return null;
    ruta = ruta.replace(":id", id);
  }
  if (ruta.includes(":idll")) {
    const idll = String(ids.idll ?? "");
    if (!SOLO_DIGITOS.test(idll)) return null;
    ruta = ruta.replace(":idll", idll);
  }
  return { texto: texto ?? p.titulo, ruta };
}

/** ¿Puede esta persona abrir la pantalla de esa ruta del frontend (con o sin ids)? Para decir «eso lo hace otro rol». */
export function puedeAbrirRuta(ctx: ContextoUsuario, ruta: string): boolean | null {
  const limpia = ruta.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const segs = limpia.split("/");
  for (const p of Object.values(PANTALLAS_ENLAZABLES) as Pantalla[]) {
    const ps = p.patron.split("/");
    if (ps.length === segs.length && ps.every((s, i) => s.startsWith(":") || s === segs[i])) return puedeEntrar(ctx, p);
  }
  return null; // pantalla que el asistente no conoce (p. ej. plataforma)
}

// Forma válida de un enlace que llegue al panel: ruta interna, solo segmentos de esta lista y ids numéricos.
const RE_RUTA = /^\/(?:(?:legajos|novedades|importacion|convenios|parametros|conceptos|liquidaciones|simulador|reportes|usuarios|roles|auditoria)(?:\/\d{1,18}(?:\/legajos\/\d{1,18})?)?)?$/;

export function enlaceValido(e: unknown): e is Enlace {
  if (!e || typeof e !== "object") return false;
  const { texto, ruta } = e as Partial<Enlace>;
  return typeof texto === "string" && texto.length > 0 && texto.length <= 80 && typeof ruta === "string" && RE_RUTA.test(ruta);
}
