// Prueba de punta a punta de la ADMINISTRACIÓN DE CONVENIOS Y REGLAS con login real: quién
// puede escribir lo global y lo propio, vigencias que cierran el tramo anterior, fórmulas
// rechazadas al guardar, aislamiento entre empresas, auditoría y, al final, una liquidación
// calculada con las reglas cargadas SOLO por la API. Borra todo lo que crea.
// Uso: npm run db:convenios
//
// Todos los valores (escalas, porcentajes, conceptos) son inventados para la prueba.

import { prisma } from "../src/services/prisma";
import { Decimal } from "../src/motor";
import { check, crearEntorno, cuitPrueba, idsConvenios, limpiar, limpiezasExtra, mostrar, sufijo, type Entorno } from "./harness-http";

const igual = (a: unknown, b: string) => a !== null && a !== undefined && new Decimal(String(a)).eq(new Decimal(b));
const dia = (s: unknown) => String(s).slice(0, 10);

async function main() {
  let e: Entorno | undefined;
  const clAporte = `e2e.${sufijo}.aporte`;
  const clTexto = `e2e.${sufijo}.texto`;
  // Códigos propios de esta corrida, para no chocar con conceptos ya cargados.
  const pref = String(Date.now() % 100000).padStart(5, "0");
  const COD = { basico: `${pref}1`, antig: `${pref}2`, aporte: `${pref}5`, propio: `${pref}7`, otro: `${pref}8` };
  try {
    e = await crearEntorno();
    const { su, A1, B1 } = e;
    limpiezasExtra.push(async () => {
      const ids = (await prisma.concepto.findMany({ where: { nmconcepto: { startsWith: `__e2e ${sufijo}` } }, select: { idconcepto: true } })).map((c) => c.idconcepto);
      const convs = idsConvenios.length ? idsConvenios : [0];
      await prisma.convenioConcepto.deleteMany({ where: { OR: [{ idconcepto: { in: ids } }, { idconvenio: { in: convs } }] } });
      await prisma.conceptoVersion.deleteMany({ where: { idconcepto: { in: ids } } });
      await prisma.concepto.deleteMany({ where: { idconcepto: { in: ids } } });
      await prisma.convenioEscala.deleteMany({ where: { categoria: { idconvenio: { in: convs } } } });
      await prisma.parametroLegal.deleteMany({ where: { clave: { in: [clAporte, clTexto] } } });
    });

    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const liqA = await e.alta(su, A1, "liqA", e.rol(A1, "Liquidador"));
    check([adminA, adminB, liqA].every((u) => u.status === 201), "Alta de admin A, admin B y liquidador");
    const ca = await e.login(adminA.email);
    const cb = await e.login(adminB.email);
    const cl = await e.login(liqA.email);
    const S = { empresa: A1 };

    // --- Convenios y categorías -----------------------------------------------------------------------
    const convBody = { codigo: `E2E-${sufijo}`, nmconvenio: "__e2e convenio API" };
    check((await ca.req("POST", "/convenios", { ...S, body: convBody })).status === 403, "El admin de una empresa NO crea convenios (global)");
    const conv = await su.req("POST", "/convenios", { ...S, body: convBody });
    check(conv.status === 201, "El superadmin crea el convenio", JSON.stringify(conv.json));
    const CV = conv.json.idconvenio as number;
    idsConvenios.push(CV);
    check((await su.req("POST", "/convenios", { ...S, body: convBody })).status === 409, "Código de convenio repetido: 409");
    const cat = await su.req("POST", `/convenios/${CV}/categorias`, { ...S, body: { codigo: "C1", nmcategoria: "Categoría 1" } });
    check(cat.status === 201, "Se crea la categoría");
    const CAT = cat.json.idcategoria as number;
    check((await ca.req("PUT", `/convenios/${CV}/categorias/${CAT}`, { ...S, body: { codigo: "C1", nmcategoria: "x" } })).status === 403, "El admin de empresa no edita categorías");

    // --- Escalas: el tramo nuevo cierra al anterior ----------------------------------------------------
    const urlEsc = `/convenios/${CV}/categorias/${CAT}/escalas`;
    const e1 = await su.req("POST", urlEsc, { ...S, body: { vigenteDesde: "2026-01-01", basico: "900000", valores: [{ clave: "valor_viatico", tipoValor: "IMPORTE", valor: "4000" }] } });
    const e2 = await su.req("POST", urlEsc, { ...S, body: { vigenteDesde: "2026-09-01", basico: "1000000.00", origen: "Acuerdo de prueba", valores: [{ clave: "valor_viatico", tipoValor: "IMPORTE", valor: "5000" }] } });
    check(e1.status === 201 && e2.status === 201, "Se cargan dos tramos de escala", JSON.stringify(e2.json));
    const escalas = (await ca.req("GET", urlEsc, S)).json as any[];
    check(escalas.length === 2 && dia(escalas[1].vigenteHasta) === "2026-08-31" && escalas[0].vigenteHasta === null, "El primer tramo quedó cerrado el día anterior");
    check((await su.req("POST", urlEsc, { ...S, body: { vigenteDesde: "2026-05-01", basico: "1" } })).status === 409, "Un tramo que pisaría a uno posterior da 409");
    check((await su.req("PUT", `${urlEsc}/${e1.json.idescala}`, { ...S, body: { basico: "900000", vigenteHasta: "2026-12-31" } })).status === 409, "Estirar un tramo sobre el siguiente da 409 (EXCLUDE de la base)");
    check((await su.req("POST", urlEsc, { ...S, body: { vigenteDesde: "2027-01-01", basico: "-5" } })).status === 400, "Un básico negativo da 400");
    const det = (await ca.req("GET", `/convenios/${CV}?fecha=2026-10-31`, S)).json;
    check(igual(det.categorias[0].escalaVigente?.basico, "1000000"), "El detalle trae la escala vigente a la fecha pedida");

    // --- Parámetros legales ------------------------------------------------------------------------------
    const legal = { clave: clAporte, tipoValor: "PORCENTAJE", valorNumerico: "0.04", vigenteDesde: "2026-01-01" };
    check((await ca.req("POST", "/parametros-legales", { ...S, body: legal })).status === 403, "El admin de empresa no crea parámetros legales");
    const p1 = await su.req("POST", "/parametros-legales", { ...S, body: legal });
    const p2 = await su.req("POST", "/parametros-legales", { ...S, body: { ...legal, valorNumerico: "0.05", vigenteDesde: "2026-07-01" } });
    check(p1.status === 201 && p2.status === 201, "Se cargan dos tramos del parámetro");
    const params = (await cl.req("GET", `/parametros-legales?clave=${clAporte}`, S)).json as any[];
    check(params.length === 2 && dia(params[1].vigenteHasta) === "2026-06-30", "El liquidador los ve y el primero quedó cerrado");
    check(((await cl.req("GET", `/parametros-legales?clave=${clAporte}&fecha=2026-03-15`, S)).json as any[]).length === 1, "El filtro por fecha devuelve solo el vigente");
    check((await su.req("POST", "/parametros-legales", { ...S, body: { clave: clTexto, tipoValor: "TEXTO", vigenteDesde: "2026-01-01" } })).status === 400, "TEXTO sin valorTexto da 400");

    // --- Conceptos globales -----------------------------------------------------------------------------------
    const version = (formula: string, extra: object = {}) => ({ vigenteDesde: "2026-01-01", descripcion: "Prueba", tipo: "REMUNERATIVO", formula, ordenCalculo: 10, bases: [{ base: "JUBILACION" }], ...extra });
    const nuevo = (codigo: string, alcance: string, v: object, extra: object = {}) => ({ alcance, codigo, nmconcepto: `__e2e ${sufijo} ${codigo}`, version: v, ...(alcance === "CONVENIO" ? { idconvenio: CV } : {}), ...extra });
    check((await ca.req("POST", "/conceptos", { ...S, body: nuevo(COD.basico, "CONVENIO", version("basico_escala")) })).status === 403, "El admin de empresa no crea conceptos de convenio");
    check((await ca.req("POST", "/conceptos", { ...S, body: nuevo(COD.basico, "SISTEMA", version("1")) })).status === 403, "Ni de sistema");
    const mala = await su.req("POST", "/conceptos", { ...S, body: nuevo(COD.basico, "CONVENIO", version("basico_escala +")) });
    check(mala.status === 400 && /formula/.test(mala.json.error), "Una fórmula con error de sintaxis no se guarda (400)", mala.json?.error);
    const basico = await su.req("POST", "/conceptos", { ...S, body: nuevo(COD.basico, "CONVENIO", version("basico_escala")) });
    check(basico.status === 201 && basico.json.versiones.length === 1 && basico.json.versiones[0].bases[0].base === "JUBILACION", "Se crea el básico con su versión y sus bases", JSON.stringify(basico.json));
    const BASICO = basico.json.idconcepto as string;
    check((await su.req("POST", "/conceptos", { ...S, body: nuevo(COD.basico, "SISTEMA", version("1")) })).status === 409, "El mismo código en otro alcance que convive da 409");
    const antig = await su.req("POST", "/conceptos", { ...S, body: nuevo(COD.antig, "CONVENIO", version(`c${COD.basico} * param.porcentaje * anios_antiguedad`, { ordenCalculo: 20, dependencias: [BASICO] })) });
    check(antig.status === 201 && antig.json.versiones[0].dependencias[0]?.codigo === COD.basico && antig.json.advertencias.some((a: string) => a.includes("param.porcentaje")), "Antigüedad con dependencia y aviso del parámetro a cargar", JSON.stringify(antig.json.advertencias));
    const ANTIG = antig.json.idconcepto as string;
    const aporte = await su.req("POST", "/conceptos", { ...S, body: nuevo(COD.aporte, "SISTEMA", version(`base.JUBILACION * legal.${clAporte}`, { tipo: "APORTE", ordenCalculo: 500, bases: [] })) });
    check(aporte.status === 201, "Se crea el aporte de sistema", JSON.stringify(aporte.json));
    const APORTE = aporte.json.idconcepto as string;
    const prueba = (await ca.req("POST", "/conceptos/validar-formula", { ...S, body: { formula: "c000000 * 2", condicion: "1 + 1" } })).json;
    check(prueba.valida === false && prueba.errores.length === 2, "validar-formula informa los errores sin guardar", JSON.stringify(prueba.errores));
    const ayuda = (await cl.req("GET", "/conceptos/ayuda-formulas", S)).json;
    check(ayuda.bases.length === 8 && ayuda.funciones.some((f: any) => f.nombre === "tope"), "ayuda-formulas lista bases y funciones");

    // --- Versiones --------------------------------------------------------------------------------------------------
    const urlVer = `/conceptos/${BASICO}/versiones`;
    check((await ca.req("POST", urlVer, { ...S, body: version("1", { vigenteDesde: "2026-06-01" }) })).status === 403, "El admin de empresa no versiona un concepto global");
    const v2 = await su.req("POST", urlVer, { ...S, body: version("basico_escala", { vigenteDesde: "2026-06-01", descripcion: "Sueldo básico" }) });
    check(v2.status === 201, "Se abre una versión nueva", JSON.stringify(v2.json));
    const detB = (await ca.req("GET", `/conceptos/${BASICO}`, S)).json;
    check(detB.versiones.length === 2 && dia(detB.versiones[1].vigenteHasta) === "2026-05-31", "La versión anterior quedó cerrada");
    const edit = await su.req("PUT", `${urlVer}/${v2.json.idconceptoversion}`, { ...S, body: { descripcion: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala", ordenCalculo: 10, bases: [{ base: "JUBILACION", signo: 1 }, { base: "CONTRIBUCIONES" }] } });
    check(edit.status === 200 && edit.json.bases.length === 2, "Se corrige una versión (reemplaza las bases)", JSON.stringify(edit.json));

    // --- Conceptos del convenio con parámetros ------------------------------------------------------------------------------
    const urlCC = `/convenios/${CV}/conceptos`;
    const cc = { idconcepto: ANTIG, vigenteDesde: "2026-01-01", parametros: [{ clave: "porcentaje", tipoValor: "PORCENTAJE", valorNumerico: "0.01" }] };
    check((await ca.req("POST", urlCC, { ...S, body: cc })).status === 403, "El admin de empresa no toca los conceptos del convenio");
    const ccA = await su.req("POST", urlCC, { ...S, body: cc });
    const ccB = await su.req("POST", urlCC, { ...S, body: { idconcepto: APORTE, vigenteDesde: "2026-01-01" } });
    check(ccA.status === 201 && ccB.status === 201, "Se agregan antigüedad (con parámetro) y aporte al convenio", JSON.stringify(ccA.json));
    check((await su.req("DELETE", `/conceptos/${BASICO}`, S)).status === 409, "No se borra un concepto que otra fórmula usa (409)");
    check((await su.req("DELETE", `/conceptos/${ANTIG}`, S)).status === 409, "Ni uno vigente en un convenio (409)");

    // --- Conceptos propios de la empresa --------------------------------------------------------------------------------------------
    const propio = await ca.req("POST", "/conceptos", { ...S, body: nuevo(COD.propio, "EMPRESA", version("param.importe_fijo", { tipo: "NO_REMUNERATIVO", ordenCalculo: 100, bases: [] })) });
    check(propio.status === 201 && propio.json.idempresa === A1, "El admin crea un concepto propio de su empresa", JSON.stringify(propio.json));
    const PROPIO = propio.json.idconcepto as string;
    check((await cl.req("POST", "/conceptos", { ...S, body: nuevo(COD.otro, "EMPRESA", version("1")) })).status === 403, "El liquidador (solo ver) no crea conceptos");
    check((await cb.req("GET", `/conceptos/${PROPIO}`, { empresa: B1 })).status === 404, "La otra empresa no lo ve (404)");
    check((await cb.req("PUT", `/conceptos/${PROPIO}`, { empresa: B1, body: { nmconcepto: "hackeado" } })).status === 404, "Ni lo edita (404)");
    check((await cb.req("POST", `/conceptos/${PROPIO}/sobrescrituras`, { empresa: B1, body: { vigenteDesde: "2026-01-01" } })).status === 404, "Ni lo sobrescribe (404)");
    check(!((await cb.req("GET", "/conceptos", { empresa: B1 })).json as any[]).some((c) => c.idconcepto === PROPIO), "No aparece en su listado");
    const deB = await cb.req("POST", "/conceptos", { empresa: B1, body: nuevo(COD.propio, "EMPRESA", version("1")) });
    check(deB.status === 201, "La otra empresa puede usar el mismo código para el suyo", JSON.stringify(deB.json));

    // --- Sobrescrituras ------------------------------------------------------------------------------------------------------------------------
    const urlS = `/conceptos/${PROPIO}/sobrescrituras`;
    const s1 = await ca.req("POST", urlS, { ...S, body: { vigenteDesde: "2026-01-01", parametros: [{ clave: "importe_fijo", tipoValor: "IMPORTE", valorNumerico: "1000" }] } });
    const s2 = await ca.req("POST", urlS, { ...S, body: { vigenteDesde: "2026-04-01", parametros: [{ clave: "importe_fijo", tipoValor: "IMPORTE", valorNumerico: "2500" }] } });
    check(s1.status === 201 && s2.status === 201, "Parámetros del concepto propio en dos tramos", JSON.stringify(s2.json));
    const detP = (await ca.req("GET", `/conceptos/${PROPIO}`, S)).json;
    check(detP.sobrescrituras.length === 2 && dia(detP.sobrescrituras[1].vigenteHasta) === "2026-03-31", "El tramo anterior de la sobrescritura quedó cerrado");
    const sg = await ca.req("POST", `/conceptos/${ANTIG}/sobrescrituras`, { ...S, body: { vigenteDesde: "2026-01-01", descripcion: "Antigüedad de la empresa", parametros: [{ clave: "porcentaje", tipoValor: "PORCENTAJE", valorNumerico: "0.02" }] } });
    check(sg.status === 201, "La empresa sobrescribe el parámetro de un concepto global", JSON.stringify(sg.json));
    check((await ca.req("POST", `/conceptos/${APORTE}/sobrescrituras`, { ...S, body: { vigenteDesde: "2026-01-01", formula: "nada * 2" } })).status === 400, "Una fórmula inválida en una sobrescritura da 400");
    check((await cb.req("GET", `/conceptos/${ANTIG}`, { empresa: B1 })).json.sobrescrituras.length === 0, "La sobrescritura de A no la ve B ni la afecta");

    // --- Liquidación calculada con lo cargado por la API --------------------------------------------------------------------------------------------
    for (const m of ["LIQUIDACION", "PRESENTISMO"]) await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: m, idgrupo: e.grupoA, activo: true } });
    const alta = await ca.req("POST", "/legajos", {
      ...S,
      body: {
        persona: { apellido: "Reglas", nombre: "Prueba", nroDocumento: "50000090", cuil: cuitPrueba((Date.now() % 9000000) + 90, "20") },
        legajo: { fechaIngreso: "2016-03-01" },
        condicion: { vigenteDesde: "2026-01-01", idconvenio: CV, idcategoria: CAT },
      },
    });
    check(alta.status === 201, "Legajo en el convenio creado por la API", JSON.stringify(alta.json));
    const per = (await ca.req("POST", "/periodos", { ...S, body: { anio: 2026, mes: 10 } })).json.idperiodo as string;
    const lq = await ca.req("POST", "/liquidaciones", { ...S, body: { idperiodo: per, tipo: "ORDINARIA" } });
    const calc = await ca.req("POST", `/liquidaciones/${lq.json.idliquidacion}/calcular`, S);
    // 1.000.000 de básico + 10 años x 2 % = 200.000; aporte 5 % de 1.200.000 = 60.000; adicional propio 2.500.
    check(calc.status === 200 && igual(calc.json.netoTotal, "1142500"), "El neto sale de las reglas vigentes (1.142.500)", JSON.stringify(calc.json));

    // Un concepto desactivado que está en el convenio se saltea: la liquidación sigue calculando.
    check((await su.req("PUT", `/conceptos/${APORTE}`, { ...S, body: { nmconcepto: `__e2e ${sufijo} ${COD.aporte}`, activo: false } })).status === 200, "El superadmin desactiva un concepto del convenio");
    const calc2 = await ca.req("POST", `/liquidaciones/${lq.json.idliquidacion}/calcular`, S);
    check(calc2.status === 200 && calc2.json.legajos.CALCULADO === 1 && igual(calc2.json.netoTotal, "1202500"), "Sin el aporte el neto es 1.202.500 y no hay error", JSON.stringify(calc2.json));

    // --- Bajas ----------------------------------------------------------------------------------------------------------------------------------------------
    check((await su.req("DELETE", `/convenios/${CV}`, S)).status === 409, "No se borra un convenio con legajos (409)");
    check((await su.req("DELETE", `/convenios/${CV}/categorias/${CAT}`, S)).status === 409, "Ni su categoría en uso (409)");
    check((await su.req("DELETE", `${urlCC}/${ccB.json.idconvenioconcepto}`, S)).status === 204, "Se quita un concepto del convenio");
    check((await su.req("DELETE", `/conceptos/${APORTE}`, S)).status === 204, "Y después se puede dar de baja el concepto");
    check((await su.req("GET", `/conceptos/${APORTE}`, S)).status === 404, "El concepto dado de baja ya no se encuentra");
    check((await ca.req("DELETE", `${urlS}/${s2.json.idempresaconcepto}`, S)).status === 204, "La empresa borra su sobrescritura");
    check((await su.req("DELETE", `/parametros-legales/${p2.json.idparametro}`, S)).status === 204, "Se da de baja un tramo de parámetro");
    check((await su.req("DELETE", `${urlEsc}/${e1.json.idescala}`, S)).status === 204, "Se da de baja un tramo de escala");

    // --- Auditoría ------------------------------------------------------------------------------------------------------------------------------------------------
    const idSuper = (await prisma.usuario.findFirstOrThrow({ where: { email: `e2e.super.${sufijo}@vetria-test.invalid` } })).idusuario;
    const globales = await prisma.registroActividad.groupBy({ by: ["modulo"], where: { idusuarioActor: idSuper, idempresa: null, modulo: { in: ["Convenios", "Conceptos", "Parametros"] } }, _count: true });
    check(globales.length === 3, "Los cambios globales quedan en auditoría sin empresa (3 módulos)", JSON.stringify(globales));
    const propias = await prisma.registroActividad.count({ where: { idempresa: A1, modulo: "Conceptos", idusuarioActor: adminA.idusuario } });
    check(propias === 5, "Los cambios de la empresa quedan con su empresa (1 concepto + 3 sobrescrituras + 1 baja)", String(propias));
  } catch (err) {
    check(false, "La prueba se cortó con una excepción", (err as Error).stack);
  } finally {
    await limpiar(e);
    mostrar();
  }
}

main();
