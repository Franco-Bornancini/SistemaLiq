import { prisma } from "./prisma";

// Modelo heredado de FixFlota: permisos del rol ∪ excepciones ALLOW − excepciones
// DENY (DENY siempre gana). Diferencia: se identifican por `permisos.clave`
// ("legajos.ver"), estable, y no por el nombre visible.

// Mapa idempresa -> idrol de todas las empresas a las que un usuario tiene
// acceso: directas (usuario_empresa) ∪ heredadas de sus grupos (usuario_grupo,
// expandidas a las empresas de cada grupo). La directa pisa a la heredada. Un
// superadmin ve todas (idrol 0 es un placeholder: el bypass nunca lo usa).
export async function resolverAccesoEmpresas(
  idusuario: number,
  esSuperadmin: boolean
): Promise<Map<number, number>> {
  if (esSuperadmin) {
    const todas = await prisma.empresa.findMany({ where: { deletedAt: null }, select: { idempresa: true } });
    return new Map(todas.map((e) => [e.idempresa, 0]));
  }

  const [directas, deGrupo] = await Promise.all([
    prisma.usuarioEmpresa.findMany({ where: { idusuario, deletedAt: null } }),
    prisma.usuarioGrupo.findMany({ where: { idusuario, deletedAt: null } }),
  ]);

  const acceso = new Map<number, number>();

  if (deGrupo.length > 0) {
    const empresas = await prisma.empresa.findMany({
      where: { idgrupo: { in: deGrupo.map((m) => m.idgrupo) }, deletedAt: null },
    });
    const rolPorGrupo = new Map(deGrupo.map((m) => [m.idgrupo, m.idrol]));
    for (const e of empresas) acceso.set(e.idempresa, rolPorGrupo.get(e.idgrupo)!);
  }
  for (const m of directas) acceso.set(m.idempresa, m.idrol);

  return acceso;
}

// Todo lo que resolveEmpresaActiva + requirePermiso necesitan para UNA empresa
// en una sola consulta (cada consulta es un viaje al pooler). Devuelve null si
// el usuario no pertenece a la empresa o la empresa está dada de baja.
//
// Reglas (idénticas a las de FixFlota):
// - membresía directa activa gana; si no hay, la del grupo de la empresa;
// - base = permisos del rol, o su snapshot congelado (por grupo o por empresa
//   según de dónde venga la membresía);
// - más excepciones ALLOW, menos DENY.
export async function resolverEmpresaYPermisos(
  idusuario: number,
  idempresa: number,
  db: Pick<typeof prisma, "$queryRaw"> = prisma
): Promise<{ idrol: number; activa: boolean | null; permisos: Set<string> } | null> {
  const filas = await db.$queryRaw<
    { enacceso: boolean | null; idrol: number | null; activa: boolean | null; permisos: string[] }[]
  >`
    WITH
    emp AS (
      SELECT e.activa, e.idgrupo, e.deleted_at FROM empresas e WHERE e.idempresa = ${idempresa}
    ),
    directa AS (
      SELECT ue.idrol, ue.congelado FROM usuario_empresa ue
      WHERE ue.idusuario = ${idusuario} AND ue.idempresa = ${idempresa} AND ue.deleted_at IS NULL
    ),
    membresia AS (
      SELECT d.idrol, d.congelado, NULL::int AS idgrupo, (SELECT deleted_at IS NULL FROM emp) AS enacceso FROM directa d
      UNION ALL
      SELECT ug.idrol, ug.congelado, ug.idgrupo, emp.deleted_at IS NULL
      FROM usuario_grupo ug JOIN emp ON ug.idgrupo = emp.idgrupo
      WHERE ug.idusuario = ${idusuario} AND ug.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM directa)
    ),
    base AS (
      SELECT p.clave FROM membresia m
      JOIN rol_permisos rp ON rp.idrol = m.idrol AND rp.deleted_at IS NULL
      JOIN permisos p ON p.idpermiso = rp.idpermiso AND p.deleted_at IS NULL
      WHERE NOT m.congelado
      UNION
      SELECT p.clave FROM membresia m
      JOIN usuario_permiso_congelado c ON c.idusuario = ${idusuario}
        AND (CASE WHEN m.idgrupo IS NOT NULL THEN c.idgrupo = m.idgrupo ELSE c.idempresa = ${idempresa} END)
      JOIN permisos p ON p.idpermiso = c.idpermiso AND p.deleted_at IS NULL
      WHERE m.congelado
    ),
    excepciones AS (
      SELECT p.clave, o.tipo::text AS tipo FROM usuario_empresa_permisos o
      JOIN permisos p ON p.idpermiso = o.idpermiso
      WHERE o.idusuario = ${idusuario} AND o.idempresa = ${idempresa} AND o.deleted_at IS NULL
    )
    SELECT
      (SELECT enacceso FROM membresia) AS enacceso,
      (SELECT idrol FROM membresia) AS idrol,
      (SELECT activa FROM emp) AS activa,
      ARRAY(
        SELECT clave FROM base
        UNION SELECT clave FROM excepciones WHERE tipo = 'ALLOW'
        EXCEPT SELECT clave FROM excepciones WHERE tipo = 'DENY'
      ) AS permisos
  `;
  const fila = filas[0];
  if (!fila?.enacceso || fila.idrol === null) return null;
  return { idrol: fila.idrol, activa: fila.activa, permisos: new Set(fila.permisos) };
}

// Permisos de un usuario en una empresa dada (para /auth/me y para
// empresasConPermiso). Un superadmin no pasa por acá: bypassea todo el chequeo.
export async function resolvePermisosParaEmpresa(idusuario: number, idempresa: number): Promise<Set<string>> {
  const r = await resolverEmpresaYPermisos(idusuario, idempresa);
  return r?.permisos ?? new Set();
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
  const resultados = await Promise.all(
    [...acceso.keys()].map(async (idempresa) => ((await resolvePermisosParaEmpresa(idusuario, idempresa)).has(clave) ? idempresa : null))
  );
  return resultados.filter((id): id is number => id !== null);
}
