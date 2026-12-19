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
} from "./carga-comun";
// Los datos (sindicato, convenio, categorías, escala, conceptos, topes) viven en src/plantillas/comercioConvenio.ts: los comparte
// la acción «cargar plantilla» de la puesta en marcha. Se reexportan con los nombres de siempre (los usa convenios-excel/ejemploComercio.ts).
import { CONCEPTOS_COMERCIO as CONCEPTOS, TOPES_245, RAMAS, SINDICATO, CONVENIO, CODIGOS_CONVENIO, FUENTE } from "../src/plantillas/comercioConvenio";

export { CONCEPTOS, TOPES_245 };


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
