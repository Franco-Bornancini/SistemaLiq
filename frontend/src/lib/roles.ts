// Etiquetas legibles de rol. Los roles del equipo se llaman «Equipo de Vetria» o «Equipo de Vetria (con catálogo)»:
// no se vuelve a anteponer «Equipo de Vetria ·» para no repetirlo.

const PREFIJO_EQUIPO = /^equipo de vetria\s*/i;

/** Nombre de un rol del equipo de Vetria, sin repetir la palabra. «Equipo de Vetria (con catálogo)» → «Equipo de Vetria · con catálogo». */
export function etiquetaRolEquipo(nmrol: string | null | undefined): string {
  const resto = (nmrol ?? "").replace(PREFIJO_EQUIPO, "").replace(/^\((.*)\)$/, "$1").trim();
  return resto ? `Equipo de Vetria · ${resto}` : "Equipo de Vetria";
}

/** Rol a mostrar junto al avatar. `nmrolEmpresa` es el rol de la empresa activa si es miembro de ella. */
export function etiquetaRolUsuario(opciones: { esSuperadmin: boolean; nmrolEquipo?: string | null; nmrolEmpresa?: string | null }): string {
  if (opciones.esSuperadmin) return "Superadmin de Vetria";
  if (opciones.nmrolEquipo) return etiquetaRolEquipo(opciones.nmrolEquipo);
  return opciones.nmrolEmpresa ?? "";
}
