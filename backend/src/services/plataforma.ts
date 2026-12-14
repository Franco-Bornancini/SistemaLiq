// VETRIA es la PLATAFORMA (el sistema), no una empresa cliente. Las empresas cliente son las que contratan.
// Si en la base quedó cargada una empresa «de la casa» (p. ej. una empresa llamada «Vetria» creada para probar),
// es una EMPRESA INTERNA: no cuenta como cliente en la cartera, el tablero ni las métricas del equipo.
//
// Cómo se reconoce (sin tocar el esquema de la base):
//  - por nombre: el nombre de fantasía o la razón social es «Vetria» (sin tildes ni mayúsculas);
//  - o por id, con la variable de entorno EMPRESAS_INTERNAS_IDS="3,8" (para marcar otras de prueba).
// Más adelante conviene una columna `empresas.es_interna` (ver docs/plataforma-vs-clientes.md, §Migración
// preparada): el resto del código ya pregunta SOLO a esta función, así que el cambio queda en un lugar.

export const NOMBRE_PLATAFORMA = "Plataforma Vetria";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

function idsInternosDeEntorno(): Set<number> {
  return new Set(
    (process.env.EMPRESAS_INTERNAS_IDS ?? "")
      .split(",")
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0)
  );
}

export function esEmpresaInterna(e: { idempresa?: number; nmempresa?: string | null }): boolean {
  if (e.idempresa !== undefined && idsInternosDeEntorno().has(e.idempresa)) return true;
  return !!e.nmempresa && sinTildes(e.nmempresa) === "vetria";
}
