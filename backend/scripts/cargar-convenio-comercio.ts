// Carga REAL (no demo) del convenio de Empleados de Comercio (CCT 130/75) en el catálogo global:
// sindicato FAECyS, convenio, categorías por rama, escala de diciembre 2026, conceptos con sus
// fórmulas, adicionales y topes del Art. 245 LCT. Idempotente: compara con lo que ya hay y solo
// crea o corrige lo que falta o difiere.
//
// Reutiliza los servicios del backend (validaciones y auditoría), con el superadmin real como actor.
//
// Uso (desde backend/):
//   npx ts-node scripts/cargar-convenio-comercio.ts            # en seco: muestra el plan, no escribe
//   npx ts-node scripts/cargar-convenio-comercio.ts --aplicar  # escribe en la base
//
// FUENTE DE LOS VALORES: ignacioonline.com.ar (sitio de terceros, NO oficial), acuerdo FAECyS y CAC
// de octubre 2026. Verificar contra la escala oficial publicada antes de liquidar con ella.

import { prisma } from "../src/services/prisma";
import * as convenios from "../src/services/convenios.service";
import { crearEnCatalogoGeneral, editarEnCatalogoGeneral } from "../src/services/catalogosGenerales.service";
import {
  APLICAR, DESDE, DESDE_TXT, vista, igualNum, Reporte, iniciar, validarDefiniciones, sincronizarConceptos, sincronizarParametrosLegales,
  type Param, type DefConcepto,
} from "./carga-comun";

const FUENTE =
  "CCT 130/75 Empleados de Comercio, escala diciembre 2026, acuerdo FAECyS y CAC de octubre 2026 (jornada completa de 48 hs semanales); " +
  "cargada por Vetria según la planilla de la escala vigente (fuente de consulta: ignacioonline.com.ar).";

// ---------------------------------------------------------------------------
// Datos informados por el dueño
// ---------------------------------------------------------------------------

const SINDICATO = { nmsindicato: "Federación Argentina de Empleados de Comercio y Servicios", codigo: "FAECYS", sigla: "FAECyS" }; // código a confirmar
const CODIGOS_CONVENIO = ["130-75", "CCT-130-75"]; // si ya existe uno, se reutiliza y se conserva su código
const CONVENIO = { codigo: "130-75", nmconvenio: "Empleados de Comercio (CCT 130/75)", rubro: "Comercio" };
const NR_INCREMENTO = 80000;
const NR_RECOMPOSICION = 20000;

// [código de rama, nombre de rama, [letra, básico, total bruto informado][]]
const RAMAS: [string, string, [string, number, number][]][] = [
  ["MAE", "Maestranza", [["A", 1278222, 1378222], ["B", 1281807, 1381807], ["C", 1294369, 1394369]]],
  ["ADM", "Administrativo", [["A", 1291680, 1391680], ["B", 1297068, 1397068], ["C", 1302449, 1402449], ["D", 1318603, 1418603], ["E", 1332061, 1432061], ["F", 1351804, 1451804]]],
  ["CAJ", "Cajeros", [["A", 1296165, 1396165], ["B", 1302449, 1402449], ["C", 1310526, 1410526]]],
  ["AUX", "Personal Auxiliar", [["A", 1296165, 1396165], ["B", 1305139, 1405139], ["C", 1334754, 1434754]]],
  ["AES", "Auxiliar Especializado", [["A", 1306938, 1406938], ["B", 1323088, 1423088]]],
  ["VEN", "Vendedores", [["A", 1296165, 1396165], ["B", 1323091, 1423091], ["C", 1332061, 1432061], ["D", 1351804, 1451804]]],
];

// Control de transcripción: básico + las dos sumas NR tiene que dar el total bruto informado.
for (const [, rama, cats] of RAMAS) for (const [letra, basico, total] of cats) {
  if (basico + NR_INCREMENTO + NR_RECOMPOSICION !== total) throw new Error(`Datos inconsistentes: ${rama} ${letra}: ${basico} + NR no da ${total}`);
}

const BASES_REMUNERATIVAS = ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"];
// Las sumas no remunerativas integran SOLO estas bases (recibo de referencia): no jubilación ni INSSJP.
const BASES_NR = ["OBRA_SOCIAL", "SINDICAL", "ART"];
const jornadaParam: Param = { clave: "jornada_completa_hs", tipoValor: "CANTIDAD", valorNumerico: "48" };
const diasBaseParam: Param = { clave: "dias_base", tipoValor: "CANTIDAD", valorNumerico: "30" }; // el mes de Comercio vale 30 días
// Proporción de jornada (Art. 92 ter LCT) y de días liquidados (base 30, motor.md 7.1), multiplicando ANTES de dividir.
const PRORRATEO = "dias_liquidados * minimo(horas_semanales, param.jornada_completa_hs) / (param.dias_base * param.jornada_completa_hs)";
// Presentismo Art. 40 = 1/12: el divisor es un parámetro entero para que la fracción sea exacta.
const presentismoParam: Param = { clave: "divisor_presentismo", tipoValor: "CANTIDAD", valorNumerico: "12" };
const antiguedadParam: Param = { clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: "0.01" };
const SIN_AUSENCIAS = "ausencias_injustificadas == 0";
const OBS_RECIBO = "Verificado contra el recibo de referencia (Administrativo A, 10 años, diciembre 2026).";
const SEPARADO = "Línea separada como en el recibo; integra solo OBRA_SOCIAL, SINDICAL y ART (no jubilación ni INSSJP).";

export const CONCEPTOS: DefConcepto[] = [
  {
    codigo: "1001", nombre: "Sueldo básico", tipo: "REMUNERATIVO", orden: 10, bases: BASES_REMUNERATIVAS, activo: true,
    formula: `basico_escala * ${PRORRATEO}`,
    parametros: [jornadaParam, diasBaseParam],
    observaciones: "Básico de la escala por categoría para jornada completa de 48 hs; jornada parcial proporcional a las horas pactadas sobre 48 (Art. 92 ter LCT) y mes parcial por días liquidados sobre 30 (dias_liquidados). Requiere horas semanales en la condición del legajo.",
  },
  {
    codigo: "1010", nombre: "Antigüedad", tipo: "REMUNERATIVO", orden: 20, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "c1001 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: "1% por año de antigüedad sobre el básico.",
  },
  {
    codigo: "1020", nombre: "Asistencia y puntualidad (Art. 40)", tipo: "REMUNERATIVO", orden: 30, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "(c1001 + c1010) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `Art. 40 del CCT 130/75: 1/12 (8,33 %) sobre básico + antigüedad, solo sin ausencias injustificadas. ${OBS_RECIBO} La condición de ausencias queda a confirmar con el contador.`,
  },
  // Sumas no remunerativas del acuerdo de abril 2026: cada una con su antigüedad y su presentismo, en el orden del recibo.
  {
    codigo: "1003", nombre: "Recomposición Acuerdo Abril 2026", tipo: "NO_REMUNERATIVO", orden: 51, bases: BASES_NR, activo: true,
    formula: `param.monto * ${PRORRATEO}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_RECOMPOSICION) }, jornadaParam, diasBaseParam],
    observaciones: `Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada y a los días liquidados (base 30). ${SEPARADO}`,
  },
  {
    codigo: "1011", nombre: "Antigüedad s/ Recomposición", tipo: "NO_REMUNERATIVO", orden: 52, bases: BASES_NR, activo: true,
    formula: "c1003 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: `1% por año de antigüedad sobre la Recomposición. ${SEPARADO}`,
  },
  {
    codigo: "1021", nombre: "Presentismo s/ Recomposición", tipo: "NO_REMUNERATIVO", orden: 53, bases: BASES_NR, activo: true,
    formula: "(c1003 + c1011) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `1/12 sobre la Recomposición más su antigüedad (Art. 40). ${SEPARADO}`,
  },
  {
    codigo: "1002", nombre: "Incremento Acuerdo Abril 2026", tipo: "NO_REMUNERATIVO", orden: 54, bases: BASES_NR, activo: true,
    formula: `param.monto * ${PRORRATEO}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_INCREMENTO) }, jornadaParam, diasBaseParam],
    observaciones: `Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada y a los días liquidados (base 30). ${SEPARADO}`,
  },
  {
    codigo: "1012", nombre: "Antigüedad s/ Incremento", tipo: "NO_REMUNERATIVO", orden: 55, bases: BASES_NR, activo: true,
    formula: "c1002 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: `1% por año de antigüedad sobre el Incremento. ${SEPARADO}`,
  },
  {
    codigo: "1022", nombre: "Presentismo s/ Incremento", tipo: "NO_REMUNERATIVO", orden: 56, bases: BASES_NR, activo: true,
    formula: "(c1002 + c1012) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `1/12 sobre el Incremento más su antigüedad (Art. 40). ${SEPARADO}`,
  },
  // Aportes del trabajador de sindicato / obra social del convenio. Base: bruto con sumas no remunerativas.
  aporte("2010", "Obra social OSECAC", "base.OBRA_SOCIAL * param.alicuota", "0.03", 600, "OBRA_SOCIAL", "3 % sobre el bruto (remunerativo + no remunerativo, base OBRA_SOCIAL)."),
  aporte("2020", "Aporte solidario Art. 100", "base.SINDICAL * param.alicuota", "0.02", 610, "SINDICAL", "2 % sobre el bruto (base SINDICAL). Aporte solidario del Art. 100 del CCT."),
  aporte("2021", "FAECyS Art. 100", "base.SINDICAL * param.alicuota", "0.005", 611, "SINDICAL", "0,5 % sobre el bruto (base SINDICAL). FAECyS, Art. 100 del CCT."),
  // Contribuciones del empleador que fija el CCT (no se imprimen en el recibo del trabajador).
  contribucion("3010", "INACAP", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "6391.11" }], 910, "OTROS_CCT", "Fija del convenio: 6.391,11 por mes. A confirmar si depende de la categoría o la jornada."),
  contribucion("3011", "Contribución OSECAC", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "28000" }], 911, "OBRA_SOCIAL", "Fija del convenio: 28.000 por mes. A confirmar si depende de la categoría o la jornada."),
  contribucion("3012", "Seguro de Retiro La Estrella", "base.JUBILACION * param.alicuota", [{ clave: "alicuota", tipoValor: "PORCENTAJE", valorNumerico: "0.016" }], 912, "OTROS_CCT", "1,6 % sobre el remunerativo (base JUBILACION). A confirmar si lo paga toda empresa o solo las adheridas (si es opcional, desactivar por empresa)."),
  contribucion("3013", "Seguro de Vida CCT 130/75", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "7203.81" }], 913, "OTROS_CCT", "Fija del convenio: 7.203,81 por mes. A confirmar si depende de la categoría o la jornada."),
  // Adicionales de convenio: quedan INACTIVOS hasta definir cómo se dispara cada uno por legajo (no hay novedad ni
  // marca que lo indique); con el parámetro y la vigencia ya cargados, activarlos es un cambio mínimo.
  adicionalFijo("1100", "Armado de vidrieras (Art. 23)", "50674.40", 40),
  adicionalFijo("1110", "Cajero A y C (Art. 30)", "158780.24", 41),
  adicionalFijo("1111", "Cajero B (Art. 30)", "625175.70", 42),
  adicionalKm("1120", "Ayudante chofer hasta 100 km (Art. 36)", "106.29", 43),
  adicionalKm("1121", "Ayudante chofer más de 100 km (Art. 36)", "130.69", 44),
  adicionalKm("1130", "Chofer hasta 100 km", "130.51", 45),
  adicionalKm("1131", "Chofer más de 100 km", "152.16", 46),
];

function aporte(codigo: string, nombre: string, formula: string, alicuota: string, orden: number, costo: string, observaciones: string): DefConcepto {
  return {
    codigo, nombre, tipo: "APORTE", orden, bases: [], activo: true, formula,
    parametros: [{ clave: "alicuota", tipoValor: "PORCENTAJE", valorNumerico: alicuota }],
    observaciones: `${observaciones} ${OBS_RECIBO} Alícuota como parámetro del convenio (sobrescribible por empresa). costo:${costo}`,
  };
}
function contribucion(codigo: string, nombre: string, formula: string, parametros: Param[], orden: number, costo: string, observaciones: string): DefConcepto {
  return {
    codigo, nombre, tipo: "CONTRIBUCION", orden, bases: [], activo: true, formula, parametros,
    observaciones: `Contribución del empleador por el CCT 130/75 (no se imprime en el recibo). ${observaciones} ${OBS_RECIBO} Importes pendientes de validar por el contador. costo:${costo}`,
  };
}

function adicionalFijo(codigo: string, nombre: string, monto: string, orden: number): DefConcepto {
  return {
    codigo, nombre, tipo: "REMUNERATIVO", orden, bases: BASES_REMUNERATIVAS, activo: false,
    formula: "param.monto",
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: monto }],
    observaciones: "INACTIVO: falta definir cómo se asigna a cada legajo. Monto de la escala de diciembre 2026; naturaleza y bases a confirmar.",
  };
}
function adicionalKm(codigo: string, nombre: string, valorKm: string, orden: number): DefConcepto {
  return {
    codigo, nombre, tipo: "REMUNERATIVO", orden, bases: BASES_REMUNERATIVAS, activo: false,
    formula: "param.valor_km * cantidad",
    formulaCantidad: "0",
    parametros: [{ clave: "valor_km", tipoValor: "IMPORTE", valorNumerico: valorKm }],
    observaciones: "INACTIVO: valor por kilómetro de la escala de diciembre 2026. La cantidad (km recorridos) es un marcador en 0: falta una novedad de kilómetros. Naturaleza y bases a confirmar.",
  };
}

// Topes indemnizatorios del Art. 245 LCT: parámetros legales globales (importe, con fuente y vigencia).
export const TOPES_245: [string, string, string][] = [
  ["indemnizacion.art245.general.promedio", "Art. 245 LCT, alcance general: promedio de remuneraciones", "1528346.44"],
  ["indemnizacion.art245.general.tope", "Art. 245 LCT, alcance general: tope", "4585039.33"],
  ["indemnizacion.art245.rionegro_neuquen.promedio", "Art. 245 LCT, Río Negro y Neuquén: promedio de remuneraciones", "1604763.77"],
  ["indemnizacion.art245.rionegro_neuquen.tope", "Art. 245 LCT, Río Negro y Neuquén: tope", "4814291.30"],
  ["indemnizacion.art245.patagonia_sur.promedio", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: promedio de remuneraciones", "1834015.73"],
  ["indemnizacion.art245.patagonia_sur.tope", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: tope", "5502047.20"],
];

// ---------------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------------

const rep = new Reporte();

async function main() {
  const { actor: actorN, offline } = await iniciar();
  const actor = actorN as NonNullable<typeof actorN>; // en aplicar siempre hay actor; en seco sin base no se usa

  // Validación previa de todas las fórmulas, también en seco: códigos propios más los de sistema que ya existan
  // (los de ley, que carga cargar-sistema-legal.ts, no los usa ninguna fórmula de este convenio).
  await validarDefiniciones(CONCEPTOS, [], offline, "CONVENIO");

  // 1) Sindicato ---------------------------------------------------------------------------------------------
  console.log("1) Sindicato");
  let sind = offline ? null : await prisma.sindicato.findFirst({ where: { deletedAt: null, codigo: { equals: SINDICATO.codigo, mode: "insensitive" } } });
  if (!sind) {
    rep.anotar("CREAR", `Sindicato ${SINDICATO.sigla} (${SINDICATO.codigo}) «${SINDICATO.nmsindicato}»  [código FAECYS a confirmar por el dueño]`);
    if (APLICAR) sind = (await crearEnCatalogoGeneral(actor, "sindicatos", SINDICATO)) as typeof sind;
  } else if (sind.nmsindicato !== SINDICATO.nmsindicato || sind.sigla !== SINDICATO.sigla) {
    rep.anotar("CORREGIR", `Sindicato ${SINDICATO.codigo}: nombre/sigla distintos (hoy «${sind.nmsindicato}» / ${sind.sigla})`);
    if (APLICAR) sind = (await editarEnCatalogoGeneral(actor, "sindicatos", sind.idsindicato, SINDICATO)) as typeof sind;
  } else rep.anotar("IGUAL", `Sindicato ${SINDICATO.codigo} (id ${sind.idsindicato})`);

  // 2) Convenio -----------------------------------------------------------------------------------------------
  console.log("\n2) Convenio");
  const datosConv = { ...CONVENIO, idsindicato: sind?.idsindicato ?? null, activo: true, esDemo: false };
  let conv = offline ? null : await prisma.convenio.findFirst({ where: { codigo: { in: CODIGOS_CONVENIO }, deletedAt: null }, orderBy: { idconvenio: "asc" } });
  if (!conv) {
    rep.anotar("CREAR", `Convenio ${CONVENIO.codigo} «${CONVENIO.nmconvenio}», rubro ${CONVENIO.rubro}, ligado al sindicato ${SINDICATO.codigo}`);
    if (APLICAR) conv = await convenios.guardarConvenio(actor, datosConv);
  } else {
    // Se reutiliza el que ya está (código e id se conservan): solo se completa lo que falta; lo distinto se informa.
    const c0 = conv;
    const completar = { codigo: c0.codigo, nmconvenio: c0.nmconvenio || CONVENIO.nmconvenio, rubro: c0.rubro || CONVENIO.rubro, idsindicato: c0.idsindicato ?? sind?.idsindicato ?? null, activo: c0.activo, esDemo: c0.esDemo };
    if (c0.nmconvenio !== CONVENIO.nmconvenio) rep.diferencias.push(`Convenio ${c0.codigo}: nombre cargado «${c0.nmconvenio}», la tabla sugiere «${CONVENIO.nmconvenio}» (se conserva el cargado)`);
    if (c0.rubro && c0.rubro !== CONVENIO.rubro) rep.diferencias.push(`Convenio ${c0.codigo}: rubro cargado «${c0.rubro}», la tabla sugiere «${CONVENIO.rubro}» (se conserva el cargado)`);
    if (c0.esDemo) rep.diferencias.push(`Convenio ${c0.codigo}: figura como demo (esDemo = true); no se toca`);
    if (!c0.activo) rep.diferencias.push(`Convenio ${c0.codigo}: figura inactivo; no se toca`);
    if (c0.idsindicato === null || !c0.nmconvenio || !c0.rubro) {
      rep.anotar("CORREGIR", `Convenio ${c0.codigo} (id ${c0.idconvenio}, ya existente, se reutiliza): completar ${[c0.idsindicato === null && `sindicato ${SINDICATO.codigo}`, !c0.nmconvenio && "nombre", !c0.rubro && "rubro"].filter(Boolean).join(", ")}`);
      if (APLICAR) conv = await convenios.guardarConvenio(actor, completar, c0.idconvenio);
    } else rep.anotar("IGUAL", `Convenio ${c0.codigo} (id ${c0.idconvenio}, ya existente, se reutiliza)`);
    if (c0.idsindicato !== null && sind && c0.idsindicato !== sind.idsindicato) rep.diferencias.push(`Convenio ${c0.codigo}: ya tiene otro sindicato (id ${c0.idsindicato}); no se cambia`);
  }
  const idconvenio = conv?.idconvenio;

  // 3) Categorías y escala ------------------------------------------------------------------------------------
  console.log("\n3) Categorías y escala desde " + DESDE_TXT);
  const categoriasActuales = idconvenio && !offline ? await prisma.convenioCategoria.findMany({ where: { idconvenio, deletedAt: null } }) : [];
  let orden = 0;
  for (const [pref, rama, cats] of RAMAS) {
    for (const [letra, basico] of cats) {
      orden += 10;
      const codigo = `${pref}-${letra}`;
      const nmcategoria = `${rama} · Categoría ${letra}`;
      const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
      let cat = categoriasActuales.find((c) => c.codigo === codigo) ?? categoriasActuales.find((c) => norm(c.nmcategoria) === norm(nmcategoria));
      if (!cat) {
        rep.anotar("CREAR", `Categoría ${codigo} «${nmcategoria}» (orden ${orden})`);
        if (APLICAR && idconvenio) cat = await convenios.guardarCategoria(actor, idconvenio, { codigo, nmcategoria, orden, activa: true });
      } else {
        rep.anotar("IGUAL", `Categoría ${codigo}: ya existe (${cat.codigo} «${cat.nmcategoria}»), se reutiliza`);
        if (cat.codigo !== codigo || cat.nmcategoria !== nmcategoria || !cat.activa) rep.diferencias.push(`Categoría ${codigo}: cargada como ${cat.codigo} «${cat.nmcategoria}»${cat.activa ? "" : " (inactiva)"}; no se toca`);
      }

      const tramos = idconvenio && cat ? await convenios.listarEscalas(vista, idconvenio, cat.idcategoria) : [];
      const mismo = tramos.find((t) => t.vigenteDesde.getTime() === DESDE.getTime());
      const etiqueta = `Escala ${codigo} desde ${DESDE_TXT}: básico ${basico.toLocaleString("es-AR")} (sin fin)`;
      const pisa = tramos.filter((t) => t.vigenteHasta === null || t.vigenteHasta >= DESDE);
      if (!mismo && pisa.length) {
        rep.anotar("IGUAL", `${etiqueta}  [NO se crea: ya hay un tramo vigente a esa fecha]`);
        rep.diferencias.push(`Escala ${codigo}: ya hay tramo(s) ${pisa.map((t) => `${t.vigenteDesde.toISOString().slice(0, 10)}→${t.vigenteHasta?.toISOString().slice(0, 10) ?? "sin fin"} básico ${t.basico}`).join("; ")} que se superponen con diciembre 2026; tabla: ${basico}. No se pisa ni se cierra`);
      } else if (!mismo) {
        rep.anotar("CREAR", etiqueta);
        if (APLICAR && idconvenio && cat) await convenios.crearEscala(actor, idconvenio, cat.idcategoria, { vigenteDesde: DESDE, vigenteHasta: null, basico: String(basico), tipoValor: "MENSUAL", origen: FUENTE, valores: [] });
      } else {
        rep.anotar("IGUAL", etiqueta + "  [tramo de esa fecha ya cargado, no se toca]");
        if (!igualNum(mismo.basico, basico)) rep.diferencias.push(`Escala ${codigo} desde ${DESDE_TXT}: cargado ${mismo.basico}, tabla ${basico}. No se pisa`);
        if (mismo.vigenteHasta !== null) rep.diferencias.push(`Escala ${codigo} desde ${DESDE_TXT}: tiene fin ${mismo.vigenteHasta.toISOString().slice(0, 10)}; la tabla la deja sin fin. No se toca`);
      }
    }
  }

  // 4) Conceptos del convenio, versiones y aplicación al convenio con sus parámetros ---------------------------------------
  console.log("\n4) Conceptos del convenio: haberes, aportes, contribuciones y adicionales");
  await sincronizarConceptos(rep, actorN, offline, CONCEPTOS, "CONVENIO", idconvenio, idconvenio);

  // 5) Topes Art. 245 LCT como parámetros legales ----------------------------------------------------------------------------
  console.log("\n5) Topes indemnizatorios Art. 245 LCT (parámetros legales)");
  await sincronizarParametrosLegales(rep, actorN, offline, TOPES_245.map(([clave, descripcion, valor]) => ({ clave, descripcion, tipoValor: "IMPORTE" as const, valor, fuente: FUENTE })));

  rep.cierre();
}

if (require.main === module) main()
  .catch((e) => {
    console.error("ERROR:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
