import { Aviso } from "@/components/ui/aviso";
import type { AlcanceEmpresas } from "@/types/api";
import type { NivelCatalogo } from "./api";

// Pantallas del menú que habilita cada módulo del miembro (espejo de `pantallas.ts`: mismo módulo, misma pantalla).
const PANTALLAS_POR_MODULO: Record<string, string[]> = {
  LEGAJOS: ["Legajos"],
  PRESENTISMO: ["Novedades"],
  IMPORTACION: ["Importación", "Novedades"],
  LIQUIDACION: ["Liquidaciones", "Simulador de costo"],
  REPORTES: ["Reportes", "Costo laboral (junto con Liquidación)"],
};
// Estos módulos sueltos no abren nada solos: se aclara en vez de listarlos como si dieran pantallas.
const SIN_PANTALLA_PROPIA = ["PORTAL", "BENEFICIOS", "DOCUMENTOS"];

export interface EntradaResumen {
  modulos: string[];
  idsGrupos: number[];
  idsEmpresas: number[];
  alcance: AlcanceEmpresas;
  catalogo: NivelCatalogo;
  gestionaEmpresas: boolean;
  gestionaGrupos: boolean;
  /** Catálogo completo de módulos, para nombrar los que NO tiene. */
  catalogoModulos: Array<{ codigo: string; nmmodulo: string }>;
}

const lista = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

/** Frases «este miembro ve…» a partir de lo que se está configurando. Pura: se prueba sin pantalla. */
export function frasesDeAcceso(e: EntradaResumen): { ve: string[]; noVe: string[]; avisos: string[] } {
  const ve: string[] = [];
  const avisos: string[] = [];
  const sinCartera = e.idsGrupos.length === 0 && e.idsEmpresas.length === 0;

  if (sinCartera) {
    ve.push(e.alcance === "TODAS_LECTURA" ? "Empresas: todas." : "Empresas: ninguna. Solo ve Inicio, Empresa activa y Grupos.");
  } else {
    const partes = [e.idsGrupos.length > 0 && cuenta(e.idsGrupos.length, "grupo (con todas sus empresas)", "grupos (con todas sus empresas)"), e.idsEmpresas.length > 0 && cuenta(e.idsEmpresas.length, "empresa suelta", "empresas sueltas")].filter(Boolean) as string[];
    ve.push(`Empresas que atiende: ${lista(partes)}${e.alcance === "TODAS_LECTURA" ? "; y todas las demás" : ""}.`);
  }

  const pantallas = new Set<string>();
  for (const m of e.modulos) for (const p of PANTALLAS_POR_MODULO[m] ?? []) pantallas.add(p);
  if (pantallas.size > 0) ve.push(`Pantallas de las empresas: ${lista([...pantallas])}.`);
  const sinPantalla = e.modulos.filter((m) => SIN_PANTALLA_PROPIA.includes(m));
  if (sinPantalla.length > 0) avisos.push("PORTAL, BENEFICIOS y DOCUMENTOS todavía no tienen pantallas: marcarlos no cambia lo que ve.");
  if (e.modulos.length === 0 && !sinCartera) avisos.push("Tiene empresas pero ningún módulo: entra a la empresa y no ve ninguna pantalla de trabajo.");

  if (!sinCartera || e.alcance === "TODAS_LECTURA") ve.push("En una empresa tercerizada opera y liquida, con lo que permiten su rol y sus módulos; en una de autogestión solo mira (sin recibos, auditoría, CBU ni documentos).");
  if (e.catalogo === "EDITAR") ve.push("Catálogo general: lo ve, lo carga y lo mantiene (Convenios, Conceptos, Parámetros legales, Catálogos generales).");
  else if (e.catalogo === "VER") ve.push("Catálogo general: lo ve sin necesidad de tener empresas (no lo modifica).");
  const altas = [e.gestionaEmpresas && "empresas (dentro de sus grupos)", e.gestionaGrupos && "grupos"].filter(Boolean) as string[];
  if (altas.length > 0) ve.push(`Puede crear y editar ${lista(altas)}.`);

  const noVe: string[] = [];
  const faltan = e.catalogoModulos.filter((m) => PANTALLAS_POR_MODULO[m.codigo] && !e.modulos.includes(m.codigo)).map((m) => m.nmmodulo);
  if (faltan.length > 0) noVe.push(`Módulos que no tiene (no ve sus pantallas ni botones): ${lista(faltan)}.`);
  noVe.push("El equipo, la baja de empresas y la activación de módulos: solo el superadmin.");
  return { ve, noVe, avisos };
}

/** Recuadro «Este miembro ve…», en la ficha y mientras se edita. */
export function ResumenAcceso(props: EntradaResumen) {
  const { ve, noVe, avisos } = frasesDeAcceso(props);
  return (
    <Aviso tono="info" titulo="Este miembro ve y puede hacer:">
      <ul className="ml-4 list-disc space-y-0.5">
        {ve.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="mt-1 font-semibold">No ve ni puede:</p>
      <ul className="ml-4 list-disc space-y-0.5">
        {noVe.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {avisos.map((t) => (
        <p key={t} className="mt-1 text-xs">{t}</p>
      ))}
    </Aviso>
  );
}
