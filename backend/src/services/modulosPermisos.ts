// Reglas puras (sin base) que cruzan permisos con módulos y con la modalidad de la empresa.
// Ver docs/modelo-dos-ramas.md §2, §3 y §4.

// Qué módulo(s) habilitan cada familia de permisos. Alcanza con tener AL MENOS UNO de la lista (refleja
// los `requireModulo` / `requireAlgunModulo` de las rutas). Lo que no figura acá no depende de un módulo.
const MODULOS_POR_PREFIJO: Array<[string, string[]]> = [
  ["liquidaciones.", ["LIQUIDACION"]],
  ["recibos.", ["LIQUIDACION"]],
  ["importaciones.", ["IMPORTACION"]],
  ["reportes.", ["REPORTES"]],
  ["novedades.", ["PRESENTISMO", "IMPORTACION"]],
  ["periodos.", ["PRESENTISMO", "IMPORTACION", "LIQUIDACION"]],
  ["portal.", ["PORTAL"]],
];

// Módulos que habilitan el permiso, o null si no depende de ninguno.
export function modulosQueHabilitan(clave: string): string[] | null {
  for (const [prefijo, modulos] of MODULOS_POR_PREFIJO) if (clave.startsWith(prefijo)) return modulos;
  return null;
}

function cubierto(clave: string, modulos: ReadonlySet<string>): boolean {
  const requeridos = modulosQueHabilitan(clave);
  return requeridos === null || requeridos.some((m) => modulos.has(m));
}

// Los permisos de la lista cuyo módulo NO está en `modulos`.
export function permisosSinModulo(claves: Iterable<string>, modulos: ReadonlySet<string>): string[] {
  return [...claves].filter((c) => !cubierto(c, modulos));
}

// Quita los permisos de los módulos que no están en `modulos`.
export function recortarPorModulos(claves: Iterable<string>, modulos: ReadonlySet<string>): Set<string> {
  return new Set([...claves].filter((c) => cubierto(c, modulos)));
}

// Lo que NO ve el equipo de Vetria en una empresa en autogestión aunque sea una consulta: el PDF del
// recibo y la auditoría del cliente.
const NO_EN_SOPORTE = new Set(["recibos.ver", "auditoria.ver"]);

// Modo "soporte" (equipo de Vetria sobre una empresa en AUTOGESTION): solo lectura. Las claves `.ver` y la
// remuneración del legajo (que `liquidaciones.ver` ya muestra); nada de CBU, documentos, recibos, auditoría
// ni exportaciones. El asistente (`asistente.usar`) sí: solo consulta y no modifica nada.
export function recortarParaSoporte(claves: Iterable<string>): Set<string> {
  return new Set([...claves].filter((c) => (c.endsWith(".ver") || c === "legajos.ver_remuneracion" || c === "asistente.usar") && !NO_EN_SOPORTE.has(c)));
}

// Equipo de Vetria: además de lo anterior, los legajos y los catálogos propios de la empresa (`legajos.*`,
// `catalogos.*`) son del módulo LEGAJOS que el superadmin le da al miembro. Un administrador de la empresa no
// pasa por acá (para él los legajos básicos no dependen de un módulo): solo lo que un MIEMBRO puede ver.
const PREFIJOS_DEL_MODULO_LEGAJOS = ["legajos.", "catalogos."];

export function recortarParaMiembroEquipo(claves: Iterable<string>, modulosDelMiembro: ReadonlySet<string>): Set<string> {
  const base = recortarPorModulos(claves, modulosDelMiembro);
  if (modulosDelMiembro.has("LEGAJOS")) return base;
  return new Set([...base].filter((c) => !PREFIJOS_DEL_MODULO_LEGAJOS.some((p) => c.startsWith(p))));
}
