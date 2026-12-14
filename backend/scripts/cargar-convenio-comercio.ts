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

import { Decimal } from "decimal.js";
import { prisma } from "../src/services/prisma";
import * as convenios from "../src/services/convenios.service";
import * as conceptos from "../src/services/conceptos.service";
import * as parametros from "../src/services/parametros.service";
import { crearEnCatalogoGeneral, editarEnCatalogoGeneral } from "../src/services/catalogosGenerales.service";
import { planificarTramo, type Vista } from "../src/services/vigencias";
import { validarFormulas } from "../src/validators/formulas";

const APLICAR = process.argv.includes("--aplicar");
const EMAIL_ACTOR = "francobornancini2000@gmail.com";
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const DESDE = D("2026-12-01");
const DESDE_TXT = "2026-12-01";
const vista: Vista = { idempresa: 0, incluirDemo: true, soloCatalogo: true }; // catálogo global, como lo ve el superadmin sin empresa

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
const jornadaParam = { clave: "jornada_completa_hs", tipoValor: "CANTIDAD" as const, valorNumerico: "48" };
const PROPORCION_JORNADA = "minimo(horas_semanales, param.jornada_completa_hs) / param.jornada_completa_hs"; // Art. 92 ter LCT

type Param = { clave: string; tipoValor: "IMPORTE" | "PORCENTAJE" | "CANTIDAD" | "BOOLEANO"; valorNumerico: string };
interface DefConcepto {
  codigo: string;
  nombre: string;
  tipo: "REMUNERATIVO" | "NO_REMUNERATIVO";
  formula: string;
  formulaCantidad?: string;
  condicion?: string;
  orden: number;
  bases: string[];
  parametros: Param[];
  activo: boolean;
  observaciones: string;
}

const CONCEPTOS: DefConcepto[] = [
  {
    codigo: "1001", nombre: "Sueldo básico", tipo: "REMUNERATIVO", orden: 10, bases: BASES_REMUNERATIVAS, activo: true,
    formula: `basico_escala * ${PROPORCION_JORNADA}`,
    parametros: [jornadaParam],
    observaciones: "Básico de la escala por categoría para jornada completa de 48 hs; jornada parcial proporcional a las horas pactadas sobre 48 (Art. 92 ter LCT). Requiere horas semanales en la condición del legajo.",
  },
  {
    codigo: "1002", nombre: "Incremento NR Acuerdo", tipo: "NO_REMUNERATIVO", orden: 11, bases: [], activo: true,
    formula: `param.monto * ${PROPORCION_JORNADA}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_INCREMENTO) }, jornadaParam],
    observaciones: "Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada. Pendiente confirmar con qué bases se grava.",
  },
  {
    codigo: "1003", nombre: "Recomposición NR Acuerdo", tipo: "NO_REMUNERATIVO", orden: 12, bases: [], activo: true,
    formula: `param.monto * ${PROPORCION_JORNADA}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_RECOMPOSICION) }, jornadaParam],
    observaciones: "Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada. Pendiente confirmar con qué bases se grava.",
  },
  {
    codigo: "1010", nombre: "Antigüedad", tipo: "REMUNERATIVO", orden: 20, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "c1001 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [{ clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: "0.01" }],
    observaciones: "1% por año de antigüedad sobre el básico.",
  },
  {
    codigo: "1011", nombre: "Antigüedad s/ sumas no remunerativas", tipo: "NO_REMUNERATIVO", orden: 21, bases: [], activo: true,
    formula: "(c1002 + c1003) * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [{ clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: "0.01" }],
    observaciones: "1% por año de antigüedad sobre las sumas no remunerativas. Se separa de la antigüedad sobre el básico por su naturaleza; pendiente confirmarlo.",
  },
  {
    codigo: "1020", nombre: "Presentismo (Art. 40)", tipo: "REMUNERATIVO", orden: 30, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "(c1001 + c1010) * param.porcentaje_presentismo",
    condicion: "ausencias_injustificadas == 0",
    parametros: [],
    observaciones: "PENDIENTE DE CONFIRMAR: asignación complementaria del Art. 40 del CCT 130/75. No se informó el porcentaje: el parámetro porcentaje_presentismo queda SIN VALOR y la liquidación falla hasta cargarlo. También a confirmar la base de cálculo y la condición de ausencias.",
  },
  {
    codigo: "1021", nombre: "Presentismo (Art. 40) s/ sumas no remunerativas", tipo: "NO_REMUNERATIVO", orden: 31, bases: [], activo: true,
    formula: "(c1002 + c1003 + c1011) * param.porcentaje_presentismo",
    condicion: "ausencias_injustificadas == 0",
    parametros: [],
    observaciones: "PENDIENTE DE CONFIRMAR: igual que 1020 pero sobre las sumas no remunerativas. Parámetro porcentaje_presentismo SIN VALOR.",
  },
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
const TOPES_245: [string, string, string][] = [
  ["indemnizacion.art245.general.promedio", "Art. 245 LCT, alcance general: promedio de remuneraciones", "1528346.44"],
  ["indemnizacion.art245.general.tope", "Art. 245 LCT, alcance general: tope", "4585039.33"],
  ["indemnizacion.art245.rionegro_neuquen.promedio", "Art. 245 LCT, Río Negro y Neuquén: promedio de remuneraciones", "1604763.77"],
  ["indemnizacion.art245.rionegro_neuquen.tope", "Art. 245 LCT, Río Negro y Neuquén: tope", "4814291.30"],
  ["indemnizacion.art245.patagonia_sur.promedio", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: promedio de remuneraciones", "1834015.73"],
  ["indemnizacion.art245.patagonia_sur.tope", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: tope", "5502047.20"],
];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const lineas: string[] = [];
let creados = 0, corregidos = 0, iguales = 0;
const diferencias: string[] = []; // lo ya cargado que difiere de la tabla: NO se pisa, se informa
function anotar(tipo: "CREAR" | "CORREGIR" | "IGUAL", texto: string) {
  if (tipo === "CREAR") creados++;
  else if (tipo === "CORREGIR") corregidos++;
  else iguales++;
  const linea = `${tipo.padEnd(8)} ${texto}`;
  lineas.push(linea);
  console.log(linea);
}
const igualNum = (a: unknown, b: string | number) => a !== null && a !== undefined && new Decimal(String(a)).eq(new Decimal(String(b)));
const mismasBases = (existentes: { base: string; signo: number }[], nuevas: string[]) =>
  existentes.length === nuevas.length && nuevas.every((b) => existentes.some((e) => e.base === b && e.signo === 1));
const mismosParams = (existentes: { clave: string; tipoValor: string; valorNumerico: unknown }[], nuevos: Param[]) =>
  existentes.length === nuevos.length && nuevos.every((n) => existentes.some((e) => e.clave === n.clave && e.tipoValor === n.tipoValor && igualNum(e.valorNumerico, n.valorNumerico)));

async function main() {
  console.log(APLICAR ? "== MODO APLICAR: se escribe en la base ==" : "== MODO EN SECO: no se escribe nada (usar --aplicar para cargar) ==");

  const actor = await prisma.usuario.findFirst({ where: { email: EMAIL_ACTOR, esSuperadmin: true, activo: true, deletedAt: null } });
  if (!actor) throw new Error(`No se encontró el superadmin ${EMAIL_ACTOR} (activo): no hay actor para la auditoría`);
  console.log(`Actor de auditoría: ${actor.nombreCompleto ?? actor.email} (usuario ${actor.idusuario})\n`);

  // Validación previa de todas las fórmulas, también en seco: códigos propios más los de sistema que ya existan.
  const sistema = new Set((await prisma.concepto.findMany({ where: { alcance: "SISTEMA", deletedAt: null }, select: { codigo: true } })).map((c) => c.codigo));
  const propios = new Set(CONCEPTOS.map((c) => c.codigo));
  for (const c of CONCEPTOS) {
    if (sistema.has(c.codigo)) throw new Error(`El código ${c.codigo} ya lo usa un concepto de sistema`);
    const r = validarFormulas({ formula: c.formula, formulaCantidad: c.formulaCantidad, condicion: c.condicion }, { codigoPropio: c.codigo, codigosVisibles: new Set([...sistema, ...propios]) });
    if (r.errores.length) throw new Error(`Fórmula inválida en ${c.codigo}: ${r.errores.map((e) => `${e.campo}: ${e.mensaje}`).join(" | ")}`);
  }
  const faltanBases = await prisma.baseImponible.findMany({ where: { codigo: { in: BASES_REMUNERATIVAS }, deletedAt: null }, select: { codigo: true } });
  if (faltanBases.length !== BASES_REMUNERATIVAS.length) throw new Error("Faltan bases imponibles en la base de datos");

  // 1) Sindicato ---------------------------------------------------------------------------------------------
  console.log("1) Sindicato");
  let sind = await prisma.sindicato.findFirst({ where: { deletedAt: null, codigo: { equals: SINDICATO.codigo, mode: "insensitive" } } });
  if (!sind) {
    anotar("CREAR", `Sindicato ${SINDICATO.sigla} (${SINDICATO.codigo}) «${SINDICATO.nmsindicato}»  [código FAECYS a confirmar por el dueño]`);
    if (APLICAR) sind = (await crearEnCatalogoGeneral(actor, "sindicatos", SINDICATO)) as typeof sind;
  } else if (sind.nmsindicato !== SINDICATO.nmsindicato || sind.sigla !== SINDICATO.sigla) {
    anotar("CORREGIR", `Sindicato ${SINDICATO.codigo}: nombre/sigla distintos (hoy «${sind.nmsindicato}» / ${sind.sigla})`);
    if (APLICAR) sind = (await editarEnCatalogoGeneral(actor, "sindicatos", sind.idsindicato, SINDICATO)) as typeof sind;
  } else anotar("IGUAL", `Sindicato ${SINDICATO.codigo} (id ${sind.idsindicato})`);

  // 2) Convenio -----------------------------------------------------------------------------------------------
  console.log("\n2) Convenio");
  const datosConv = { ...CONVENIO, idsindicato: sind?.idsindicato ?? null, activo: true, esDemo: false };
  let conv = await prisma.convenio.findFirst({ where: { codigo: { in: CODIGOS_CONVENIO }, deletedAt: null }, orderBy: { idconvenio: "asc" } });
  if (!conv) {
    anotar("CREAR", `Convenio ${CONVENIO.codigo} «${CONVENIO.nmconvenio}», rubro ${CONVENIO.rubro}, ligado al sindicato ${SINDICATO.codigo}`);
    if (APLICAR) conv = await convenios.guardarConvenio(actor, datosConv);
  } else {
    // Se reutiliza el que ya está (código e id se conservan): solo se completa lo que falta; lo distinto se informa.
    const c0 = conv;
    const completar = { codigo: c0.codigo, nmconvenio: c0.nmconvenio || CONVENIO.nmconvenio, rubro: c0.rubro || CONVENIO.rubro, idsindicato: c0.idsindicato ?? sind?.idsindicato ?? null, activo: c0.activo, esDemo: c0.esDemo };
    if (c0.nmconvenio !== CONVENIO.nmconvenio) diferencias.push(`Convenio ${c0.codigo}: nombre cargado «${c0.nmconvenio}», la tabla sugiere «${CONVENIO.nmconvenio}» (se conserva el cargado)`);
    if (c0.rubro && c0.rubro !== CONVENIO.rubro) diferencias.push(`Convenio ${c0.codigo}: rubro cargado «${c0.rubro}», la tabla sugiere «${CONVENIO.rubro}» (se conserva el cargado)`);
    if (c0.esDemo) diferencias.push(`Convenio ${c0.codigo}: figura como demo (esDemo = true); no se toca`);
    if (!c0.activo) diferencias.push(`Convenio ${c0.codigo}: figura inactivo; no se toca`);
    if (c0.idsindicato === null || !c0.nmconvenio || !c0.rubro) {
      anotar("CORREGIR", `Convenio ${c0.codigo} (id ${c0.idconvenio}, ya existente, se reutiliza): completar ${[c0.idsindicato === null && `sindicato ${SINDICATO.codigo}`, !c0.nmconvenio && "nombre", !c0.rubro && "rubro"].filter(Boolean).join(", ")}`);
      if (APLICAR) conv = await convenios.guardarConvenio(actor, completar, c0.idconvenio);
    } else anotar("IGUAL", `Convenio ${c0.codigo} (id ${c0.idconvenio}, ya existente, se reutiliza)`);
    if (c0.idsindicato !== null && sind && c0.idsindicato !== sind.idsindicato) diferencias.push(`Convenio ${c0.codigo}: ya tiene otro sindicato (id ${c0.idsindicato}); no se cambia`);
  }
  const idconvenio = conv?.idconvenio;

  // 3) Categorías y escala ------------------------------------------------------------------------------------
  console.log("\n3) Categorías y escala desde " + DESDE_TXT);
  const categoriasActuales = idconvenio ? await prisma.convenioCategoria.findMany({ where: { idconvenio, deletedAt: null } }) : [];
  let orden = 0;
  for (const [pref, rama, cats] of RAMAS) {
    for (const [letra, basico] of cats) {
      orden += 10;
      const codigo = `${pref}-${letra}`;
      const nmcategoria = `${rama} · Categoría ${letra}`;
      const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
      let cat = categoriasActuales.find((c) => c.codigo === codigo) ?? categoriasActuales.find((c) => norm(c.nmcategoria) === norm(nmcategoria));
      if (!cat) {
        anotar("CREAR", `Categoría ${codigo} «${nmcategoria}» (orden ${orden})`);
        if (APLICAR && idconvenio) cat = await convenios.guardarCategoria(actor, idconvenio, { codigo, nmcategoria, orden, activa: true });
      } else {
        anotar("IGUAL", `Categoría ${codigo}: ya existe (${cat.codigo} «${cat.nmcategoria}»), se reutiliza`);
        if (cat.codigo !== codigo || cat.nmcategoria !== nmcategoria || !cat.activa) diferencias.push(`Categoría ${codigo}: cargada como ${cat.codigo} «${cat.nmcategoria}»${cat.activa ? "" : " (inactiva)"}; no se toca`);
      }

      const tramos = idconvenio && cat ? await convenios.listarEscalas(vista, idconvenio, cat.idcategoria) : [];
      const mismo = tramos.find((t) => t.vigenteDesde.getTime() === DESDE.getTime());
      const etiqueta = `Escala ${codigo} desde ${DESDE_TXT}: básico ${basico.toLocaleString("es-AR")} (sin fin)`;
      const pisa = tramos.filter((t) => t.vigenteHasta === null || t.vigenteHasta >= DESDE);
      if (!mismo && pisa.length) {
        anotar("IGUAL", `${etiqueta}  [NO se crea: ya hay un tramo vigente a esa fecha]`);
        diferencias.push(`Escala ${codigo}: ya hay tramo(s) ${pisa.map((t) => `${t.vigenteDesde.toISOString().slice(0, 10)}→${t.vigenteHasta?.toISOString().slice(0, 10) ?? "sin fin"} básico ${t.basico}`).join("; ")} que se superponen con diciembre 2026; tabla: ${basico}. No se pisa ni se cierra`);
      } else if (!mismo) {
        anotar("CREAR", etiqueta);
        if (APLICAR && idconvenio && cat) await convenios.crearEscala(actor, idconvenio, cat.idcategoria, { vigenteDesde: DESDE, vigenteHasta: null, basico: String(basico), tipoValor: "MENSUAL", origen: FUENTE, valores: [] });
      } else {
        anotar("IGUAL", etiqueta + "  [tramo de esa fecha ya cargado, no se toca]");
        if (!igualNum(mismo.basico, basico)) diferencias.push(`Escala ${codigo} desde ${DESDE_TXT}: cargado ${mismo.basico}, tabla ${basico}. No se pisa`);
        if (mismo.vigenteHasta !== null) diferencias.push(`Escala ${codigo} desde ${DESDE_TXT}: tiene fin ${mismo.vigenteHasta.toISOString().slice(0, 10)}; la tabla la deja sin fin. No se toca`);
      }
    }
  }

  // 4) y 5) Conceptos del convenio, versiones y aplicación al convenio con sus parámetros ---------------------------------
  console.log("\n4) Conceptos y adicionales del convenio");
  const aplicadosActuales = idconvenio ? await convenios.listarConvenioConceptos(vista, idconvenio) : [];
  for (const def of CONCEPTOS) {
    const rotulo = `${def.codigo} ${def.nombre}${def.activo ? "" : " [inactivo]"}`;
    const version = {
      descripcion: def.nombre, tipo: def.tipo, formula: def.formula, formulaCantidad: def.formulaCantidad ?? null, condicion: def.condicion ?? null,
      ordenCalculo: def.orden, imprimeRecibo: true, modoRedondeo: "MATEMATICO" as const, decimalesRedondeo: 2, observaciones: def.observaciones,
      bases: def.bases.map((base) => ({ base, signo: 1 as const })), dependencias: [] as bigint[], vigenteHasta: null,
    };
    let c = idconvenio ? await prisma.concepto.findFirst({ where: { alcance: "CONVENIO", idconvenio, codigo: def.codigo, deletedAt: null } }) : null;
    if (!c) {
      anotar("CREAR", `Concepto ${rotulo}: ${def.tipo}, fórmula  ${def.formula}${def.condicion ? `  (si ${def.condicion})` : ""}`);
      if (APLICAR && idconvenio) {
        const r = await conceptos.crearConcepto(actor, vista, { alcance: "CONVENIO", idconvenio, codigo: def.codigo, nmconcepto: def.nombre, activo: def.activo, esDemo: false, version: { vigenteDesde: DESDE, ...version } });
        c = await prisma.concepto.findUniqueOrThrow({ where: { idconcepto: BigInt(String(r.idconcepto)) } });
      }
    } else {
      if (c.nmconcepto !== def.nombre || c.activo !== def.activo || c.esDemo) {
        anotar("CORREGIR", `Concepto ${rotulo}: nombre, estado o esDemo difieren`);
        if (APLICAR) await conceptos.editarConcepto(actor, vista, c.idconcepto, { nmconcepto: def.nombre, activo: def.activo });
      }
      const ver = await prisma.conceptoVersion.findFirst({ where: { idconcepto: c.idconcepto, vigenteDesde: DESDE, deletedAt: null }, include: { bases: { include: { base: { select: { codigo: true } } } } } });
      if (!ver) {
        anotar("CREAR", `Versión de ${rotulo} desde ${DESDE_TXT}`);
        if (APLICAR) await conceptos.crearVersion(actor, vista, c.idconcepto, { vigenteDesde: DESDE, ...version });
      } else {
        const bases = ver.bases.map((b) => ({ base: b.base.codigo, signo: b.signo }));
        const igual = ver.descripcion === def.nombre && ver.tipo === def.tipo && ver.formula === def.formula && (ver.formulaCantidad ?? null) === version.formulaCantidad &&
          (ver.condicion ?? null) === version.condicion && ver.ordenCalculo === def.orden && ver.observaciones === def.observaciones && ver.vigenteHasta === null && mismasBases(bases, def.bases);
        if (igual) anotar("IGUAL", `Versión de ${rotulo} desde ${DESDE_TXT}`);
        else {
          anotar("CORREGIR", `Versión de ${rotulo} desde ${DESDE_TXT}: difiere de lo cargado`);
          if (APLICAR) await conceptos.editarVersion(actor, vista, c.idconcepto, ver.idconceptoversion, version);
        }
      }
    }

    const aplicado = c ? aplicadosActuales.find((a) => a.idconcepto === c!.idconcepto && a.vigenteDesde.getTime() === DESDE.getTime()) : undefined;
    const textoParams = def.parametros.length ? def.parametros.map((p) => `param.${p.clave}=${p.valorNumerico}`).join(", ") : "SIN PARÁMETROS (pendiente de confirmar)";
    if (!aplicado) {
      anotar("CREAR", `  aplica ${def.codigo} al convenio desde ${DESDE_TXT}: ${textoParams}`);
      if (APLICAR && idconvenio && c) await convenios.agregarConvenioConcepto(actor, idconvenio, { idconcepto: c.idconcepto, vigenteDesde: DESDE, vigenteHasta: null, parametros: def.parametros });
    } else if (aplicado.vigenteHasta !== null || !mismosParams(aplicado.parametros, def.parametros)) {
      anotar("CORREGIR", `  aplica ${def.codigo} al convenio: parámetros o fin difieren -> ${textoParams}`);
      if (APLICAR && idconvenio) await convenios.editarConvenioConcepto(actor, idconvenio, aplicado.idconvenioconcepto, { vigenteHasta: null, parametros: def.parametros });
    } else anotar("IGUAL", `  aplica ${def.codigo} al convenio: ${textoParams}`);
  }

  // 6) Topes Art. 245 LCT como parámetros legales ----------------------------------------------------------------------------
  console.log("\n5) Topes indemnizatorios Art. 245 LCT (parámetros legales)");
  for (const [clave, descripcion, valor] of TOPES_245) {
    const existentes = await prisma.parametroLegal.findMany({ where: { clave, deletedAt: null } });
    const mismo = existentes.find((p) => p.vigenteDesde.getTime() === DESDE.getTime());
    const datos = { descripcion, tipoValor: "IMPORTE" as const, valorNumerico: valor, fuente: FUENTE };
    const rotulo = `legal.${clave} = ${valor} desde ${DESDE_TXT}`;
    if (!mismo) {
      const { cerrar } = planificarTramo(existentes.map((p) => ({ id: p.idparametro, vigenteDesde: p.vigenteDesde, vigenteHasta: p.vigenteHasta })), { vigenteDesde: DESDE });
      anotar("CREAR", rotulo + (cerrar ? `  [cierra el tramo ${cerrar.id}]` : ""));
      if (APLICAR) await parametros.crearParametro(actor, { clave, vigenteDesde: DESDE, vigenteHasta: null, esDemo: false, ...datos });
    } else if (!igualNum(mismo.valorNumerico, valor) || mismo.fuente !== FUENTE || mismo.vigenteHasta !== null || mismo.descripcion !== descripcion) {
      anotar("CORREGIR", rotulo);
      if (APLICAR) await parametros.editarParametro(actor, mismo.idparametro, { vigenteHasta: null, ...datos });
    } else anotar("IGUAL", rotulo);
  }

  console.log(`\nDiferencias con lo ya cargado (NO se pisan): ${diferencias.length}`);
  for (const d of diferencias) console.log(`  - ${d}`);
  console.log(`\nResumen: ${creados} por crear, ${corregidos} por corregir, ${iguales} ya iguales.`);
  if (!APLICAR) console.log("(En seco: nada se escribió. Para cargar, volver a correr con --aplicar.)");
  else console.log("Carga aplicada. Correrlo de nuevo debe dar 0 por crear y 0 por corregir.");
}

main()
  .catch((e) => {
    console.error("ERROR:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
