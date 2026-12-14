// Borra TODO lo demo de la base y de Supabase Auth. Por defecto va EN SECO: no borra nada, solo
// cuenta y muestra qué se borraría. Para borrar de verdad hay que pasar --borrar.
//
// Qué es "demo":
//   - todo lo marcado es_demo (grupos, empresas, usuarios, convenios, conceptos, parámetros, bancos, etc.);
//   - todo lo que cuelga de un grupo o empresa demo (legajos, novedades, liquidaciones, recibos, roles clonados...);
//   - los restos de pruebas de punta a punta: "__e2e ...", "@vetria-test.invalid", convenios "E2E...", "e2e.*".
// Qué NO se toca: permisos, roles plantilla, módulos y datos de referencia del seed, ni ningún usuario con
// es_demo = false (en especial el superadmin real), ni su cuenta de Auth.
//
// Triggers de inmutabilidad: las liquidaciones cerradas y las novedades de períodos cerrados se borran
// desactivando sus triggers DENTRO de la misma transacción (si algo falla, vuelve todo atrás y los triggers
// quedan activos); antes de confirmar se comprueba que quedaron activos. registro_actividad NO se toca: su
// trigger deja que las FK pongan en NULL el actor/empresa, así que las filas de auditoría se conservan.
//
// Todo el borrado va en UNA transacción (o se borra todo o nada) y se puede correr de nuevo sin problema.
// Las cuentas de Auth se borran después de confirmar la base.
//
// Uso: npm run demo:limpiar              (en seco)
//      npm run demo:limpiar -- --borrar  (borra)

import "dotenv/config";
import { crearCliente } from "./cliente-prisma";
import { supabaseAdmin } from "../src/services/supabase";

const E2E_MAIL = "%@vetria-test.invalid";

// Conjuntos (subconsultas SQL). Se definen una vez y se reutilizan en el conteo y en el borrado.
const G = `(SELECT idgrupo FROM empresas_grupos WHERE es_demo OR nmgrupo LIKE '\\_\\_e2e %')`;
const E = `(SELECT idempresa FROM empresas WHERE es_demo OR nmempresa LIKE '\\_\\_e2e %' OR idgrupo IN ${G})`;
const U = `(SELECT idusuario FROM usuarios WHERE es_demo OR email LIKE '${E2E_MAIL}')`;
const CV = `(SELECT idconvenio FROM convenios WHERE es_demo OR codigo LIKE 'E2E%')`;
const CO = `(SELECT idconcepto FROM conceptos WHERE es_demo OR idempresa IN ${E} OR idconvenio IN ${CV} OR nmconcepto LIKE '\\_\\_e2e %')`;
const LEG = `(SELECT idlegajo FROM legajos WHERE idempresa IN ${E})`;
const LL = `(SELECT idliquidacionlegajo FROM liquidacion_legajos WHERE idempresa IN ${E})`;
const PER = `(SELECT idperiodo FROM periodos WHERE idempresa IN ${E})`;
const CVER = `(SELECT idconceptoversion FROM concepto_versiones WHERE idconcepto IN ${CO})`;
const CCON = `(SELECT idconvenioconcepto FROM convenio_conceptos WHERE es_demo OR idconvenio IN ${CV} OR idconcepto IN ${CO})`;
const ECON = `(SELECT idempresaconcepto FROM empresa_conceptos WHERE idempresa IN ${E} OR idconcepto IN ${CO})`;
const ROLES = `(SELECT idrol FROM roles WHERE idempresa IN ${E})`;

type Paso = { tabla: string; donde: string };

// En ORDEN de borrado: primero lo que depende, al final lo que es referenciado.
const PLAN: Paso[] = [
  { tabla: "recibos", donde: `idempresa IN ${E}` },
  { tabla: "liquidacion_bases", donde: `idliquidacionlegajo IN ${LL}` },
  { tabla: "liquidacion_items", donde: `idliquidacionlegajo IN ${LL}` },
  { tabla: "liquidacion_legajos", donde: `idempresa IN ${E}` },
  { tabla: "liquidacion_reaperturas", donde: `idliquidacion IN (SELECT idliquidacion FROM liquidaciones WHERE idempresa IN ${E}) OR idusuario IN ${U}` },
  { tabla: "liquidaciones", donde: `idempresa IN ${E}` },
  { tabla: "novedades", donde: `idempresa IN ${E}` },
  { tabla: "importacion_errores", donde: `idimportacion IN (SELECT idimportacion FROM importaciones WHERE idempresa IN ${E} OR idusuario IN ${U})` },
  { tabla: "importaciones", donde: `idempresa IN ${E} OR idusuario IN ${U}` },
  { tabla: "importacion_mapeos", donde: `idempresa IN ${E}` },
  { tabla: "periodo_reaperturas", donde: `idperiodo IN ${PER} OR idusuario IN ${U}` },
  { tabla: "periodos", donde: `idempresa IN ${E}` },
  { tabla: "legajo_condiciones", donde: `idempresa IN ${E}` },
  { tabla: "legajo_familiares", donde: `idlegajo IN ${LEG}` },
  { tabla: "legajo_cuentas_bancarias", donde: `idlegajo IN ${LEG}` },
  { tabla: "legajo_documentos", donde: `idlegajo IN ${LEG}` },
  { tabla: "legajos", donde: `idempresa IN ${E}` },
  { tabla: "personas", donde: `idempresa IN ${E}` },
  { tabla: "puestos", donde: `idempresa IN ${E}` },
  { tabla: "centros_costo", donde: `idempresa IN ${E}` },
  { tabla: "establecimientos", donde: `idempresa IN ${E}` },
  { tabla: "tipos_novedad", donde: `idempresa IN ${E}` },
  { tabla: "empresa_concepto_parametros", donde: `idempresaconcepto IN ${ECON}` },
  { tabla: "empresa_conceptos", donde: `idempresaconcepto IN ${ECON}` },
  { tabla: "convenio_concepto_parametros", donde: `idconvenioconcepto IN ${CCON}` },
  { tabla: "convenio_conceptos", donde: `idconvenioconcepto IN ${CCON}` },
  { tabla: "concepto_version_bases", donde: `idconceptoversion IN ${CVER}` },
  { tabla: "concepto_version_dependencias", donde: `idconceptoversion IN ${CVER} OR idconceptodepende IN ${CO}` },
  { tabla: "concepto_versiones", donde: `idconcepto IN ${CO}` },
  { tabla: "conceptos", donde: `idconcepto IN ${CO}` },
  { tabla: "convenio_escala_valores", donde: `idescala IN (SELECT idescala FROM convenio_escalas WHERE es_demo OR idcategoria IN (SELECT idcategoria FROM convenio_categorias WHERE idconvenio IN ${CV}))` },
  { tabla: "convenio_escalas", donde: `es_demo OR idcategoria IN (SELECT idcategoria FROM convenio_categorias WHERE idconvenio IN ${CV})` },
  { tabla: "convenio_categorias", donde: `idconvenio IN ${CV}` },
  { tabla: "casos_referencia", donde: `es_demo OR idempresa IN ${E} OR idconvenio IN ${CV}` },
  { tabla: "convenios", donde: `idconvenio IN ${CV}` },
  { tabla: "parametros_legales", donde: `es_demo OR clave LIKE 'e2e.%'` },
  { tabla: "usuario_empresa_permisos", donde: `idempresa IN ${E} OR idusuario IN ${U}` },
  { tabla: "usuario_permiso_congelado", donde: `idempresa IN ${E} OR idgrupo IN ${G} OR idusuario IN ${U}` },
  { tabla: "usuario_empresa", donde: `idempresa IN ${E} OR idusuario IN ${U} OR idrol IN ${ROLES}` },
  { tabla: "usuario_grupo", donde: `idgrupo IN ${G} OR idusuario IN ${U}` },
  { tabla: "modulos_activos", donde: `idempresa IN ${E} OR idgrupo IN ${G}` },
  { tabla: "equipo_cartera", donde: `idempresa IN ${E} OR idgrupo IN ${G} OR idusuario IN ${U}` },
  { tabla: "equipo_modulos", donde: `idusuario IN ${U}` },
  { tabla: "equipo_miembros", donde: `idusuario IN ${U}` },
  { tabla: "rol_permisos", donde: `idrol IN ${ROLES}` },
  { tabla: "roles", donde: `idrol IN ${ROLES}` },
  { tabla: "empresas", donde: `idempresa IN ${E}` },
  { tabla: "empresas_grupos", donde: `idgrupo IN ${G}` },
  { tabla: "usuarios", donde: `idusuario IN ${U}` },
  { tabla: "bancos", donde: `es_demo` },
  { tabla: "obras_sociales", donde: `es_demo` },
  { tabla: "sindicatos", donde: `es_demo` },
];

// Triggers de inmutabilidad que se desactivan SOLO dentro de la transacción de borrado.
const TRIGGERS: Array<{ tabla: string; trigger: string }> = [
  { tabla: "liquidaciones", trigger: "liquidaciones_inmutable_trg" },
  { tabla: "liquidacion_legajos", trigger: "liquidacion_legajos_inmutable_trg" },
  { tabla: "liquidacion_items", trigger: "liquidacion_items_inmutable_trg" },
  { tabla: "liquidacion_bases", trigger: "liquidacion_bases_inmutable_trg" },
  { tabla: "novedades", trigger: "novedades_periodo_abierto_trg" },
];

const prisma = crearCliente();
type Db = Pick<typeof prisma, "$queryRawUnsafe" | "$executeRawUnsafe">;

async function contar(db: Db, tabla: string, donde: string): Promise<number> {
  const r = await db.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM ${tabla} WHERE ${donde}`);
  return r[0].n;
}

type Usuario = { idusuario: bigint; email: string; es_demo: boolean; es_superadmin: boolean; auth_id: string | null };

async function usuariosAfectados(db: Db): Promise<Usuario[]> {
  return db.$queryRawUnsafe<Usuario[]>(`SELECT idusuario, email, es_demo, es_superadmin, auth_id::text AS auth_id FROM usuarios WHERE idusuario IN ${U} ORDER BY idusuario`);
}

async function cuentasAuth(): Promise<Array<{ id: string; email: string }>> {
  const todas: Array<{ id: string; email: string }> = [];
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await supabaseAdmin().auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudieron listar las cuentas de Auth: ${error.message}`);
    todas.push(...data.users.map((u) => ({ id: u.id, email: (u.email ?? "").toLowerCase() })));
    if (data.users.length < 200) break;
  }
  return todas;
}

// Cuentas de Auth a borrar: las de los usuarios demo/e2e de la base + las de dominio de pruebas que quedaron
// sueltas. NUNCA una cuenta que pertenezca a un usuario no demo (el superadmin real, por ejemplo).
async function cuentasABorrar(db: Db, usuarios: Usuario[]): Promise<{ borrar: Array<{ id: string; email: string }>; protegidas: string[] }> {
  const protegidos = await db.$queryRawUnsafe<Array<{ email: string; auth_id: string | null }>>(
    `SELECT email, auth_id::text AS auth_id FROM usuarios WHERE NOT (idusuario IN ${U})`
  );
  const idsProtegidos = new Set(protegidos.map((p) => p.auth_id).filter((x): x is string => !!x));
  const emailsProtegidos = new Set(protegidos.map((p) => p.email.toLowerCase()));
  const idsDemo = new Set(usuarios.map((u) => u.auth_id).filter((x): x is string => !!x));
  const emailsDemo = new Set(usuarios.map((u) => u.email.toLowerCase()));
  const borrar = (await cuentasAuth()).filter(
    (c) => !idsProtegidos.has(c.id) && !emailsProtegidos.has(c.email) && (idsDemo.has(c.id) || emailsDemo.has(c.email) || c.email.endsWith("@vetria-test.invalid"))
  );
  return { borrar, protegidas: [...emailsProtegidos].sort() };
}

// Referencias que, por la regla de la FK, cambian o frenan el borrado y no están cubiertas por el plan:
// filas que apuntan a algo que se va y que el plan no borra (se pondrían en NULL, o frenarían con error).
async function referenciasFueraDelPlan(db: Db): Promise<Array<{ hijo: string; padre: string; regla: string; n: number }>> {
  const fks = await db.$queryRawUnsafe<Array<{ hijo: string; padre: string; hcols: string[]; pcols: string[]; regla: string }>>(`
    SELECT c.conrelid::regclass::text AS hijo, c.confrelid::regclass::text AS padre,
      ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.o) AS hcols,
      ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.o) AS pcols,
      CASE c.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END AS regla
    FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`);
  const porTabla = new Map(PLAN.map((p) => [p.tabla, p.donde]));
  const salida: Array<{ hijo: string; padre: string; regla: string; n: number }> = [];
  for (const fk of fks) {
    const dondePadre = porTabla.get(fk.padre);
    if (!dondePadre) continue;
    const dondeHijo = porTabla.get(fk.hijo);
    const hcols = fk.hcols.join(", ");
    const sinNulos = fk.hcols.map((c) => `${c} IS NOT NULL`).join(" AND ");
    // Si el hijo está en el plan, solo cuentan las filas que el plan NO borra (las otras caen bien).
    const noCubierta = dondeHijo ? ` AND NOT (${dondeHijo})` : "";
    const sql = `SELECT count(*)::int AS n FROM ${fk.hijo} WHERE ${sinNulos} AND (${hcols}) IN (SELECT ${fk.pcols.join(", ")} FROM ${fk.padre} WHERE ${dondePadre})${noCubierta}`;
    let n: number;
    try {
      n = (await db.$queryRawUnsafe<Array<{ n: number }>>(sql))[0].n;
    } catch (e) {
      console.log(`  (no se pudo evaluar ${fk.hijo} -> ${fk.padre}: ${e instanceof Error ? e.message.split("\n").pop() : e})`);
      n = -1;
    }
    if (n !== 0) salida.push({ hijo: fk.hijo, padre: fk.padre, regla: fk.regla, n });
  }
  return salida;
}

async function main() {
  const borrar = process.argv.includes("--borrar");
  console.log(borrar ? "MODO BORRAR (--borrar)\n" : "MODO EN SECO: no se borra nada. Para borrar: npm run demo:limpiar -- --borrar\n");

  const usuarios = await usuariosAfectados(prisma);
  const realesEnLista = usuarios.filter((u) => !u.es_demo && !u.email.endsWith("@vetria-test.invalid"));
  if (realesEnLista.length > 0) throw new Error(`Se aborta: la selección incluye usuarios reales (${realesEnLista.map((u) => u.email).join(", ")})`);

  const reales = await prisma.$queryRawUnsafe<Array<{ email: string; es_superadmin: boolean }>>(`SELECT email, es_superadmin FROM usuarios WHERE NOT (idusuario IN ${U}) ORDER BY idusuario`);
  const antesNoDemo = reales.length;

  console.log("== Registros por tabla que se borrarían ==");
  const conteos: Array<{ tabla: string; n: number }> = [];
  for (const p of PLAN) conteos.push({ tabla: p.tabla, n: await contar(prisma, p.tabla, p.donde) });
  for (const c of conteos.filter((x) => x.n > 0)) console.log(`  ${c.tabla.padEnd(32)} ${String(c.n).padStart(6)}`);
  console.log(`  (tablas del plan sin filas demo: ${conteos.filter((x) => x.n === 0).map((x) => x.tabla).join(", ") || "ninguna"})`);
  console.log(`  TOTAL: ${conteos.reduce((s, c) => s + c.n, 0)} filas`);

  console.log("\n== Usuarios que se borrarían ==");
  for (const u of usuarios) console.log(`  ${u.email}  (es_demo=${u.es_demo}, superadmin=${u.es_superadmin}, auth=${u.auth_id ? "sí" : "no"})`);
  if (usuarios.length === 0) console.log("  ninguno");

  const { borrar: cuentas, protegidas } = await cuentasABorrar(prisma, usuarios);
  console.log("\n== Cuentas de Supabase Auth que se borrarían ==");
  for (const c of cuentas) console.log(`  ${c.email}`);
  if (cuentas.length === 0) console.log("  ninguna");

  console.log("\n== Usuarios que QUEDAN (no demo, intocables) ==");
  for (const r of reales) console.log(`  ${r.email}  (superadmin=${r.es_superadmin})`);
  console.log(`  cuentas de Auth protegidas por pertenecer a esos usuarios: ${protegidas.length}`);

  const audit = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM registro_actividad WHERE idempresa IN ${E} OR idusuario_actor IN ${U}`);
  const auditTotal = await contar(prisma, "registro_actividad", "true");
  console.log(`\n== Auditoría (registro_actividad) ==\n  ${auditTotal} filas en total; NO se borra ninguna. ${audit[0].n} apuntan a empresas/usuarios demo: se les pone NULL en actor/empresa (la FK lo hace y el trigger lo permite; quedan los textos actor_email/actor_nombre).`);

  const fuera = await referenciasFueraDelPlan(prisma);
  console.log("\n== Referencias a lo que se va, desde filas que el plan NO borra ==");
  if (fuera.length === 0) console.log("  ninguna");
  for (const f of fuera) {
    console.log(`  ${f.hijo} -> ${f.padre} (${f.regla}): ${f.n < 0 ? "no se pudo evaluar" : f.n + " filas"}${f.regla === "SET NULL" ? " (se les pone NULL)" : f.regla === "CASCADE" ? " (se borrarían en cascada)" : " (FRENARÍA el borrado)"}`);
  }

  if (!borrar) {
    console.log("\nNo se borró nada (en seco).");
    return;
  }

  // ---- Borrado real: una sola transacción ----
  const t0 = Date.now();
  await prisma.$transaction(
    async (tx) => {
      for (const t of TRIGGERS) await tx.$executeRawUnsafe(`ALTER TABLE ${t.tabla} DISABLE TRIGGER ${t.trigger}`);
      for (const p of PLAN) {
        const n = await tx.$executeRawUnsafe(`DELETE FROM ${p.tabla} WHERE ${p.donde}`);
        if (n > 0) console.log(`  borradas ${n} de ${p.tabla}`);
      }
      for (const t of TRIGGERS) await tx.$executeRawUnsafe(`ALTER TABLE ${t.tabla} ENABLE TRIGGER ${t.trigger}`);
      // Controles antes de confirmar: los triggers quedaron activos y los usuarios no demo siguen todos.
      const estado = await tx.$queryRawUnsafe<Array<{ tgname: string; tgenabled: string }>>(
        `SELECT tgname::text, tgenabled::text FROM pg_trigger WHERE tgname IN (${TRIGGERS.map((t) => `'${t.trigger}'`).join(", ")}) AND NOT tgisinternal`
      );
      if (estado.length !== TRIGGERS.length || estado.some((e) => e.tgenabled !== "O")) throw new Error("Algún trigger de inmutabilidad no quedó activo: se deshace todo");
      const despues = await tx.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM usuarios WHERE NOT es_demo`);
      if (despues[0].n < antesNoDemo) throw new Error("Se perdieron usuarios no demo: se deshace todo");
    },
    { timeout: 600_000, maxWait: 60_000 }
  );
  console.log(`\nBase limpia (${Math.round((Date.now() - t0) / 1000)} s). Triggers de inmutabilidad activos.`);

  // Cuentas de Auth, ya con la base confirmada. Una que ya no existe no es error.
  let borradas = 0;
  for (const c of cuentas) {
    const { error } = await supabaseAdmin().auth.admin.deleteUser(c.id);
    if (error && !/not found/i.test(error.message)) console.log(`  ! No se pudo borrar la cuenta de Auth ${c.email}: ${error.message}`);
    else borradas++;
  }
  console.log(`Cuentas de Auth borradas: ${borradas} de ${cuentas.length}.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
