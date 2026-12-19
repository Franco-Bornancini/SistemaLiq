// Carga de los conceptos SISTEMA de ley (aportes del trabajador y contribuciones del empleador) y de sus
// parámetros legales PROVISORIOS, para poder liquidar Comercio (CCT 130/75) como el recibo de referencia.
// Idempotente: compara con lo que ya hay y solo crea o corrige lo que falta o difiere.
//
// Uso (desde backend/):
//   npx ts-node scripts/cargar-sistema-legal.ts            # en seco: muestra el plan, no escribe
//   npx ts-node scripts/cargar-sistema-legal.ts --aplicar  # escribe en la base
//
// Un concepto SISTEMA no se liquida hasta aplicarlo a un convenio: el script lo aplica al convenio de
// Comercio (130-75), que carga antes cargar-convenio-comercio.ts. Correr ese primero con --aplicar.
//
// FUENTE DE LOS VALORES: recibo de referencia de la calculadora «Empleados de Comercio - Ignacio online»
// (sitio de terceros, no oficial). TODOS los valores están PENDIENTES de validar por el contador.

import { prisma } from "../src/services/prisma";
import { DESDE_TXT, Reporte, iniciar, validarDefiniciones, sincronizarConceptos, sincronizarParametrosLegales } from "./carga-comun";
// Los conceptos y parámetros viven en src/plantillas/comercioLegal.ts: los comparte la acción «cargar plantilla» de la puesta
// en marcha. Se reexportan con los nombres de siempre (los usa convenios-excel/ejemploComercio.ts).
import { CONCEPTOS_SISTEMA as CONCEPTOS, PARAMETROS_LEGALES } from "../src/plantillas/comercioLegal";

export { CONCEPTOS, PARAMETROS_LEGALES };

const CODIGOS_CONVENIO = ["130-75", "CCT-130-75"];


const rep = new Reporte();

async function main() {
  const { actor, offline } = await iniciar();
  await validarDefiniciones(CONCEPTOS, [], offline, "SISTEMA");

  // Convenio al que se aplican (se informa si todavía no existe).
  const conv = offline ? null : await prisma.convenio.findFirst({ where: { codigo: { in: CODIGOS_CONVENIO }, deletedAt: null }, orderBy: { idconvenio: "asc" } });
  console.log("1) Parámetros legales provisorios (PENDIENTES de validar por el contador)");
  await sincronizarParametrosLegales(rep, actor, offline, PARAMETROS_LEGALES);

  console.log("\n2) Conceptos de sistema (aportes y contribuciones de ley)");
  if (!offline && !conv) console.log(`AVISO: no existe el convenio ${CODIGOS_CONVENIO.join(" / ")}; se cargan los conceptos pero no se aplican a ningún convenio (correr antes cargar-convenio-comercio.ts --aplicar).`);
  if (offline) console.log(`(Sin base: se asume la aplicación de cada concepto al convenio ${CODIGOS_CONVENIO[0]} desde ${DESDE_TXT}.)`);
  await sincronizarConceptos(rep, actor, offline, CONCEPTOS, "SISTEMA", undefined, conv?.idconvenio ?? (offline ? -1 : undefined));

  rep.cierre();
}

if (require.main === module) main()
  .catch((e) => {
    console.error("ERROR:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
