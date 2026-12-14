import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { resolverAccesoEquipo, type AccesoEquipo } from "./equipo.service";

// Modelo heredado de FixFlota: permisos del rol ∪ excepciones ALLOW − excepciones
// DENY (DENY siempre gana). Diferencia: se identifican por `permisos.clave`
// ("legajos.ver"), estable, y no por el nombre visible.

// Mapa idempresa -> idrol de todas las empresas a las que un usuario tiene
// acceso: directas (usuario_empresa) ∪ heredadas de sus grupos (usuario_grupo,
// expandidas a las empresas de cada grupo) ∪ la cartera del equipo de Vetria. La directa pisa a la
// heredada y esa a la cartera. Un superadmin ve todas (idrol 0 es un placeholder: el bypass nunca
// lo usa). `soloMembresia` deja afuera la cartera: sirve para saber si alguien es miembro REAL.
export async function resolverAccesoEmpresas(
  idusuario: number,
  esSuperadmin: boolean,
  opciones: { soloMembresia?: boolean; soloCartera?: boolean } = {}
): Promise<Map<number, number>> {
  if (esSuperadmin) {
    const todas = await prisma.empresa.findMany({ where: { deletedAt: null }, select: { idempresa: true } });
    return new Map(todas.map((e) => [e.idempresa, 0]));
  }

  // Con alcance "todas en solo lectura" el miembro ve todas las empresas; para ESCRIBIR se pide `soloCartera`.
  const alcanceTodas = opciones.soloCartera ? Prisma.sql`FALSE` : Prisma.sql`em.alcance_empresas = 'TODAS_LECTURA'`;
  const cartera = opciones.soloMembresia
    ? Prisma.empty
    : Prisma.sql`
      UNION ALL
      SELECT e.idempresa, em.idrol, -1 FROM equipo_miembros em
      JOIN roles r ON r.idrol = em.idrol AND r.deleted_at IS NULL
      JOIN empresas e ON e.deleted_at IS NULL AND (
        ${alcanceTodas} OR EXISTS (
          SELECT 1 FROM equipo_cartera c
          WHERE c.idusuario = em.idusuario AND c.deleted_at IS NULL AND (c.idempresa = e.idempresa OR c.idgrupo = e.idgrupo)
        )
      )
      WHERE em.idusuario = ${idusuario} AND em.deleted_at IS NULL`;

  // Una sola consulta; las directas vienen al final y pisan a las heredadas.
  const filas = await prisma.$queryRaw<{ idempresa: number; idrol: number }[]>`
    SELECT idempresa, idrol FROM (
      SELECT e.idempresa, ug.idrol, 0 AS directa FROM usuario_grupo ug
      JOIN empresas e ON e.idgrupo = ug.idgrupo AND e.deleted_at IS NULL
      WHERE ug.idusuario = ${idusuario} AND ug.deleted_at IS NULL
      UNION ALL
      SELECT ue.idempresa, ue.idrol, 1 FROM usuario_empresa ue
      WHERE ue.idusuario = ${idusuario} AND ue.deleted_at IS NULL
      ${cartera}
    ) t ORDER BY directa
  `;
  return new Map(filas.map((f) => [f.idempresa, f.idrol]));
}

export interface AccesoResuelto {
  idrol: number;
  activa: boolean | null;
  permisos: Set<string>;
  // Presente cuando el acceso viene de la CARTERA del equipo de Vetria (no es membresía de la empresa).
  equipo?: Pick<AccesoEquipo, "modalidad" | "modulosPermitidos" | "soloLectura" | "fueraDeCartera">;
}

// Membresía, rol, estado y permisos de un usuario en VARIAS empresas con una sola
// consulta (cada consulta es un viaje al pooler). Es el único lugar donde se
// calculan: lo usan el middleware que autoriza y /auth/me. Una empresa a la que el
// usuario no pertenece, o dada de baja, no aparece en el resultado.
//
// Reglas (idénticas a las de FixFlota):
// - membresía directa activa gana; si no hay, la del grupo de la empresa;
// - base = permisos del rol, o su snapshot congelado (por grupo o por empresa
//   según de dónde venga la membresía);
// - más excepciones ALLOW, menos DENY.
export async function resolverPermisosDeEmpresas(
  idusuario: number,
  idempresas: number[],
  db: Pick<typeof prisma, "$queryRaw"> = prisma
): Promise<Map<number, AccesoResuelto>> {
  if (idempresas.length === 0) return new Map();
  const filas = await db.$queryRaw<{ idempresa: number; idrol: number; activa: boolean | null; permisos: string[] }[]>`
    WITH
    emp AS (
      SELECT e.idempresa, e.activa, e.idgrupo FROM empresas e
      WHERE e.idempresa = ANY(${idempresas}::bigint[]) AND e.deleted_at IS NULL
    ),
    directa AS (
      SELECT ue.idempresa, ue.idrol, ue.congelado FROM usuario_empresa ue
      JOIN emp ON emp.idempresa = ue.idempresa
      WHERE ue.idusuario = ${idusuario} AND ue.deleted_at IS NULL
    ),
    membresia AS (
      SELECT d.idempresa, d.idrol, d.congelado, NULL::int AS idgrupo FROM directa d
      UNION ALL
      SELECT emp.idempresa, ug.idrol, ug.congelado, ug.idgrupo
      FROM usuario_grupo ug JOIN emp ON ug.idgrupo = emp.idgrupo
      WHERE ug.idusuario = ${idusuario} AND ug.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM directa d WHERE d.idempresa = emp.idempresa)
    ),
    base AS (
      SELECT m.idempresa, p.clave FROM membresia m
      JOIN rol_permisos rp ON rp.idrol = m.idrol AND rp.deleted_at IS NULL
      JOIN permisos p ON p.idpermiso = rp.idpermiso AND p.deleted_at IS NULL
      WHERE NOT m.congelado
      UNION
      SELECT m.idempresa, p.clave FROM membresia m
      JOIN usuario_permiso_congelado c ON c.idusuario = ${idusuario}
        AND (CASE WHEN m.idgrupo IS NOT NULL THEN c.idgrupo = m.idgrupo ELSE c.idempresa = m.idempresa END)
      JOIN permisos p ON p.idpermiso = c.idpermiso AND p.deleted_at IS NULL
      WHERE m.congelado
    ),
    excepciones AS (
      SELECT o.idempresa, p.clave, o.tipo::text AS tipo FROM usuario_empresa_permisos o
      JOIN emp ON emp.idempresa = o.idempresa
      JOIN permisos p ON p.idpermiso = o.idpermiso
      WHERE o.idusuario = ${idusuario} AND o.deleted_at IS NULL
    )
    SELECT m.idempresa, m.idrol, emp.activa,
      ARRAY(
        SELECT b.clave FROM base b WHERE b.idempresa = m.idempresa
        UNION SELECT x.clave FROM excepciones x WHERE x.idempresa = m.idempresa AND x.tipo = 'ALLOW'
        EXCEPT SELECT x.clave FROM excepciones x WHERE x.idempresa = m.idempresa AND x.tipo = 'DENY'
      ) AS permisos
    FROM membresia m JOIN emp ON emp.idempresa = m.idempresa
  `;
  const resueltos = new Map<number, AccesoResuelto>(filas.map((f) => [f.idempresa, { idrol: f.idrol, activa: f.activa, permisos: new Set(f.permisos) }]));

  // Lo que no es membresía puede ser cartera del equipo de Vetria (una consulta; un usuario común no devuelve nada).
  const faltan = idempresas.filter((id) => !resueltos.has(id));
  if (faltan.length > 0) {
    for (const [idempresa, a] of await resolverAccesoEquipo(idusuario, faltan, db)) {
      resueltos.set(idempresa, {
        idrol: a.idrol,
        activa: a.activa,
        permisos: a.permisos,
        equipo: { modalidad: a.modalidad, modulosPermitidos: a.modulosPermitidos, soloLectura: a.soloLectura, fueraDeCartera: a.fueraDeCartera },
      });
    }
  }
  return resueltos;
}

// Lo que resolveEmpresaActiva + requirePermiso necesitan para UNA empresa. Devuelve
// null si el usuario no pertenece a la empresa o la empresa está dada de baja.
export async function resolverEmpresaYPermisos(
  idusuario: number,
  idempresa: number,
  db: Pick<typeof prisma, "$queryRaw"> = prisma
): Promise<AccesoResuelto | null> {
  return (await resolverPermisosDeEmpresas(idusuario, [idempresa], db)).get(idempresa) ?? null;
}

// Empresas donde un usuario tiene un permiso puntual: todas si es superadmin, o
// las que se lo resuelvan (directo o heredado de grupo) si no.
export async function empresasConPermiso(
  idusuario: number,
  esSuperadmin: boolean,
  clave: string
): Promise<number[]> {
  const acceso = await resolverAccesoEmpresas(idusuario, esSuperadmin);
  if (esSuperadmin) return [...acceso.keys()];
  const resueltos = await resolverPermisosDeEmpresas(idusuario, [...acceso.keys()]);
  return [...acceso.keys()].filter((id) => resueltos.get(id)?.permisos.has(clave));
}

// Permisos que un usuario tiene como MIEMBRO DEL GRUPO (usuario_grupo), por grupo.
// Es lo que gobierna lo que se hace sobre la cuenta y no dentro de una empresa:
// dar de alta o editar empresas (`empresas.crear` / `empresas.editar`). El rol de
// usuario_grupo apunta a una plantilla; si el usuario quedó congelado se usa su
// snapshot (usuario_permiso_congelado por grupo). No hay excepciones ALLOW/DENY por
// grupo. Un superadmin no pasa por acá: bypassea.
export async function resolverPermisosDeGrupos(idusuario: number): Promise<Map<number, Set<string>>> {
  const filas = await prisma.$queryRaw<{ idgrupo: number; permisos: string[] }[]>`
    SELECT ug.idgrupo,
      ARRAY(
        SELECT p.clave FROM rol_permisos rp
          JOIN permisos p ON p.idpermiso = rp.idpermiso AND p.deleted_at IS NULL
          WHERE rp.idrol = ug.idrol AND rp.deleted_at IS NULL AND NOT ug.congelado
        UNION
        SELECT p.clave FROM usuario_permiso_congelado c
          JOIN permisos p ON p.idpermiso = c.idpermiso AND p.deleted_at IS NULL
          WHERE c.idusuario = ug.idusuario AND c.idgrupo = ug.idgrupo AND ug.congelado
      ) AS permisos
    FROM usuario_grupo ug
    JOIN empresas_grupos g ON g.idgrupo = ug.idgrupo AND g.deleted_at IS NULL
    WHERE ug.idusuario = ${idusuario} AND ug.deleted_at IS NULL
  `;
  return new Map(filas.map((f) => [f.idgrupo, new Set(f.permisos)]));
}
