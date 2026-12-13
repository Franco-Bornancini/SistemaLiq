// Prueba de punta a punta de la LIQUIDACIÓN con login real: preliquidación calculada por
// el motor con reglas cargadas en la base, importes verificados contra cuentas hechas a
// mano, errores por legajo, cierre con recibos numerados, PDF, inmutabilidad (también a
// nivel de base), reapertura con motivo, recálculo que conserva los números de recibo,
// reportes y aislamiento entre empresas. Borra todo lo que crea.   Uso: npm run db:liquidacion
//
// Todos los valores (escala, porcentajes, conceptos) son inventados para la prueba.

import ExcelJS from "exceljs";
import { prisma } from "../src/services/prisma";
import { Decimal } from "../src/motor";
import { altaMiembro, check, crearEntorno, cuitPrueba, idsConvenios, limpiar, limpiezasExtra, mostrar, sufijo, type Entorno } from "./harness-http";

const igual = (a: unknown, b: string) => a !== null && a !== undefined && new Decimal(String(a)).eq(new Decimal(b));

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1, base } = e;
    const n = Date.now() % 9000000;

    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const liqA = await e.alta(su, A1, "liqA", e.rol(A1, "Liquidador"));
    const opA = await e.alta(su, A1, "opA", e.rol(A1, "Operador de novedades"));
    check([adminA, adminB, liqA, opA].every((u) => u.status === 201), "Alta de admin A, admin B, liquidador y operador");
    const ca = await e.login(adminA.email);
    const cb = await e.login(adminB.email);
    const cl = await e.login(liqA.email);
    const co = await e.login(opA.email);

    // --- Módulos ---------------------------------------------------------------------------------------
    check((await ca.req("GET", "/liquidaciones", { empresa: A1 })).status === 403, "Sin el módulo LIQUIDACION todo da 403");
    for (const m of ["LIQUIDACION", "PRESENTISMO", "REPORTES"]) await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: m, idgrupo: e.grupoA, activo: true } });
    await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LIQUIDACION", idgrupo: e.grupoB, activo: true } });

    // --- Reglas de prueba en la base (convenio, escala, parámetros legales, conceptos) ------------------------
    const bases = new Map((await prisma.baseImponible.findMany()).map((b) => [b.codigo, b.idbase]));
    const conv = await prisma.convenio.create({ data: { codigo: `E2E-${sufijo}`, nmconvenio: "__e2e convenio liquidación" } });
    idsConvenios.push(conv.idconvenio);
    const cat = await prisma.convenioCategoria.create({ data: { idconvenio: conv.idconvenio, codigo: "C1", nmcategoria: "Categoría 1" } });
    const desde = new Date("2026-01-01T00:00:00Z");
    await prisma.convenioEscala.create({ data: { idcategoria: cat.idcategoria, vigenteDesde: desde, basico: "1000000.00", valores: { create: [{ clave: "valor_viatico", tipoValor: "IMPORTE", valor: "5000" }] } } });
    const clAporte = `e2e.${sufijo}.aporte`;
    const clContrib = `e2e.${sufijo}.contrib`;
    const legalAporte = await prisma.parametroLegal.create({ data: { clave: clAporte, tipoValor: "PORCENTAJE", valorNumerico: "0.05", vigenteDesde: desde } });
    await prisma.parametroLegal.create({ data: { clave: clContrib, tipoValor: "PORCENTAJE", valorNumerico: "0.10", vigenteDesde: desde } });
    const concepto = async (codigo: string, nombre: string, tipo: "REMUNERATIVO" | "NO_REMUNERATIVO" | "APORTE" | "DESCUENTO" | "CONTRIBUCION", formula: string, orden: number, bs: string[], extra: { imprime?: boolean; depende?: bigint[] } = {}) => {
      const c = await prisma.concepto.create({ data: { alcance: "CONVENIO", idconvenio: conv.idconvenio, codigo, nmconcepto: nombre } });
      await prisma.conceptoVersion.create({
        data: {
          idconcepto: c.idconcepto, vigenteDesde: desde, descripcion: nombre, tipo, formula, ordenCalculo: orden, imprimeRecibo: extra.imprime ?? true,
          bases: { create: bs.map((b) => ({ idbase: bases.get(b)! })) },
          dependencias: { create: (extra.depende ?? []).map((d) => ({ idconceptodepende: d })) },
        },
      });
      return c;
    };
    const jub = ["JUBILACION", "CONTRIBUCIONES"];
    const c0010 = await concepto("0010", "Sueldo básico", "REMUNERATIVO", "basico_escala", 10, jub);
    const c0020 = await concepto("0020", "Antigüedad", "REMUNERATIVO", "c0010 * param.porcentaje_antiguedad * anios_antiguedad", 20, jub, { depende: [c0010.idconcepto] });
    await concepto("0100", "Viáticos", "NO_REMUNERATIVO", "escala.valor_viatico * dias_trabajados", 100, []);
    await concepto("5010", "Aporte", "APORTE", `base.JUBILACION * legal.${clAporte}`, 500, []);
    await concepto("5900", "Adelantos", "DESCUENTO", "adelantos", 590, []);
    await concepto("9010", "Contribución patronal", "CONTRIBUCION", `base.CONTRIBUCIONES * legal.${clContrib}`, 900, [], { imprime: false });
    await prisma.convenioConcepto.create({ data: { idconvenio: conv.idconvenio, idconcepto: c0020.idconcepto, vigenteDesde: desde, parametros: { create: [{ clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: "0.01" }] } } });
    limpiezasExtra.push(async () => {
      await prisma.convenioConcepto.deleteMany({ where: { idconvenio: conv.idconvenio } });
      await prisma.conceptoVersion.deleteMany({ where: { concepto: { idconvenio: conv.idconvenio } } });
      await prisma.concepto.deleteMany({ where: { idconvenio: conv.idconvenio } });
      await prisma.convenioEscala.deleteMany({ where: { categoria: { idconvenio: conv.idconvenio } } });
      await prisma.parametroLegal.deleteMany({ where: { clave: { in: [clAporte, clContrib] } } });
    });

    // --- Legajos ------------------------------------------------------------------------------------------------------
    const cc = (await ca.req("POST", "/catalogos/centros-costo", { empresa: A1, body: { nombre: "Operaciones", codigo: "OPE" } })).json.idcentrocosto;
    const cc2 = (await ca.req("POST", "/catalogos/centros-costo", { empresa: A1, body: { nombre: "Administración", codigo: "ADM" } })).json.idcentrocosto;
    const condicion = (centro: string, extra: object = {}) => ({ vigenteDesde: "2026-01-01", idconvenio: conv.idconvenio, idcategoria: cat.idcategoria, idcentrocosto: centro, horasSemanales: 48, ...extra });
    const alta = async (k: number, ap: string, ingreso: string, cond?: object) => {
      const r = await ca.req("POST", "/legajos", { empresa: A1, body: { persona: { apellido: ap, nombre: "Prueba", nroDocumento: String(50000000 + k), cuil: cuitPrueba(n + k, "20") }, legajo: { fechaIngreso: ingreso }, ...(cond ? { condicion: cond } : {}) } });
      return r.json.idlegajo as string;
    };
    const L1 = await alta(30, "Uno", "2015-03-01", condicion(cc));
    const L2 = await alta(31, "Dos", "2020-03-01", condicion(cc2));
    const L3 = await alta(32, "Tres", "2026-10-15", condicion(cc, { vigenteDesde: "2026-10-15", remuneracion: "800000.00" }));
    const L4 = await alta(33, "Cuatro", "2020-01-01"); // sin condición laboral: tiene que dar error
    check([L1, L2, L3, L4].every(Boolean), "Se dan de alta 4 legajos (uno sin condición laboral)");

    // --- Período y novedades ----------------------------------------------------------------------------------------------
    const per = (await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 10 } })).json.idperiodo as string;
    const tipos = (await ca.req("GET", "/catalogos/globales", { empresa: A1 })).json.tiposNovedad as Array<{ codigo: string; idtiponovedad: number }>;
    const tipo = (c: string) => tipos.find((t) => t.codigo === c)!.idtiponovedad;
    const nov = (idlegajo: string, codigo: string, valor: object) => ca.req("POST", "/novedades", { empresa: A1, body: { idperiodo: per, idlegajo, idtiponovedad: tipo(codigo), ...valor } });
    await nov(L1, "DIAS_TRABAJADOS", { cantidad: 22 });
    await nov(L1, "ADELANTO", { importe: "50000.50" });
    await nov(L2, "DIAS_TRABAJADOS", { cantidad: 20 });
    await nov(L3, "DIAS_TRABAJADOS", { cantidad: 11 });
    await nov(L4, "DIAS_TRABAJADOS", { cantidad: 22 });

    // --- Alta de la liquidación -----------------------------------------------------------------------------------------------
    const body = { idperiodo: per, tipo: "ORDINARIA", fechaPago: "2026-11-05" };
    check((await co.req("POST", "/liquidaciones", { empresa: A1, body })).status === 403, "El operador no crea liquidaciones");
    check((await cl.req("POST", "/liquidaciones", { empresa: A1, body: { ...body, tipo: "COMPLEMENTARIA" } })).status === 400, "Un tipo no implementado se rechaza con un mensaje claro (400)");
    check((await cl.req("POST", "/liquidaciones", { empresa: A1, body: { ...body, fechaReglas: "2026-12-31" } })).status === 400, "La fecha de reglas fuera del período da 400");
    const lq = await cl.req("POST", "/liquidaciones", { empresa: A1, body });
    check(lq.status === 201 && lq.json.nro === 1 && lq.json.estado === "PRELIQUIDADA" && lq.json.fechaReglas.startsWith("2026-10-31"), "Se crea la liquidación ordinaria nº 1 con fecha de reglas = fin de período");
    const LQ = lq.json.idliquidacion as string;
    check((await cl.req("POST", "/liquidaciones", { empresa: A1, body })).status === 409, "No se crea otra ordinaria del mismo período mientras la primera esté vigente");

    // --- Calcular ------------------------------------------------------------------------------------------------------------------------
    check((await cl.req("POST", `/liquidaciones/${LQ}/calcular`, { empresa: A1 })).status === 409, "No se calcula con novedades sin aprobar (409)");
    const pend = (await cl.req("GET", `/liquidaciones/${LQ}`, { empresa: A1 })).json.novedadesPendientes;
    const pendLista = (await cl.req("GET", "/liquidaciones", { empresa: A1 })).json.find((x: any) => x.idliquidacion === LQ)?.novedadesPendientes;
    check(typeof pend === "number" && pend > 0 && pend === pendLista, "El detalle y el listado informan las novedades sin aprobar", `${pend}/${pendLista}`);
    const ids = (await ca.req("GET", `/novedades?idperiodo=${per}&limite=100`, { empresa: A1 })).json.items.map((x: any) => x.idnovedad);
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids, estado: "APROBADA" } })).status === 200, "El liquidador aprueba las novedades");
    check((await cl.req("GET", `/liquidaciones/${LQ}`, { empresa: A1 })).json.novedadesPendientes === 0, "Aprobadas todas, novedadesPendientes es 0");
    check((await co.req("POST", `/liquidaciones/${LQ}/calcular`, { empresa: A1 })).status === 403, "El operador no calcula");
    const calc = await cl.req("POST", `/liquidaciones/${LQ}/calcular`, { empresa: A1 });
    check(calc.status === 200 && calc.json.legajos.CALCULADO === 3 && calc.json.legajos.CON_ERROR === 1, "Calcula 3 legajos y marca 1 con error", JSON.stringify(calc.json));
    check(igual(calc.json.netoTotal, "3036499.50"), "El neto total coincide con las cuentas a mano (3.036.499,50)", String(calc.json.netoTotal));

    const lista = (await cl.req("GET", `/liquidaciones/${LQ}/legajos`, { empresa: A1 })).json.items as any[];
    const fila = (nro: number) => lista.find((x) => x.nrolegajo === nro)!;
    const [l1, l2, l3, l4] = [1, 2, 3, 4].map(fila);
    check(igual(l1.neto, "1114499.50") && igual(l1.totalRemunerativo, "1110000") && igual(l1.totalNoRemunerativo, "110000") && igual(l1.totalDescuentos, "105500.50") && igual(l1.totalContribuciones, "111000"), "Legajo 1: remunerativo, no remunerativo, descuentos, neto y contribuciones exactos");
    check(igual(l2.neto, "1107000") && igual(l2.totalRemunerativo, "1060000"), "Legajo 2 (6 años de antigüedad): neto 1.107.000");
    check(igual(l3.neto, "815000") && igual(l3.totalRemunerativo, "800000"), "Legajo 3: la remuneración pactada pisa la escala y sin antigüedad (neto 815.000)");
    check(l4.estado === "CON_ERROR" && l4.errores?.[0]?.codigo === "SIN_CONDICION", "Legajo 4 sin condición laboral: CON_ERROR con código SIN_CONDICION");

    const d1 = (await cl.req("GET", `/liquidaciones/${LQ}/legajos/${l1.idliquidacionlegajo}`, { empresa: A1 })).json;
    const cods = d1.items.map((x: any) => x.codigo);
    check(JSON.stringify(cods) === JSON.stringify(["0010", "0020", "0100", "5010", "5900", "9010"]), "El legajo 1 tiene 6 ítems en orden de cálculo", cods.join(","));
    const it = (c: string) => d1.items.find((x: any) => x.codigo === c);
    check(igual(it("0020").importe, "110000") && igual(it("0100").importe, "110000") && igual(it("5010").importe, "55500") && igual(it("5900").importe, "50000.50") && igual(it("9010").importe, "111000"), "Los importes de cada concepto son los esperados");
    check(it("5010").formula.includes(clAporte) && igual(it("5010").entradas["base.JUBILACION"], "1110000") && igual(it("5010").entradas[`legal.${clAporte}`], "0.05"), "Cada ítem guarda su fórmula y los valores de entrada (trazabilidad)");
    check(it("0020").entradas.anios_antiguedad === "11" && igual(it("0020").entradas.c0010, "1000000"), "La antigüedad (11 años) y el concepto del que depende quedan registrados");
    check(it("9010").imprimeRecibo === false && d1.bases.some((b: any) => b.codigoBase === "JUBILACION" && igual(b.importe, "1110000")), "La contribución no se imprime y el total por base está guardado");
    check((await cl.req("GET", `/liquidaciones/${LQ}/legajos/${l3.idliquidacionlegajo}`, { empresa: A1 })).json.items.every((x: any) => x.codigo !== "0020"), "El concepto en cero (antigüedad del legajo 3) se omite");
    check(d1.condicionesSnapshot.idconvenio === conv.idconvenio && d1.datosReciboSnapshot.empresa.cuit.length === 11 && d1.datosReciboSnapshot.legajo.apellido === "Uno", "Quedan congeladas las condiciones y los datos del recibo");
    check(!JSON.stringify(d1.datosReciboSnapshot).includes("cbu"), "El snapshot del recibo no contiene el CBU");
    const snap = (await cl.req("GET", `/liquidaciones/${LQ}/snapshot`, { empresa: A1 })).json;
    const hash1 = snap.hashReglas as string;
    check(/^[0-9a-f]{64}$/.test(hash1) && snap.reglasSnapshot.conceptos.length === 6 && snap.reglasSnapshot.parametrosLegales[clAporte] === "0.05", "El snapshot de reglas tiene su hash SHA-256 y los parámetros usados", `${snap.versionMotor}`);
    const cab = (await cl.req("GET", `/liquidaciones/${LQ}`, { empresa: A1 })).json;
    check(igual(cab.totales.neto, "3036499.50") && cab.legajos.CALCULADO === 3 && cab.legajos.CON_ERROR === 1 && !("reglasSnapshot" in cab), "La cabecera trae los totales y no el snapshot completo");
    const res = (await cl.req("GET", `/liquidaciones/${LQ}/resumen`, { empresa: A1 })).json;
    check(igual(res.totales.costoLaboral, "3532000") && igual(res.totales.neto, "3036499.50"), "El resumen calcula el costo laboral (remunerativo + no remunerativo + contribuciones)", String(res.totales?.costoLaboral));
    check(igual(res.porConcepto.find((c: any) => c.codigo === "0010").total, "2800000") && res.porCentroCosto.length === 2, "El resumen agrupa por concepto y por centro de costo");
    check((await cl.req("GET", `/liquidaciones/${LQ}/comparacion`, { empresa: A1 })).json.anterior === null, "Sin período anterior liquidado no hay comparación");

    // --- Cierre ------------------------------------------------------------------------------------------------------------------------------
    check((await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: {} })).status === 409, "No se cierra con el período abierto (409)");
    check((await cl.req("POST", `/periodos/${per}/cerrar`, { empresa: A1 })).status === 204, "Se cierra el período (las novedades se congelan)");
    await prisma.parametroLegal.update({ where: { idparametro: legalAporte.idparametro }, data: { valorNumerico: "0.06" } });
    const rancio = await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: { omitirConError: true } });
    check(rancio.status === 409 && /cambiaron/.test(rancio.json.error), "Si cambió una regla desde el cálculo, no se cierra (409: hay que recalcular)", rancio.json?.error);
    await prisma.parametroLegal.update({ where: { idparametro: legalAporte.idparametro }, data: { valorNumerico: "0.05" } });
    check((await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: {} })).status === 409, "No se cierra con un legajo con error si no se pide omitirlo (409)");
    check((await co.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: { omitirConError: true } })).status === 403, "El operador no cierra");
    const cierre = await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: { omitirConError: true } });
    check(cierre.status === 200 && cierre.json.legajos === 3 && cierre.json.omitidosConError === 1 && cierre.json.recibosNuevos === 3, "Se cierra: 3 legajos, 1 omitido y 3 recibos nuevos", JSON.stringify(cierre.json));
    const recibos = await prisma.recibo.findMany({ where: { idempresa: A1 }, include: { liquidacionLegajo: { select: { nrolegajo: true } } }, orderBy: { numero: "asc" } });
    check(JSON.stringify(recibos.map((r) => [r.numero, r.liquidacionLegajo.nrolegajo])) === "[[1,1],[2,2],[3,3]]", "Los recibos se numeran 1, 2, 3 correlativos por legajo");
    check((await cl.req("GET", `/liquidaciones/${LQ}`, { empresa: A1 })).json.estado === "CERRADA" && (await cl.req("GET", `/liquidaciones/${LQ}/legajos?estado=EXCLUIDO`, { empresa: A1 })).json.total === 1, "La liquidación queda CERRADA y el legajo con error EXCLUIDO");

    // --- Recibos en PDF -----------------------------------------------------------------------------------------------------------------------------
    const pdfUrl = (idll: string) => `/liquidaciones/${LQ}/legajos/${idll}/recibo.pdf`;
    const pdfRes = await fetchPdf(ca, base, pdfUrl(l1.idliquidacionlegajo), A1);
    check(pdfRes.status === 200 && pdfRes.tipo === "application/pdf" && pdfRes.cabecera === "%PDF-" && /no-store/.test(pdfRes.cache) && /recibo-00000001\.pdf/.test(pdfRes.disposicion), "El recibo se descarga como PDF, sin caché y con su número", `${pdfRes.status} ${pdfRes.tipo} ${pdfRes.disposicion}`);
    const lote = await fetchPdf(cl, base, `/liquidaciones/${LQ}/recibos.pdf`, A1);
    check(lote.status === 200 && lote.cabecera === "%PDF-" && lote.paginas === 3, "El lote trae 3 recibos (3 páginas)", `${lote.paginas} páginas`);
    check((await fetchPdf(co, base, pdfUrl(l1.idliquidacionlegajo), A1)).status === 403, "El operador sin 'recibos.ver' no ve recibos");
    check((await fetchPdf(ca, base, pdfUrl(l4.idliquidacionlegajo), A1)).status === 404, "El legajo excluido no tiene recibo (404)");
    check((await fetchPdf(cb, base, pdfUrl(l1.idliquidacionlegajo), B1)).status === 404, "El admin de otra empresa recibe 404");
    const consultas = await prisma.registroActividad.count({ where: { idempresa: A1, accion: "CONSULTA_SENSIBLE", modulo: "Recibos" } });
    check(consultas === 2, "Cada lectura de recibos quedó auditada como consulta sensible", `${consultas}`);

    // --- Inmutabilidad ----------------------------------------------------------------------------------------------------------------------------------------
    check((await cl.req("POST", `/liquidaciones/${LQ}/calcular`, { empresa: A1 })).status === 409, "Una liquidación cerrada no se recalcula");
    check((await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: {} })).status === 409, "Ni se cierra de nuevo");
    check((await ca.req("POST", `/liquidaciones/${LQ}/anular`, { empresa: A1, body: { motivo: "no se puede directo" } })).status === 409, "Ni se anula directamente (primero se reabre)");
    check((await ca.req("POST", `/periodos/${per}/reabrir`, { empresa: A1, body: { motivo: "intento con liquidación cerrada" } })).status === 409, "No se reabre el período con una liquidación cerrada");
    let bloqueo = "";
    await prisma.$executeRawUnsafe(`UPDATE liquidacion_items SET importe = 1 WHERE iditem = ${d1.items[0].iditem}`).catch((err) => (bloqueo = String(err.message)));
    check(/cerrada|CERRADA/i.test(bloqueo), "La base también rechaza modificar el detalle de una liquidación cerrada", bloqueo.slice(-70));
    // Cambian las tablas vivas: la liquidación cerrada conserva lo que usó.
    await prisma.parametroLegal.update({ where: { idparametro: legalAporte.idparametro }, data: { valorNumerico: "0.06" } });
    await prisma.convenioEscala.updateMany({ where: { idcategoria: cat.idcategoria }, data: { basico: "9999999" } });
    await prisma.conceptoVersion.updateMany({ where: { idconcepto: c0010.idconcepto }, data: { descripcion: "Texto cambiado después" } });
    await ca.req("POST", `/legajos/${L1}/condiciones`, { empresa: A1, body: condicion(cc2, { vigenteDesde: "2026-11-01", remuneracion: "5000000" }) });
    const congelado = (await cl.req("GET", `/liquidaciones/${LQ}/legajos/${l1.idliquidacionlegajo}`, { empresa: A1 })).json;
    check(igual(congelado.neto, "1114499.50") && congelado.items.find((x: any) => x.codigo === "0010").descripcion === "Sueldo básico" && igual(congelado.items.find((x: any) => x.codigo === "5010").importe, "55500"), "Aunque cambien parámetros, escala, concepto y legajo, la liquidación cerrada no cambia");
    await prisma.convenioEscala.updateMany({ where: { idcategoria: cat.idcategoria }, data: { basico: "1000000" } });

    // --- Reapertura y recálculo -------------------------------------------------------------------------------------------------------------------------------------
    check((await cl.req("POST", `/liquidaciones/${LQ}/reabrir`, { empresa: A1, body: { motivo: "Cambió el aporte" } })).status === 403, "El liquidador no tiene permiso para reabrir");
    check((await ca.req("POST", `/liquidaciones/${LQ}/reabrir`, { empresa: A1, body: { motivo: "x" } })).status === 400, "Reabrir sin un motivo real da 400");
    check((await ca.req("POST", `/liquidaciones/${LQ}/reabrir`, { empresa: A1, body: { motivo: "Cambió el aporte" } })).status === 204, "El admin reabre con motivo");
    const reap = await prisma.liquidacionReapertura.findMany({ where: { idliquidacion: BigInt(LQ) } });
    const snapAnt = reap[0]?.snapshotAnterior as any;
    check(reap.length === 1 && reap[0].motivo === "Cambió el aporte" && snapAnt.hashReglas === hash1 && snapAnt.legajos.find((x: any) => x.nrolegajo === 1).neto === "1114499.5" && snapAnt.legajos.find((x: any) => x.nrolegajo === 1).recibo === 1, "Queda guardado lo que estaba cerrado (neto, hash y número de recibo)");
    check((await prisma.recibo.findMany({ where: { idempresa: A1 } })).every((r) => r.estado === "ANULADO"), "Los recibos quedan anulados mientras está reabierta");
    check((await prisma.registroActividad.count({ where: { idempresa: A1, accion: "REAPERTURA", modulo: "Liquidaciones" } })) === 1, "La reapertura queda auditada");
    check((await cl.req("GET", `/liquidaciones/${LQ}`, { empresa: A1 })).json.estado === "REABIERTA", "Estado REABIERTA");
    check((await fetchPdf(ca, base, pdfUrl(l1.idliquidacionlegajo), A1)).status === 409, "Reabierta, ya no se emite el recibo (409)");

    const recalc = await cl.req("POST", `/liquidaciones/${LQ}/calcular`, { empresa: A1 });
    check(recalc.status === 200 && igual(recalc.json.netoTotal, "3006799.50"), "Se recalcula con el aporte nuevo (6 %): neto total 3.006.799,50", String(recalc.json.netoTotal));
    const lista2 = (await cl.req("GET", `/liquidaciones/${LQ}/legajos`, { empresa: A1 })).json.items as any[];
    const m1 = lista2.find((x) => x.nrolegajo === 1);
    check(m1.idliquidacionlegajo === l1.idliquidacionlegajo && igual(m1.neto, "1103399.50"), "El legajo conserva su fila (y su recibo) y su neto cambia a 1.103.399,50");
    const hash2 = (await cl.req("GET", `/liquidaciones/${LQ}/snapshot`, { empresa: A1 })).json.hashReglas;
    check(hash2 !== hash1, "Cambió el hash de las reglas");
    const cierre2 = await cl.req("POST", `/liquidaciones/${LQ}/cerrar`, { empresa: A1, body: { omitirConError: true } });
    check(cierre2.status === 200 && cierre2.json.recibosNuevos === 0 && cierre2.json.recibosReemitidos === 3, "Se vuelve a cerrar: 3 recibos reemitidos y ninguno nuevo", JSON.stringify(cierre2.json));
    const recibos2 = await prisma.recibo.findMany({ where: { idempresa: A1 }, include: { liquidacionLegajo: { select: { nrolegajo: true } } }, orderBy: { numero: "asc" } });
    check(JSON.stringify(recibos2.map((r) => [r.numero, r.liquidacionLegajo.nrolegajo, r.estado])) === '[[1,1,"GENERADO"],[2,2,"GENERADO"],[3,3,"GENERADO"]]', "Los recibos conservan sus números y vuelven a GENERADO");
    check((await fetchPdf(ca, base, pdfUrl(l1.idliquidacionlegajo), A1)).status === 200, "Se vuelve a emitir el recibo");
    check((await prisma.registroActividad.count({ where: { idempresa: A1, accion: "CIERRE", modulo: "Liquidaciones" } })) === 2, "Los dos cierres quedaron auditados");
    const auditoriaTexto = JSON.stringify(await prisma.registroActividad.findMany({ where: { idempresa: A1, modulo: { in: ["Liquidaciones", "Recibos"] } }, select: { cambios: true, entidadNombre: true } }));
    check(!auditoriaTexto.includes("1114499") && !auditoriaTexto.includes("1103399") && !auditoriaTexto.includes("3036499"), "La auditoría de liquidaciones no contiene importes");

    // --- Excel ----------------------------------------------------------------------------------------------------------------------------------------------------------------
    check((await co.req("GET", `/liquidaciones/${LQ}/exportar.xlsx`, { empresa: A1 })).status === 403, "El operador no exporta");
    const xl = await fetchBin(ca, base, `/liquidaciones/${LQ}/exportar.xlsx`, A1);
    check(xl.status === 200 && /spreadsheetml/.test(xl.tipo) && /no-store/.test(xl.cache), "La exportación a Excel se descarga sin caché");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xl.buffer as unknown as ExcelJS.Buffer);
    const wsL = wb.getWorksheet("Legajos")!;
    let suma = new Decimal(0);
    wsL.eachRow((row, i) => { if (i > 1 && row.getCell(4).value === "CALCULADO") suma = suma.plus(String(row.getCell(8).value)); });
    check(wb.worksheets.map((w) => w.name).join("|") === "Legajos|Conceptos|Centros de costo" && suma.eq("3006799.5"), "El Excel tiene 3 hojas y el neto de los legajos suma 3.006.799,50", suma.toFixed());

    // --- Anular ----------------------------------------------------------------------------------------------------------------------------------------------------------------
    const per2 = (await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 11 } })).json.idperiodo as string;
    const lq2 = await cl.req("POST", "/liquidaciones", { empresa: A1, body: { idperiodo: per2, tipo: "ORDINARIA" } });
    check(lq2.status === 201, "Se crea la liquidación de noviembre");
    check((await cl.req("POST", `/liquidaciones/${lq2.json.idliquidacion}/anular`, { empresa: A1, body: { motivo: "Prueba de anulación" } })).status === 403, "El liquidador no anula");
    check((await ca.req("POST", `/liquidaciones/${lq2.json.idliquidacion}/anular`, { empresa: A1, body: { motivo: "" } })).status === 400, "Anular sin motivo da 400");
    check((await ca.req("POST", `/liquidaciones/${lq2.json.idliquidacion}/anular`, { empresa: A1, body: { motivo: "Prueba de anulación" } })).status === 204, "El admin anula con motivo");
    check((await cl.req("POST", `/liquidaciones/${lq2.json.idliquidacion}/calcular`, { empresa: A1 })).status === 409, "Una anulada no se calcula");
    const lq3 = await cl.req("POST", "/liquidaciones", { empresa: A1, body: { idperiodo: per2, tipo: "ORDINARIA" } });
    check(lq3.status === 201 && lq3.json.nro === 2, "Anulada la primera se puede hacer otra (nº 2)");

    // --- Aislamiento --------------------------------------------------------------------------------------------------------------------------------------------------------------
    check((await cb.req("GET", "/liquidaciones", { empresa: B1 })).json.length === 0, "El listado de B1 está vacío");
    const ajeno = async (m: string, r: string, b?: object) => (await cb.req(m, r, { empresa: B1, body: b })).status;
    const rutas: Array<[string, string, object?]> = [
      ["GET", `/liquidaciones/${LQ}`], ["GET", `/liquidaciones/${LQ}/snapshot`], ["GET", `/liquidaciones/${LQ}/legajos`], ["GET", `/liquidaciones/${LQ}/legajos/${l1.idliquidacionlegajo}`],
      ["GET", `/liquidaciones/${LQ}/comparacion`], ["POST", `/liquidaciones/${LQ}/calcular`], ["POST", `/liquidaciones/${LQ}/cerrar`, {}], ["POST", `/liquidaciones/${LQ}/reabrir`, { motivo: "intento ajeno" }],
      ["POST", `/liquidaciones/${LQ}/anular`, { motivo: "intento ajeno" }], ["GET", `/liquidaciones/${LQ}/resumen`], ["GET", `/liquidaciones/${LQ}/exportar.xlsx`], ["GET", `/liquidaciones/${LQ}/recibos.pdf`],
    ];
    const codigos = [];
    for (const [m, r, b] of rutas) codigos.push(await ajeno(m, r, b));
    check(codigos.filter((c) => c === 404).length >= 10, "Todas las rutas de una liquidación ajena dan 404 (las de reportes, 403 si B1 no tiene el módulo)", codigos.join(","));
    check((await cb.req("POST", "/liquidaciones", { empresa: B1, body: { idperiodo: per, tipo: "ORDINARIA" } })).status === 404, "No se puede liquidar un período de otra empresa");

    // --- Equipo de Vetria: los dos recorridos de la liquidación ---------------------------------------------------------------------------------
    // AUTOGESTION (A1 lo es por defecto): la empresa liquida y el equipo mira. TERCERIZADA: liquida el equipo.
    const mq = await altaMiembro(su, "eq", { modulos: ["LIQUIDACION", "PRESENTISMO", "REPORTES"], cartera: { grupos: [], empresas: [A1] } });
    check(mq.status === 201, "Alta de un miembro del equipo con A1 en su cartera y los módulos de liquidación");
    const cq = await e.login(mq.email);
    const verEq = async (ruta: string) => (await cq.req("GET", ruta, { empresa: A1 })).status;
    check((await verEq("/liquidaciones")) === 200 && (await verEq(`/liquidaciones/${LQ}`)) === 200 && (await verEq(`/liquidaciones/${LQ}/legajos`)) === 200 && (await verEq(`/liquidaciones/${LQ}/resumen`)) === 200, "AUTOGESTION: el equipo MIRA las liquidaciones del cliente (lista, cabecera, legajos, resumen)");
    const bloqueos = [
      ["POST", "/liquidaciones", { idperiodo: per, tipo: "ORDINARIA" }], ["POST", `/liquidaciones/${LQ}/calcular`, undefined], ["POST", `/liquidaciones/${LQ}/cerrar`, {}],
      ["POST", `/liquidaciones/${LQ}/anular`, { motivo: "equipo" }], ["POST", "/periodos", { anio: 2027, mes: 1 }],
      ["GET", `/liquidaciones/${LQ}/legajos/${l1.idliquidacionlegajo}/recibo.pdf`, undefined], ["GET", `/liquidaciones/${LQ}/recibos.pdf`, undefined], ["GET", `/liquidaciones/${LQ}/exportar.xlsx`, undefined],
    ] as const;
    const codBloq: number[] = [];
    for (const [m, r, b] of bloqueos) codBloq.push((await cq.req(m, r, { empresa: A1, body: b })).status);
    check(codBloq.every((c) => c === 403), "AUTOGESTION: el equipo no calcula, cierra, anula, abre períodos ni baja recibos o planillas (403)", codBloq.join(","));
    const a1e = (await su.req("GET", `/empresas/${A1}`)).json;
    const modalidadA1 = (m: string) => su.req("PUT", `/empresas/${A1}`, { body: { idgrupo: e!.grupoA, nmempresa: a1e.nmempresa, razonSocial: a1e.razonSocial, cuit: a1e.cuit, modalidad: m } });
    check((await modalidadA1("TERCERIZADA")).status === 200, "Se pasa A1 a TERCERIZADA");
    const perEq = await cq.req("POST", "/periodos", { empresa: A1, body: { anio: 2027, mes: 1 } });
    check(perEq.status === 201, "TERCERIZADA: el equipo abre el período", `HTTP ${perEq.status}`);
    const lqEq = await cq.req("POST", "/liquidaciones", { empresa: A1, body: { idperiodo: perEq.json.idperiodo, tipo: "ORDINARIA" } });
    check(lqEq.status === 201 && lqEq.json.estado === "PRELIQUIDADA", "TERCERIZADA: el equipo crea la liquidación", `HTTP ${lqEq.status}`);
    const calcEq = await cq.req("POST", `/liquidaciones/${lqEq.json.idliquidacion}/calcular`, { empresa: A1 });
    check(calcEq.status === 200, "TERCERIZADA: el equipo la calcula", `HTTP ${calcEq.status} ${JSON.stringify(calcEq.json).slice(0, 120)}`);
    check((await cq.req("POST", `/liquidaciones/${lqEq.json.idliquidacion}/cerrar`, { empresa: A1, body: {} })).status !== 403, "TERCERIZADA: y tiene permiso para cerrarla");
    check((await cq.req("GET", `/liquidaciones/${LQ}/recibos.pdf`, { empresa: A1 })).status !== 403, "TERCERIZADA: los recibos del cliente le corresponden");
    check((await modalidadA1("AUTOGESTION")).status === 200 && (await cq.req("POST", "/liquidaciones", { empresa: A1, body: { idperiodo: perEq.json.idperiodo, tipo: "ORDINARIA" } })).status === 403, "Al volver a AUTOGESTION el equipo deja de poder liquidar");
    check((await cq.req("GET", "/liquidaciones", { empresa: B1 })).status === 403, "El equipo no entra a B1 (fuera de su cartera)");
  } finally {
    mostrar();
    await limpiar(e);
  }
}

async function fetchBin(c: { req: unknown } & object, base: string, ruta: string, empresa: number) {
  // El cliente de pruebas parsea JSON: para binarios se reutiliza su sesión con un fetch directo.
  const cookies = (c as any).cookies as Map<string, string>;
  const csrf = (c as any).csrf as string;
  const res = await fetch(`${base}${ruta}`, { headers: { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), "x-csrf-token": csrf, "x-empresa-id": String(empresa) } });
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buffer, tipo: res.headers.get("content-type") ?? "", cache: res.headers.get("cache-control") ?? "", disposicion: res.headers.get("content-disposition") ?? "" };
}

async function fetchPdf(c: object, base: string, ruta: string, empresa: number) {
  const r = await fetchBin(c as any, base, ruta, empresa);
  const texto = r.buffer.toString("latin1");
  return { ...r, cabecera: texto.slice(0, 5), paginas: (texto.match(/\/Type \/Page\b/g) ?? []).length };
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
