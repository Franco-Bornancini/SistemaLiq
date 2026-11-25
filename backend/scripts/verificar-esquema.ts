// Verificación del esquema contra la base REAL (la de DATABASE_URL).
//
// Todo lo que inserta corre dentro de UNA transacción que al final se revierte
// (no deja datos). Los casos que deben fallar se aíslan con SAVEPOINT.
// Además consulta el catálogo de Postgres (RLS, privilegios, tipos) y, si hay
// SUPABASE_URL + SUPABASE_ANON_KEY, prueba la API REST pública.
//
// Uso: npm run db:verificar   (sale con código 1 si alguna verificación falla)

import "dotenv/config";
import { Prisma } from "@prisma/client";
import { crearCliente } from "./cliente-prisma";

const prisma = crearCliente();
type Tx = Prisma.TransactionClient;

const resultados: Array<{ ok: boolean; nombre: string; detalle?: string }> = [];
const ok = (nombre: string, detalle?: string) => resultados.push({ ok: true, nombre, detalle });
const mal = (nombre: string, detalle?: string) => resultados.push({ ok: false, nombre, detalle });
const check = (cond: boolean, nombre: string, detalle?: string) => (cond ? ok(nombre, detalle) : mal(nombre, detalle));

class Revertir extends Error {}

function codigoPg(e: unknown): string | undefined {
  const anyE = e as { meta?: { code?: string }; message?: string };
  if (anyE?.meta?.code) return anyE.meta.code;
  const m = /Code: `?([0-9A-Z]{5})`?/.exec(anyE?.message ?? "");
  return m?.[1];
}

let sp = 0;
async function debeFallar(tx: Tx, nombre: string, sql: string, codigos: string[]) {
  const nombreSp = `sp_${++sp}`;
  await tx.$executeRawUnsafe(`SAVEPOINT ${nombreSp}`);
  try {
    await tx.$executeRawUnsafe(sql);
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${nombreSp}`);
    mal(nombre, "la sentencia NO falló");
  } catch (e) {
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${nombreSp}`);
    const codigo = codigoPg(e);
    check(!!codigo && codigos.includes(codigo), nombre, `rechazado con ${codigo ?? "?"}`);
  }
}

async function debeFuncionar(tx: Tx, nombre: string, sql: string) {
  const nombreSp = `sp_${++sp}`;
  await tx.$executeRawUnsafe(`SAVEPOINT ${nombreSp}`);
  try {
    await tx.$executeRawUnsafe(sql);
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${nombreSp}`);
    ok(nombre);
  } catch (e) {
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${nombreSp}`);
    mal(nombre, `falló con ${codigoPg(e) ?? (e as Error).message}`);
  }
}

const D = (s: string) => new Date(`${s}T00:00:00Z`);

// ---------------------------------------------------------------------------
// A. Catálogo: RLS, privilegios y tipos
// ---------------------------------------------------------------------------
async function verificarCatalogo() {
  const sinRls = await prisma.$queryRaw<Array<{ tabla: string }>>`
    SELECT c.relname AS tabla FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity ORDER BY 1`;
  const total = await prisma.$queryRaw<Array<{ n: bigint }>>`
    SELECT count(*)::bigint AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`;
  check(sinRls.length === 0, "RLS activado en todas las tablas de public", sinRls.length ? `sin RLS: ${sinRls.map((t) => t.tabla).join(", ")}` : `${total[0].n} tablas`);

  const politicas = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM pg_policies WHERE schemaname = 'public'`;
  check(politicas[0].n === 0n, "Sin políticas RLS permisivas en public", `${politicas[0].n} políticas`);

  const roles = await prisma.$queryRaw<Array<{ rolname: string }>>`SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`;
  if (roles.length === 0) {
    ok("Privilegios de anon/authenticated", "roles inexistentes (no es Supabase): no aplica");
  } else {
    const conPriv = await prisma.$queryRaw<Array<{ tabla: string; rol: string }>>`
      SELECT c.relname AS tabla, r.rolname AS rol
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      CROSS JOIN pg_roles r
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND r.rolname IN ('anon', 'authenticated')
        AND has_table_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE')`;
    check(conPriv.length === 0, "anon/authenticated sin privilegios sobre tablas de public", conPriv.length ? conPriv.slice(0, 5).map((x) => `${x.rol}:${x.tabla}`).join(", ") : undefined);
  }

  const floats = await prisma.$queryRaw<Array<{ tabla: string; columna: string }>>`
    SELECT table_name AS tabla, column_name AS columna FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type IN ('real', 'double precision')`;
  check(floats.length === 0, "Ninguna columna float/double en public", floats.map((f) => `${f.tabla}.${f.columna}`).join(", ") || undefined);

  const dinero = await prisma.$queryRaw<Array<{ tabla: string; columna: string; tipo: string }>>`
    SELECT table_name AS tabla, column_name AS columna, data_type AS tipo FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (column_name IN ('importe', 'neto', 'basico', 'remuneracion', 'valor', 'valor_numerico', 'cantidad', 'base', 'porcentaje', 'valor_unitario', 'tolerancia', 'neto_esperado', 'horas_semanales')
           OR column_name LIKE 'total\\_%' OR column_name LIKE 'importe\\_%')
      AND data_type <> 'numeric'
      AND table_name <> 'importacion_errores'`; // su "valor" es el texto crudo de la celda
  check(dinero.length === 0, "Columnas de dinero/cantidades son numeric", dinero.map((f) => `${f.tabla}.${f.columna}:${f.tipo}`).join(", ") || undefined);

  const excludes = await prisma.$queryRaw<Array<{ n: bigint }>>`
    SELECT count(*)::bigint AS n FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public' AND c.contype = 'x'`;
  check(excludes[0].n >= 7n, "Restricciones EXCLUDE de vigencia presentes", `${excludes[0].n} restricciones`);
}

// ---------------------------------------------------------------------------
// B. API REST pública de Supabase
// ---------------------------------------------------------------------------
async function verificarApiRest() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    ok("API REST pública", "sin SUPABASE_URL/SUPABASE_ANON_KEY: no se probó");
    return;
  }
  for (const tabla of ["empresas", "legajos", "legajo_cuentas_bancarias", "liquidacion_items", "registro_actividad"]) {
    const r = await fetch(`${url}/rest/v1/${tabla}?select=*&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const cuerpo = await r.text();
    let filas = -1;
    try {
      const j = JSON.parse(cuerpo);
      if (Array.isArray(j)) filas = j.length;
    } catch {
      /* no es JSON */
    }
    // Bien: error de permisos (401/403/404) o, en el peor caso, un array vacío.
    const bloqueado = r.status >= 400 || filas === 0;
    check(bloqueado, `API REST no expone ${tabla}`, `HTTP ${r.status}${filas >= 0 ? `, ${filas} filas` : ""}`);
  }
}

// ---------------------------------------------------------------------------
// C. Restricciones de datos (dentro de una transacción que se revierte)
// ---------------------------------------------------------------------------
async function verificarDatos(tx: Tx) {
  // --- Datos base de prueba ---
  const g = await tx.empresaGrupo.create({ data: { nmgrupo: "__verif grupo", esDemo: true } });
  const g2 = await tx.empresaGrupo.create({ data: { nmgrupo: "__verif grupo 2", esDemo: true } });
  const eA = await tx.empresa.create({ data: { idgrupo: g.idgrupo, nmempresa: "__verif A", razonSocial: "__verif A", cuit: "30999999991", esDemo: true } });
  const eB = await tx.empresa.create({ data: { idgrupo: g2.idgrupo, nmempresa: "__verif B", razonSocial: "__verif B", cuit: "30999999992", esDemo: true } });
  const pA = await tx.persona.create({ data: { idempresa: eA.idempresa, apellido: "Verif", nombre: "A", nroDocumento: "1", cuil: "20999999991" } });
  const pB = await tx.persona.create({ data: { idempresa: eB.idempresa, apellido: "Verif", nombre: "B", nroDocumento: "2", cuil: "20999999992" } });

  // 1. Número de legajo: se repite entre empresas, no dentro de una.
  const lA = await tx.legajo.create({ data: { idempresa: eA.idempresa, idpersona: pA.idpersona, nrolegajo: 1, fechaIngreso: D("2020-01-01") } });
  const lB = await tx.legajo.create({ data: { idempresa: eB.idempresa, idpersona: pB.idpersona, nrolegajo: 1, fechaIngreso: D("2020-01-01") } });
  ok("Legajo nº 1 en dos empresas distintas", `ids ${lA.idlegajo} y ${lB.idlegajo}`);
  await debeFallar(tx, "Legajo nº 1 repetido en la misma empresa",
    `INSERT INTO legajos (idempresa, idpersona, nrolegajo, fecha_ingreso, updated_at) VALUES (${eA.idempresa}, ${pA.idpersona}, 1, '2021-01-01', now())`, ["23505"]);
  await debeFallar(tx, "Legajo con persona de otra empresa (FK compuesta)",
    `INSERT INTO legajos (idempresa, idpersona, nrolegajo, fecha_ingreso, updated_at) VALUES (${eA.idempresa}, ${pB.idpersona}, 2, '2021-01-01', now())`, ["23503"]);
  await debeFallar(tx, "CUIT de empresa con formato inválido",
    `INSERT INTO empresas (idgrupo, nmempresa, razon_social, cuit, updated_at) VALUES (${g.idgrupo}, 'x', 'x', '30-1', now())`, ["23514"]);

  // 2. Vigencias sin superposición.
  await tx.parametroLegal.create({ data: { clave: "__verif.param", tipoValor: "PORCENTAJE", valorNumerico: "0.1", vigenteDesde: D("2026-01-01"), vigenteHasta: D("2026-05-31") } });
  await debeFuncionar(tx, "Parámetro legal: tramo contiguo sin superposición",
    `INSERT INTO parametros_legales (clave, tipo_valor, valor_numerico, vigente_desde, updated_at) VALUES ('__verif.param', 'PORCENTAJE', 0.2, '2026-06-01', now())`);
  await debeFallar(tx, "Parámetro legal: tramo superpuesto (mismo día de borde)",
    `INSERT INTO parametros_legales (clave, tipo_valor, valor_numerico, vigente_desde, vigente_hasta, updated_at) VALUES ('__verif.param', 'PORCENTAJE', 0.3, '2026-05-31', '2026-05-31', now())`, ["23P01"]);
  await debeFallar(tx, "Parámetro legal: tramo superpuesto con el abierto",
    `INSERT INTO parametros_legales (clave, tipo_valor, valor_numerico, vigente_desde, updated_at) VALUES ('__verif.param', 'PORCENTAJE', 0.3, '2027-01-01', now())`, ["23P01"]);
  await debeFuncionar(tx, "Parámetro legal: fila borrada (deleted_at) no bloquea",
    `INSERT INTO parametros_legales (clave, tipo_valor, valor_numerico, vigente_desde, deleted_at, updated_at) VALUES ('__verif.param', 'PORCENTAJE', 0.3, '2027-01-01', now(), now())`);
  await debeFallar(tx, "Parámetro legal: vigente_hasta anterior a vigente_desde",
    `INSERT INTO parametros_legales (clave, tipo_valor, valor_numerico, vigente_desde, vigente_hasta, updated_at) VALUES ('__verif.otro', 'PORCENTAJE', 0.3, '2026-02-01', '2026-01-01', now())`, ["23514"]);
  await debeFallar(tx, "Parámetro legal numérico sin valor",
    `INSERT INTO parametros_legales (clave, tipo_valor, vigente_desde, updated_at) VALUES ('__verif.otro', 'IMPORTE', '2026-02-01', now())`, ["23514"]);

  const vigente = await tx.$queryRaw<Array<{ valor: Prisma.Decimal }>>`
    SELECT valor_numerico AS valor FROM parametros_legales
    WHERE clave = '__verif.param' AND deleted_at IS NULL
      AND daterange(vigente_desde, vigente_hasta, '[]') @> ${D("2026-07-15")}::date`;
  check(vigente.length === 1 && vigente[0].valor.toString() === "0.2", "Consulta del valor vigente a una fecha", `valor ${vigente[0]?.valor}`);

  const conv = await tx.convenio.create({ data: { codigo: "__VERIF", nmconvenio: "__verif", esDemo: true } });
  const cat = await tx.convenioCategoria.create({ data: { idconvenio: conv.idconvenio, codigo: "C1", nmcategoria: "Cat 1" } });
  await tx.convenioEscala.create({ data: { idcategoria: cat.idcategoria, vigenteDesde: D("2026-01-01"), basico: "1000", esDemo: true } });
  await debeFallar(tx, "Escala: dos vigencias superpuestas para la misma categoría",
    `INSERT INTO convenio_escalas (idcategoria, vigente_desde, basico, updated_at) VALUES (${cat.idcategoria}, '2026-03-01', 2000, now())`, ["23P01"]);

  const condA = await tx.legajoCondicion.create({ data: { idlegajo: lA.idlegajo, idempresa: eA.idempresa, vigenteDesde: D("2026-01-01"), idconvenio: conv.idconvenio, idcategoria: cat.idcategoria, remuneracion: "1500.00" } });
  await debeFallar(tx, "Condiciones del legajo: historial superpuesto",
    `INSERT INTO legajo_condiciones (idlegajo, idempresa, vigente_desde, updated_at) VALUES (${lA.idlegajo}, ${eA.idempresa}, '2026-06-01', now())`, ["23P01"]);
  await debeFallar(tx, "Condiciones del legajo con empresa distinta a la del legajo",
    // lB no tiene condiciones, así que el EXCLUDE no interfiere: tiene que ser la FK compuesta.
    `INSERT INTO legajo_condiciones (idlegajo, idempresa, vigente_desde, updated_at) VALUES (${lB.idlegajo}, ${eA.idempresa}, '2026-01-01', now())`, ["23503"]);

  const concepto = await tx.concepto.create({ data: { alcance: "CONVENIO", idconvenio: conv.idconvenio, codigo: "0010", nmconcepto: "Básico", esDemo: true } });
  const cv = await tx.conceptoVersion.create({ data: { idconcepto: concepto.idconcepto, vigenteDesde: D("2026-01-01"), descripcion: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala" } });
  await debeFallar(tx, "Concepto: versiones superpuestas",
    `INSERT INTO concepto_versiones (idconcepto, vigente_desde, descripcion, tipo, updated_at) VALUES (${concepto.idconcepto}, '2026-02-01', 'x', 'REMUNERATIVO', now())`, ["23P01"]);
  await debeFallar(tx, "Concepto de alcance CONVENIO sin convenio",
    `INSERT INTO conceptos (alcance, codigo, nmconcepto, updated_at) VALUES ('CONVENIO', '9999', 'x', now())`, ["23514"]);
  await debeFallar(tx, "Concepto: código repetido en el mismo convenio",
    `INSERT INTO conceptos (alcance, idconvenio, codigo, nmconcepto, updated_at) VALUES ('CONVENIO', ${conv.idconvenio}, '0010', 'x', now())`, ["23505"]);

  // 3. Aislamiento entre empresas.
  const perA = await tx.periodo.create({ data: { idempresa: eA.idempresa, anio: 2026, mes: 10, fechaDesde: D("2026-10-01"), fechaHasta: D("2026-10-31") } });
  const perB = await tx.periodo.create({ data: { idempresa: eB.idempresa, anio: 2026, mes: 10, fechaDesde: D("2026-10-01"), fechaHasta: D("2026-10-31") } });
  await tx.novedad.create({ data: { idempresa: eA.idempresa, idperiodo: perA.idperiodo, idlegajo: lA.idlegajo, idtiponovedad: 1, cantidad: "22" } });
  await tx.novedad.create({ data: { idempresa: eB.idempresa, idperiodo: perB.idperiodo, idlegajo: lB.idlegajo, idtiponovedad: 1, cantidad: "20" } });

  const legajosDeA = await tx.legajo.findMany({ where: { idempresa: eA.idempresa } });
  check(legajosDeA.length === 1 && legajosDeA[0].idlegajo === lA.idlegajo, "Legajos consultados por empresa A no incluyen los de B");
  const novedadesDeB = await tx.novedad.findMany({ where: { idempresa: eB.idempresa } });
  check(novedadesDeB.length === 1 && novedadesDeB[0].idlegajo === lB.idlegajo, "Novedades consultadas por empresa B no incluyen las de A");
  await debeFallar(tx, "Novedad: período de A con legajo de B",
    `INSERT INTO novedades (idempresa, idperiodo, idlegajo, idtiponovedad, cantidad, updated_at) VALUES (${eA.idempresa}, ${perA.idperiodo}, ${lB.idlegajo}, 1, 1, now())`, ["23503"]);
  await debeFallar(tx, "Novedad: período de B declarada en empresa A",
    `INSERT INTO novedades (idempresa, idperiodo, idlegajo, idtiponovedad, cantidad, updated_at) VALUES (${eA.idempresa}, ${perB.idperiodo}, ${lA.idlegajo}, 1, 1, now())`, ["23503"]);
  await debeFallar(tx, "Novedad sin cantidad ni importe",
    `INSERT INTO novedades (idempresa, idperiodo, idlegajo, idtiponovedad, updated_at) VALUES (${eA.idempresa}, ${perA.idperiodo}, ${lA.idlegajo}, 1, now())`, ["23514"]);

  // 4. Liquidación cerrada: copias congeladas e inmutabilidad.
  const snapshotReglas = { conceptos: [{ codigo: "0010", formula: "basico_escala" }], escala: { C1: "1000.00" } };
  const liq = await tx.liquidacion.create({ data: { idempresa: eA.idempresa, idperiodo: perA.idperiodo, tipo: "ORDINARIA", fechaReglas: D("2026-10-31") } });
  await debeFallar(tx, "Liquidación de A con legajo de B",
    `INSERT INTO liquidacion_legajos (idliquidacion, idempresa, idlegajo, nrolegajo, apellido_nombre, cuil, condiciones_snapshot, datos_recibo_snapshot, entradas, updated_at)
     VALUES (${liq.idliquidacion}, ${eA.idempresa}, ${lB.idlegajo}, 1, 'x', '20999999992', '{}', '{}', '{}', now())`, ["23503"]);
  const ll = await tx.liquidacionLegajo.create({
    data: {
      idliquidacion: liq.idliquidacion, idempresa: eA.idempresa, idlegajo: lA.idlegajo, nrolegajo: 1, apellidoNombre: "Verif, A", cuil: "20999999991",
      idlegajocondicion: condA.idlegajocondicion, condicionesSnapshot: { idcategoria: cat.idcategoria, remuneracion: "1500.00" },
      datosReciboSnapshot: { razonSocial: "__verif A" }, entradas: { dias_trabajados: "22" },
      totalRemunerativo: "1000.00", neto: "1000.00",
      items: { create: [{ idconcepto: concepto.idconcepto, idconceptoversion: cv.idconceptoversion, codigo: "0010", descripcion: "Sueldo básico", tipo: "REMUNERATIVO", imprimeRecibo: true, orden: 1, importe: "1000.00", formula: "basico_escala", entradas: { basico_escala: "1000.00" } }] },
      bases: { create: [{ idbase: 1, codigoBase: "JUBILACION", importe: "1000.00" }] },
    },
    include: { items: true },
  });
  await debeFallar(tx, "No se puede cerrar sin versión de reglas congelada",
    `UPDATE liquidaciones SET estado = 'CERRADA', cerrada_at = now() WHERE idliquidacion = ${liq.idliquidacion}`, ["23514"]);
  await tx.liquidacion.update({ where: { idliquidacion: liq.idliquidacion }, data: { estado: "CERRADA", cerradaAt: new Date(), hashReglas: "verif", reglasSnapshot: snapshotReglas } });

  // Cambian las tablas vivas...
  await tx.conceptoVersion.update({ where: { idconceptoversion: cv.idconceptoversion }, data: { descripcion: "Básico (nuevo texto)", formula: "basico_escala * 2" } });
  await tx.concepto.update({ where: { idconcepto: concepto.idconcepto }, data: { codigo: "0011" } });
  await tx.legajoCondicion.update({ where: { idlegajocondicion: condA.idlegajocondicion }, data: { remuneracion: "9999.00" } });
  await tx.persona.update({ where: { idpersona: pA.idpersona }, data: { apellido: "Cambiado" } });
  // ...y la liquidación cerrada conserva lo que usó.
  const congelada = await tx.liquidacionLegajo.findUniqueOrThrow({ where: { idliquidacionlegajo: ll.idliquidacionlegajo }, include: { items: true, liquidacion: true } });
  const item = congelada.items[0];
  check(item.codigo === "0010" && item.descripcion === "Sueldo básico" && item.formula === "basico_escala" && item.importe.toString() === "1000",
    "Liquidación cerrada conserva código, descripción, fórmula e importe del ítem", `${item.codigo} / ${item.descripcion} / ${item.formula} / ${item.importe}`);
  check((congelada.condicionesSnapshot as Record<string, unknown>).remuneracion === "1500.00" && congelada.apellidoNombre === "Verif, A",
    "Liquidación cerrada conserva condiciones y datos personales congelados");
  // JSONB no conserva el orden de las claves: se compara con claves ordenadas.
  const canon = (v: unknown): string =>
    JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  check(canon(congelada.liquidacion.reglasSnapshot) === canon(snapshotReglas) && congelada.liquidacion.hashReglas === "verif",
    "Liquidación cerrada conserva su versión de reglas (snapshot + hash)");

  await debeFallar(tx, "Ítem de liquidación cerrada no se modifica",
    `UPDATE liquidacion_items SET importe = 1 WHERE iditem = ${item.iditem}`, ["23001"]);
  await debeFallar(tx, "No se agregan ítems a una liquidación cerrada",
    `INSERT INTO liquidacion_items (idliquidacionlegajo, codigo, descripcion, tipo, imprime_recibo, orden, importe, entradas) VALUES (${ll.idliquidacionlegajo}, 'X', 'x', 'REMUNERATIVO', true, 9, 1, '{}')`, ["23001"]);
  await debeFallar(tx, "Bases de liquidación cerrada no se modifican",
    `UPDATE liquidacion_bases SET importe = 1 WHERE idliquidacionlegajo = ${ll.idliquidacionlegajo}`, ["23001"]);
  await debeFallar(tx, "Totales del legajo liquidado no se modifican",
    `UPDATE liquidacion_legajos SET neto = 1 WHERE idliquidacionlegajo = ${ll.idliquidacionlegajo}`, ["23001"]);
  await debeFallar(tx, "Liquidación cerrada no se borra",
    `DELETE FROM liquidaciones WHERE idliquidacion = ${liq.idliquidacion}`, ["23001"]);
  await debeFallar(tx, "Liquidación cerrada no vuelve a PRELIQUIDADA",
    `UPDATE liquidaciones SET estado = 'PRELIQUIDADA' WHERE idliquidacion = ${liq.idliquidacion}`, ["23001"]);
  await debeFallar(tx, "Reabrir sin registrar la reapertura",
    `UPDATE liquidaciones SET estado = 'REABIERTA' WHERE idliquidacion = ${liq.idliquidacion}`, ["23001"]);
  await debeFuncionar(tx, "Se pueden generar recibos de una liquidación cerrada",
    `INSERT INTO recibos (idliquidacionlegajo, idempresa, numero, updated_at) VALUES (${ll.idliquidacionlegajo}, ${eA.idempresa}, 1, now())`);

  const u = await tx.usuario.create({ data: { nmusuario: "__verif", email: "__verif@vetria.invalid", esDemo: true } });
  await tx.liquidacionReapertura.create({ data: { idliquidacion: liq.idliquidacion, idusuario: u.idusuario, motivo: "verificación", snapshotAnterior: { neto: "1000.00" } } });
  await debeFallar(tx, "Al reabrir no se pueden cambiar otros campos",
    `UPDATE liquidaciones SET estado = 'REABIERTA', hash_reglas = 'otro' WHERE idliquidacion = ${liq.idliquidacion}`, ["23001"]);
  await debeFuncionar(tx, "Reapertura controlada (con registro previo)",
    `UPDATE liquidaciones SET estado = 'REABIERTA' WHERE idliquidacion = ${liq.idliquidacion}`);
  await debeFuncionar(tx, "Liquidación reabierta vuelve a ser recalculable",
    `UPDATE liquidacion_items SET importe = 1001 WHERE iditem = ${item.iditem}`);

  // 5. Período cerrado.
  await tx.periodo.update({ where: { idperiodo: perB.idperiodo }, data: { estado: "CERRADO", cerradoAt: new Date() } });
  await debeFallar(tx, "No se cargan novedades en un período cerrado",
    `INSERT INTO novedades (idempresa, idperiodo, idlegajo, idtiponovedad, cantidad, updated_at) VALUES (${eB.idempresa}, ${perB.idperiodo}, ${lB.idlegajo}, 1, 1, now())`, ["23001"]);
  await debeFallar(tx, "Reabrir período sin registrar la reapertura",
    `UPDATE periodos SET estado = 'ABIERTO' WHERE idperiodo = ${perB.idperiodo}`, ["23001"]);
  await tx.periodoReapertura.create({ data: { idperiodo: perB.idperiodo, idusuario: u.idusuario, motivo: "verificación" } });
  await debeFuncionar(tx, "Reapertura de período controlada", `UPDATE periodos SET estado = 'ABIERTO' WHERE idperiodo = ${perB.idperiodo}`);

  // 6. Auditoría insert-only.
  const reg = await tx.registroActividad.create({ data: { idempresa: eA.idempresa, idusuarioActor: u.idusuario, accion: "CONSULTA_SENSIBLE", modulo: "DatosBancarios", idRegistro: lA.idlegajo } });
  await debeFallar(tx, "registro_actividad: UPDATE rechazado",
    `UPDATE registro_actividad SET entidad_nombre = 'x' WHERE idregistroactividad = ${reg.idregistroactividad}`, ["23001"]);
  await debeFallar(tx, "registro_actividad: DELETE rechazado",
    `DELETE FROM registro_actividad WHERE idregistroactividad = ${reg.idregistroactividad}`, ["23001"]);

  // 7. Módulos activos: exactamente un alcance.
  await debeFallar(tx, "Módulo activo con grupo y empresa a la vez",
    `INSERT INTO modulos_activos (idmodulo, idgrupo, idempresa, updated_at) VALUES (1, ${g.idgrupo}, ${eA.idempresa}, now())`, ["23514"]);

  throw new Revertir();
}

async function main() {
  await verificarCatalogo();
  await verificarApiRest();
  try {
    await prisma.$transaction((tx) => verificarDatos(tx), { timeout: 180_000, maxWait: 20_000 });
  } catch (e) {
    if (!(e instanceof Revertir)) {
      mal("Verificaciones de datos", `error inesperado: ${(e as Error).message}`);
    }
  }

  const fallas = resultados.filter((r) => !r.ok);
  for (const r of resultados) {
    console.log(`${r.ok ? "OK  " : "FALLA"} ${r.nombre}${r.detalle ? `  (${r.detalle})` : ""}`);
  }
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} verificaciones OK`);
  if (fallas.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
