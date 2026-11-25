// Prueba de punta a punta de PERÍODOS y NOVEDADES con login real: módulos, validaciones
// contra tipo/período/legajo, estados y aprobación, cierre, congelamiento (también a
// nivel de base), reapertura controlada y aislamiento entre empresas.
// Borra todo lo que crea.   Uso: npm run db:novedades

import { prisma } from "../src/services/prisma";
import { check, crearEntorno, cuitPrueba, limpiar, mostrar, type Entorno } from "./harness-http";

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1 } = e;
    const n = Date.now() % 9000000;

    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const opA = await e.alta(su, A1, "opA", e.rol(A1, "Operador de novedades"));
    const liqA = await e.alta(su, A1, "liqA", e.rol(A1, "Liquidador"));
    check([adminA, adminB, opA, liqA].every((u) => u.status === 201), "Alta de admin A, admin B, operador y liquidador");
    const ca = await e.login(adminA.email);
    const cb = await e.login(adminB.email);
    const co = await e.login(opA.email);
    const cl = await e.login(liqA.email);

    // --- Módulos ------------------------------------------------------------------------
    check((await ca.req("GET", "/periodos", { empresa: A1 })).status === 403, "Sin ningún módulo activo los períodos dan 403");
    check((await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "PRESENTISMO", idgrupo: e.grupoA, activo: true } })).status === 200, "Se activa PRESENTISMO para el grupo A");
    check((await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "PRESENTISMO", idgrupo: e.grupoB, activo: true } })).status === 200, "Se activa PRESENTISMO para el grupo B");

    // --- Legajos de prueba ---------------------------------------------------------------------
    const persona = (k: number, ap: string) => ({ apellido: ap, nombre: "Prueba", nroDocumento: String(30000000 + k), cuil: cuitPrueba(n + k, "20") });
    const alta = async (c: typeof ca, emp: number, k: number, ap: string, ingreso: string) => (await c.req("POST", "/legajos", { empresa: emp, body: { persona: persona(k, ap), legajo: { fechaIngreso: ingreso } } })).json.idlegajo as string;
    const L1 = await alta(ca, A1, 10, "Uno", "2020-03-01");
    const L2 = await alta(ca, A1, 11, "Dos", "2020-03-01");
    const Ltarde = await alta(ca, A1, 12, "Tarde", "2026-11-05");
    const Lviejo = await alta(ca, A1, 13, "Viejo", "2019-01-01");
    check((await ca.req("PUT", `/legajos/${Lviejo}/egreso`, { empresa: A1, body: { fechaEgreso: "2026-09-30", idmotivoegreso: 1 } })).status === 204, "Se egresa un legajo el 30/09/2026");
    const LB = await alta(cb, B1, 14, "DeB", "2020-01-01");

    const globales = (await ca.req("GET", "/catalogos/globales", { empresa: A1 })).json;
    const tipo = (codigo: string) => globales.tiposNovedad.find((t: any) => t.codigo === codigo).idtiponovedad as number;
    const [DIAS, HS50, ADELANTO, LICENCIA] = [tipo("DIAS_TRABAJADOS"), tipo("HS_EXTRA_50"), tipo("ADELANTO"), tipo("LICENCIA_ENFERMEDAD")];

    // --- Períodos ------------------------------------------------------------------------------
    const p = await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 10 } });
    check(p.status === 201 && p.json.fechaDesde.startsWith("2026-10-01") && p.json.fechaHasta.startsWith("2026-10-31") && p.json.estado === "ABIERTO", "Se abre el período 10/2026 con sus fechas");
    const P = p.json.idperiodo as string;
    check((await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 10 } })).status === 409, "El mismo período dos veces da 409");
    check((await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 10, tipo: "PRIMERA_QUINCENA" } })).status === 400, "La quincenal todavía no se desarrolla (400)");
    check((await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 13 } })).status === 400, "Mes inválido da 400");
    check((await co.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 11 } })).status === 403, "El operador no abre períodos");
    const pFeb = await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2028, mes: 2 } });
    check(pFeb.json.fechaHasta.startsWith("2028-02-29"), "Febrero bisiesto termina el día 29");
    const pB = await cb.req("POST", "/periodos", { empresa: B1, body: { anio: 2026, mes: 10 } });
    check(pB.status === 201 && pB.json.idperiodo !== P, "La otra empresa abre su propio período 10/2026");

    // --- Novedades: validaciones ---------------------------------------------------------------------
    const nov = (body: object, c = ca, emp = A1) => c.req("POST", "/novedades", { empresa: emp, body: { idperiodo: P, ...body } });
    const n1 = await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: 22 });
    check(n1.status === 201, "Se carga una novedad de días trabajados");
    check((await nov({ idlegajo: L1, idtiponovedad: DIAS })).status === 400, "Sin cantidad da 400");
    check((await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: 5, importe: 100 })).status === 400, "Un tipo por cantidad no admite importe");
    check((await nov({ idlegajo: L1, idtiponovedad: ADELANTO, cantidad: 3 })).status === 400, "Un tipo por importe no admite cantidad");
    check((await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: 40 })).status === 400, "Más días que los del período da 400");
    check((await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: -3 })).status === 400, "Cantidad negativa da 400");
    check((await nov({ idlegajo: L1, idtiponovedad: ADELANTO, importe: "12.345" })).status === 400, "Importe con 3 decimales da 400");
    check((await nov({ idlegajo: L1, idtiponovedad: LICENCIA, cantidad: 3 })).status === 400, "Una licencia sin rango de fechas da 400");
    check((await nov({ idlegajo: L1, idtiponovedad: LICENCIA, cantidad: 3, fechaDesde: "2026-09-28", fechaHasta: "2026-10-02" })).status === 400, "Fechas fuera del período dan 400");
    check((await nov({ idlegajo: L1, idtiponovedad: LICENCIA, cantidad: 3, fechaDesde: "2026-10-10", fechaHasta: "2026-10-05" })).status === 400, "Rango invertido da 400");
    const lic = await nov({ idlegajo: L1, idtiponovedad: LICENCIA, cantidad: 3, fechaDesde: "2026-10-05", fechaHasta: "2026-10-07" });
    check(lic.status === 201, "Una licencia con rango válido se carga");
    check((await nov({ idlegajo: Ltarde, idtiponovedad: DIAS, cantidad: 5 })).status === 400, "Un legajo que ingresó después del período da 400");
    check((await nov({ idlegajo: Lviejo, idtiponovedad: DIAS, cantidad: 5 })).status === 400, "Un legajo egresado antes del período da 400");
    check((await nov({ idlegajo: LB, idtiponovedad: DIAS, cantidad: 5 })).status === 404, "Un legajo de otra empresa da 404");
    check((await nov({ idlegajo: L1, idtiponovedad: 99999, cantidad: 5 })).status === 400, "Un tipo de novedad inexistente da 400");
    check((await ca.req("POST", "/novedades", { empresa: A1, body: { idperiodo: pB.json.idperiodo, idlegajo: L1, idtiponovedad: DIAS, cantidad: 5 } })).status === 404, "Un período de otra empresa da 404");
    const pend = await nov({ idlegajo: L2, idtiponovedad: HS50, estado: "PENDIENTE" });
    check(pend.status === 201, "Una novedad PENDIENTE puede estar incompleta");
    const n3 = await nov({ idlegajo: L2, idtiponovedad: ADELANTO, importe: "50000.50" });
    const n4 = await nov({ idlegajo: L2, idtiponovedad: DIAS, cantidad: 20 });
    check(n3.status === 201 && n4.status === 201, "Se cargan un adelanto y días de otro legajo");
    check((await co.req("POST", "/novedades", { empresa: A1, body: { idperiodo: P, idlegajo: L2, idtiponovedad: HS50, cantidad: 10 } })).status === 201, "El operador carga novedades");
    check((await co.req("DELETE", `/novedades/${n1.json.idnovedad}`, { empresa: A1 })).status === 204, "El operador puede borrar una novedad (tiene 'eliminar')");
    const n1b = await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: 22 });

    // --- Estados y aprobación ------------------------------------------------------------------------------
    const todas = (await ca.req("GET", `/novedades?idperiodo=${P}`, { empresa: A1 })).json;
    check(todas.total === 6 && todas.items.every((i: any) => i.tipoNovedad && i.legajo.persona), "El listado trae las 6 novedades con tipo y legajo", `${todas.total}`);
    check((await ca.req("GET", `/novedades?idperiodo=${P}&estado=PENDIENTE`, { empresa: A1 })).json.total === 1, "Filtro por estado PENDIENTE");
    const ids = todas.items.map((i: any) => i.idnovedad);
    check((await co.req("POST", "/novedades/estado", { empresa: A1, body: { ids, estado: "APROBADA" } })).status === 403, "El operador no aprueba (403)");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids, estado: "APROBADA" } })).status === 409, "No se aprueba con una novedad PENDIENTE en el lote (409, atómico)");
    check((await ca.req("GET", `/novedades?idperiodo=${P}&estado=APROBADA`, { empresa: A1 })).json.total === 0, "El lote rechazado no aprobó ninguna");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [n4.json.idnovedad], estado: "OBSERVADA" } })).status === 400, "Observar sin motivo da 400");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [pend.json.idnovedad], estado: "OBSERVADA", observacion: "x" } })).status === 409, "Una novedad incompleta (sin valor) no se puede observar ni aprobar: primero se completa (409)");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [n4.json.idnovedad], estado: "OBSERVADA", observacion: "Revisar los días" } })).status === 200, "Se observa con motivo");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: ids.filter((i: string) => i !== pend.json.idnovedad && i !== n4.json.idnovedad), estado: "APROBADA" } })).status === 200, "El liquidador aprueba el resto");
    const aprobada = (await ca.req("GET", `/novedades?idperiodo=${P}&estado=APROBADA`, { empresa: A1 })).json;
    check(aprobada.total === 4 && aprobada.items.every((i: any) => i.idusuarioAprueba && i.aprobadaAt), "Quedan 4 aprobadas con quién y cuándo", String(aprobada.total));
    check((await ca.req("POST", `/periodos/${P}/cerrar`, { empresa: A1 })).status === 409, "No se cierra con una novedad observada (409)");
    const ed = await ca.req("PUT", `/novedades/${pend.json.idnovedad}`, { empresa: A1, body: { cantidad: 12, estado: "CARGADA" } });
    check(ed.status === 200, "Se completa la novedad pendiente");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [n4.json.idnovedad], estado: "CARGADA" } })).status === 200, "La observada vuelve a revisión");
    const edAprobada = await ca.req("PUT", `/novedades/${n3.json.idnovedad}`, { empresa: A1, body: { importe: "60000" } });
    const trasEdit = (await ca.req("GET", `/novedades?idperiodo=${P}&idlegajo=${L2}&estado=CARGADA`, { empresa: A1 })).json;
    check(edAprobada.status === 200 && trasEdit.items.some((i: any) => i.idnovedad === n3.json.idnovedad && i.idusuarioAprueba === null), "Editar una novedad aprobada la devuelve a CARGADA y borra la aprobación");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: trasEdit.items.map((i: any) => i.idnovedad), estado: "APROBADA" } })).status === 200, "Se aprueban de nuevo las editadas");
    const res = (await ca.req("GET", `/periodos/${P}/resumen`, { empresa: A1 })).json;
    check(res.novedades.APROBADA === 6 && res.legajosConNovedades === 2, "El resumen cuenta 6 aprobadas y 2 legajos", JSON.stringify(res.novedades));

    // --- Cierre y congelamiento ------------------------------------------------------------------------------------
    check((await co.req("POST", `/periodos/${P}/cerrar`, { empresa: A1 })).status === 403, "El operador no cierra el período");
    check((await cl.req("POST", `/periodos/${P}/cerrar`, { empresa: A1 })).status === 204, "El liquidador cierra el período");
    check((await ca.req("POST", `/periodos/${P}/cerrar`, { empresa: A1 })).status === 409, "No se cierra dos veces");
    check((await nov({ idlegajo: L1, idtiponovedad: DIAS, cantidad: 1 })).status === 409, "Período cerrado: no se cargan novedades (409)");
    check((await ca.req("PUT", `/novedades/${n4.json.idnovedad}`, { empresa: A1, body: { cantidad: 19 } })).status === 409, "Período cerrado: no se editan");
    check((await ca.req("DELETE", `/novedades/${n4.json.idnovedad}`, { empresa: A1 })).status === 409, "Período cerrado: no se borran");
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [n4.json.idnovedad], estado: "CARGADA" } })).status === 409, "Período cerrado: no se cambia el estado");
    let bloqueo = "";
    await prisma.$executeRawUnsafe(`UPDATE novedades SET cantidad = 1 WHERE idnovedad = ${n4.json.idnovedad}`).catch((err) => (bloqueo = String(err.message)));
    check(/cerrado/i.test(bloqueo), "La base también rechaza modificar novedades de un período cerrado (trigger)", bloqueo.slice(-90));
    check((await ca.req("DELETE", `/legajos/${L1}`, { empresa: A1 })).status === 409, "No se borra un legajo con novedades (se egresa)");

    // --- Reapertura controlada ------------------------------------------------------------------------------------------
    check((await ca.req("POST", `/periodos/${P}/reabrir`, { empresa: A1, body: { motivo: "x" } })).status === 400, "Reabrir sin un motivo real da 400");
    check((await cl.req("POST", `/periodos/${P}/reabrir`, { empresa: A1, body: { motivo: "Corrección de horas extra" } })).status === 403, "El liquidador no tiene permiso para reabrir");
    check((await ca.req("POST", `/periodos/${P}/reabrir`, { empresa: A1, body: { motivo: "Corrección de horas extra" } })).status === 204, "El admin reabre con un motivo");
    const reap = await prisma.periodoReapertura.findMany({ where: { idperiodo: BigInt(P) } });
    check(reap.length === 1 && reap[0].motivo === "Corrección de horas extra", "Queda el registro de la reapertura");
    const audRe = await prisma.registroActividad.findFirst({ where: { idempresa: A1, accion: "REAPERTURA", modulo: "Periodos" } });
    check(!!audRe && (audRe.cambios as any)?.motivo === "Corrección de horas extra", "Y queda en la auditoría con el motivo");
    check((await ca.req("POST", `/periodos/${P}/reabrir`, { empresa: A1, body: { motivo: "Otra vez" } })).status === 409, "No se reabre un período que ya está abierto");
    check((await ca.req("PUT", `/novedades/${n4.json.idnovedad}`, { empresa: A1, body: { cantidad: 19 } })).status === 200, "Reabierto, vuelven a poder editarse las novedades");
    check((await prisma.registroActividad.count({ where: { idempresa: A1, accion: "CIERRE", modulo: "Periodos" } })) === 1, "El cierre quedó auditado");
    let sinRegistro = "";
    await prisma.$executeRawUnsafe(`UPDATE periodos SET estado = 'CERRADO', cerrado_at = now() WHERE idperiodo = ${P}`);
    await prisma.$executeRawUnsafe(`UPDATE periodos SET estado = 'ABIERTO' WHERE idperiodo = ${P}`).catch((err) => (sinRegistro = String(err.message)));
    check(/reabrir/i.test(sinRegistro), "La base rechaza reabrir sin la fila de reapertura posterior al cierre", sinRegistro.slice(-90));
    await prisma.periodoReapertura.create({ data: { idperiodo: BigInt(P), idusuario: adminA.idusuario, motivo: "restauración de la prueba" } });
    await prisma.$executeRawUnsafe(`UPDATE periodos SET estado = 'ABIERTO' WHERE idperiodo = ${P}`);

    // --- Aislamiento --------------------------------------------------------------------------------------------------------------
    check((await cb.req("GET", `/novedades?idperiodo=${P}`, { empresa: B1 })).json.total === 0, "B1 no ve las novedades del período de A1");
    check((await cb.req("PUT", `/novedades/${n4.json.idnovedad}`, { empresa: B1, body: { cantidad: 1 } })).status === 404, "Editar una novedad ajena da 404");
    check((await cb.req("DELETE", `/novedades/${n4.json.idnovedad}`, { empresa: B1 })).status === 404, "Borrar una novedad ajena da 404");
    check((await cb.req("POST", "/novedades/estado", { empresa: B1, body: { ids: [n4.json.idnovedad], estado: "APROBADA" } })).status === 404, "Aprobar una novedad ajena da 404");
    check((await cb.req("GET", `/periodos/${P}/resumen`, { empresa: B1 })).status === 404, "El resumen de un período ajeno da 404");
    check((await cb.req("POST", `/periodos/${P}/cerrar`, { empresa: B1 })).status === 404, "Cerrar un período ajeno da 404");
    check((await cb.req("POST", `/periodos/${P}/reabrir`, { empresa: B1, body: { motivo: "intento ajeno" } })).status === 404, "Reabrir un período ajeno da 404");
    check((await cb.req("GET", "/periodos", { empresa: B1 })).json.every((x: any) => x.idempresa === B1), "El listado de períodos de B1 es solo de B1");
    check((await ca.req("GET", "/periodos", { empresa: A1 })).json.find((x: any) => x.idperiodo === P).novedades.APROBADA >= 1, "El listado de períodos trae el conteo de novedades por estado");
  } finally {
    mostrar();
    await limpiar(e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
