import { GRUPOS_MENU, type Pantalla } from "@/app/pantallas";

// VETRIA es la PLATAFORMA (el sistema); las empresas cliente son las que lo usan. Cada pantalla es de uno de
// estos tres ámbitos, y de eso salen el menú del equipo, la línea de contexto bajo el título y el aviso de
// «solo lectura». Para agregar una pantalla, ver docs/frontend.md.
//
//  - plataforma: administración de Vetria (altas de empresas, grupos, equipo, inicio del equipo).
//  - catalogo:   información compartida por todas las empresas (convenios, conceptos, parámetros legales...).
//  - empresa:    datos de UNA empresa cliente (legajos, novedades, liquidaciones, usuarios...).
export type Ambito = "plataforma" | "catalogo" | "empresa";

const PLATAFORMA = new Set(["/", "/empresas", "/grupos", "/equipo"]);
const CATALOGO = new Set(["/convenios", "/convenios/:id", "/catalogos", "/parametros", "/conceptos", "/conceptos/:id"]);

/** Para el equipo de Vetria, «Inicio» es el tablero de la plataforma; para las empresas, es el inicio de su empresa. */
export function ambitoDe(ruta: string, esEquipo: boolean): Ambito {
  if (ruta === "/") return esEquipo ? "plataforma" : "empresa";
  if (PLATAFORMA.has(ruta)) return "plataforma";
  if (CATALOGO.has(ruta)) return "catalogo";
  return "empresa";
}

/** Quién usa la pantalla, en una línea. `esEquipo`: quien lo lee es del equipo de Vetria (el resto habla de «tu empresa»). */
export function quienUsa(ambito: Ambito, esEquipo = true): string {
  switch (ambito) {
    case "plataforma":
      return "La usa el equipo de Vetria para administrar la plataforma. Las empresas cliente no la ven.";
    case "catalogo":
      return esEquipo
        ? "Información compartida por todas las empresas. La mantiene el equipo de Vetria; las empresas la consultan."
        : "Información que Vetria mantiene para todas las empresas. Vos la consultás.";
    case "empresa":
      return esEquipo
        ? "Trabaja con los datos de una sola empresa. La usan las personas de esa empresa y, cuando la opera, el equipo de Vetria."
        : "Trabaja con los datos de tu empresa. Lo que ves y podés hacer depende de tu rol.";
  }
}

export interface SeccionMenu {
  clave: string;
  titulo: string;
  /** Línea chica bajo el título (por ejemplo, la empresa que se está operando). */
  nota?: string;
  items: Pantalla[];
}

/**
 * Secciones del menú. Una empresa cliente ve las de siempre (Sueldos, Administración...). El equipo de Vetria las ve
 * separadas por lo que son: la plataforma, el catálogo compartido y LA empresa que está operando.
 */
export function seccionesDeMenu(visibles: Pantalla[], esEquipo: boolean, nombreEmpresa: string | null): SeccionMenu[] {
  if (!esEquipo) {
    return GRUPOS_MENU.map((g) => ({ clave: g, titulo: g, items: visibles.filter((p) => p.grupo === g) }));
  }
  const de = (ambito: Ambito, grupo?: Pantalla["grupo"]) =>
    visibles.filter((p) => ambitoDe(p.ruta, true) === ambito && (!grupo || p.grupo === grupo));
  return [
    { clave: "plataforma", titulo: "Plataforma Vetria", nota: "Administración del sistema", items: de("plataforma") },
    { clave: "catalogo", titulo: "Catálogo general", nota: "Compartido por todas las empresas", items: de("catalogo") },
    { clave: "empresa-sueldos", titulo: "Empresa que operás", nota: nombreEmpresa ?? "Elegí una empresa arriba", items: de("empresa", "General").concat(de("empresa", "Sueldos")) },
    { clave: "empresa-admin", titulo: "Administración de la empresa", items: de("empresa", "Administración") },
  ];
}
