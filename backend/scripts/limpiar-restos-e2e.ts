// Limpia los restos de pruebas de punta a punta que se cortaron antes de limpiar (por
// ejemplo, si se cerró la terminal a mitad de una corrida). Busca SOLO lo que las pruebas
// crean, por patrón: empresas y grupos "__e2e ...", usuarios y cuentas de Auth
// "@vetria-test.invalid", convenios "E2E..." y parámetros legales "e2e.*". Lista lo que
// encontró y lo borra con la misma rutina que usan las pruebas.
//
// Uso: npx ts-node scripts/limpiar-restos-e2e.ts            (solo muestra)
//      npx ts-node scripts/limpiar-restos-e2e.ts --borrar   (borra)

import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { creadosAuth, emailsCreados, idsConvenios, idsEmpresas, idsGrupos, limpiar, limpiezasExtra } from "./harness-http";

async function main() {
  const borrar = process.argv.includes("--borrar");
  const empresas = await prisma.empresa.findMany({ where: { nmempresa: { startsWith: "__e2e " } }, select: { idempresa: true, nmempresa: true } });
  const grupos = await prisma.empresaGrupo.findMany({ where: { nmgrupo: { startsWith: "__e2e " } }, select: { idgrupo: true } });
  const usuarios = await prisma.usuario.findMany({ where: { email: { endsWith: "@vetria-test.invalid" } }, select: { email: true, authId: true } });
  const convenios = await prisma.convenio.findMany({ where: { codigo: { startsWith: "E2E" } }, select: { idconvenio: true, codigo: true } });
  const parametros = await prisma.parametroLegal.count({ where: { clave: { startsWith: "e2e." } } });
  const cuentas: string[] = [];
  for (let pagina = 1; ; pagina++) {
    const { data } = await supabaseAdmin().auth.admin.listUsers({ page: pagina, perPage: 200 });
    cuentas.push(...data.users.filter((u) => u.email?.endsWith("@vetria-test.invalid")).map((u) => u.id));
    if (data.users.length < 200) break;
  }
  console.log(`Encontrado: ${empresas.length} empresas, ${grupos.length} grupos, ${usuarios.length} usuarios, ${cuentas.length} cuentas de Auth, ${convenios.length} convenios, ${parametros} parámetros legales.`);
  for (const e of empresas) console.log(`  - ${e.nmempresa}`);
  if (!borrar) {
    console.log("\nNo se borró nada. Volvé a correrlo con --borrar.");
    await prisma.$disconnect();
    return;
  }
  idsEmpresas.push(...empresas.map((e) => e.idempresa));
  idsGrupos.push(...grupos.map((g) => g.idgrupo));
  emailsCreados.push(...usuarios.map((u) => u.email));
  creadosAuth.push(...cuentas);
  idsConvenios.push(...convenios.map((c) => c.idconvenio));
  // Conceptos, escalas y parámetros que la prueba de liquidación cuelga de sus convenios.
  limpiezasExtra.push(async () => {
    const ids = convenios.map((c) => c.idconvenio);
    await prisma.convenioConcepto.deleteMany({ where: { idconvenio: { in: ids } } });
    await prisma.conceptoVersion.deleteMany({ where: { concepto: { idconvenio: { in: ids } } } });
    await prisma.concepto.deleteMany({ where: { idconvenio: { in: ids } } });
    await prisma.convenioEscala.deleteMany({ where: { categoria: { idconvenio: { in: ids } } } });
    await prisma.parametroLegal.deleteMany({ where: { clave: { startsWith: "e2e." } } });
    // Conceptos de sistema de prueba (no cuelgan de un convenio): se reconocen por el nombre.
    const sistema = { alcance: "SISTEMA" as const, nmconcepto: { startsWith: "__e2e " } };
    await prisma.convenioConcepto.deleteMany({ where: { concepto: sistema } });
    await prisma.conceptoVersion.deleteMany({ where: { concepto: sistema } });
    await prisma.concepto.deleteMany({ where: sistema });
  });
  await limpiar();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
