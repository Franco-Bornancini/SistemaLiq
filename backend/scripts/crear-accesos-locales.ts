// Deja la app lista para ENTRAR EN LOCAL: crea en Supabase Auth un superadmin local y enlaza
// las cuentas de los usuarios demo (cargar-demo.ts) con una contraseña generada al azar, que
// se guarda en backend/.env.demo (ignorado por git) y nunca se imprime. Reentrante: si el
// archivo ya existe reutiliza la contraseña; si la cuenta ya existe, se la vuelve a fijar.
//
// Además deja una cuenta de ejemplo de cada perfil de soporte (ver docs/soporte.md):
//   - admin.cuenta@...         Administrador de cuenta de "Estudio Demo" (usuario_grupo, rol plantilla 6)
//   - soporte.liquidacion@...  Soporte de liquidación de la empresa de "Comercio Directo Demo" (autogestión;
//                              usuario_empresa con la copia del rol en esa empresa): lee, no escribe
//   - superadmin.local@...     Soporte de sistema (superadmin): sus entradas quedan como ACCESO_SOPORTE
// y marca "Estudio Demo" como TERCERIZADA y "Comercio Directo Demo" como AUTOGESTION.
//
// También activa para el grupo demo "Estudio" los módulos que falten para recorrer toda la
// app, y comprueba cada login con el mismo servicio que usa POST /auth/login.
//
// Uso: npm run accesos:local        (necesita SUPABASE_SERVICE_ROLE_KEY y el demo cargado)

import "dotenv/config";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { login } from "../src/services/auth.service";
import { fijarActivacion, modulosActivosDeEmpresa } from "../src/services/modulos.service";

const ARCHIVO = join(__dirname, "..", ".env.demo");
const EMAIL_SUPER = "superadmin.local@vetria-demo.invalid";
const DEMO = ["admin.estudio", "liquidador.norte", "admin.comercio"].map((n) => `${n}@vetria-demo.invalid`);
const GRUPO_COMPLETO = "Estudio Demo (modelo B)";
const GRUPO_DIRECTO = "Comercio Directo Demo (modelo A)";
const ROL_ADMIN_CUENTA = 6; // plantilla "Administrador de cuenta"
const SOPORTE: Array<{ email: string; nmusuario: string; nombre: string }> = [
  { email: "admin.cuenta@vetria-demo.invalid", nmusuario: "admin.cuenta", nombre: "Administrador de cuenta (demo)" },
  { email: "soporte.liquidacion@vetria-demo.invalid", nmusuario: "soporte.liquidacion", nombre: "Soporte de liquidación (demo)" },
];
// RRHH todavía no tiene pantallas ni rutas.
const MODULOS = ["LIQUIDACION", "IMPORTACION", "LEGAJOS", "PRESENTISMO", "REPORTES"];

function contrasena(): string {
  if (existsSync(ARCHIVO)) {
    const m = /^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(ARCHIVO, "utf8"));
    if (m) return m[1].trim().replace(/^"(.*)"$/, "$1");
  }
  // El sufijo fijo cumple las políticas que exigen mayúscula, minúscula, número y símbolo.
  return `${randomBytes(18).toString("base64url")}-aA1`;
}

function guardar(password: string) {
  writeFileSync(
    ARCHIVO,
    [
      "# Accesos LOCALES de prueba (npm run accesos:local). No commitear.",
      "# La misma contraseña sirve para todas estas cuentas:",
      ...[EMAIL_SUPER, ...DEMO, ...SOPORTE.map((x) => x.email)].map((e) => `#   ${e}`),
      `DEMO_PASSWORD=${password}`,
      "",
    ].join("\n"),
    "utf8"
  );
}

async function cuentasDeAuth(): Promise<Map<string, string>> {
  const porEmail = new Map<string, string>();
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await supabaseAdmin().auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudieron listar las cuentas de Auth: ${error.message}`);
    for (const u of data.users) if (u.email) porEmail.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 200) return porEmail;
  }
}

async function asegurarCuenta(existentes: Map<string, string>, email: string, password: string): Promise<string> {
  const id = existentes.get(email);
  const { data, error } = id
    ? await supabaseAdmin().auth.admin.updateUserById(id, { password, email_confirm: true })
    : await supabaseAdmin().auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`No se pudo ${id ? "actualizar" : "crear"} la cuenta ${email}: ${error?.message}`);
  return data.user.id;
}

async function main() {
  // Solo se tocan usuarios marcados como demo.
  const demo = await prisma.usuario.findMany({ where: { email: { in: DEMO }, esDemo: true, deletedAt: null } });
  if (demo.length !== DEMO.length) throw new Error("Faltan los usuarios demo: corré antes npm run demo:cargar");

  const password = contrasena();
  guardar(password); // antes de crear nada: si algo falla a mitad, la próxima corrida usa la misma
  const existentes = await cuentasDeAuth();

  const authSuper = await asegurarCuenta(existentes, EMAIL_SUPER, password);
  const superadmin = await prisma.usuario.upsert({
    where: { email: EMAIL_SUPER },
    update: { authId: authSuper, esSuperadmin: true, activo: true, deletedAt: null },
    create: { authId: authSuper, email: EMAIL_SUPER, nmusuario: "superadmin.local", nombreCompleto: "Superadmin LOCAL", esSuperadmin: true, esDemo: true },
  });

  for (const u of demo) {
    const authId = await asegurarCuenta(existentes, u.email, password);
    if (u.authId !== authId) await prisma.usuario.update({ where: { idusuario: u.idusuario }, data: { authId } });
  }

  // Cuentas de soporte de ejemplo (solo esta clase de usuarios demo; idempotente).
  const grupoEstudio = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: GRUPO_COMPLETO, esDemo: true, deletedAt: null } });
  const grupoDirecto = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: GRUPO_DIRECTO, esDemo: true, deletedAt: null } });
  if (!grupoEstudio || !grupoDirecto) throw new Error("Faltan los grupos demo: corré antes npm run demo:cargar");
  await prisma.empresa.updateMany({ where: { idgrupo: grupoEstudio.idgrupo, esDemo: true }, data: { modalidad: "TERCERIZADA" } });
  await prisma.empresa.updateMany({ where: { idgrupo: grupoDirecto.idgrupo, esDemo: true }, data: { modalidad: "AUTOGESTION" } });
  const empresaDirecta = await prisma.empresa.findFirst({ where: { idgrupo: grupoDirecto.idgrupo, deletedAt: null }, orderBy: { idempresa: "asc" } });
  if (!empresaDirecta) throw new Error("El grupo directo demo no tiene empresa");
  const rolSoporte = await prisma.rol.findFirst({ where: { idempresa: empresaDirecta.idempresa, nmrol: "Soporte de liquidación", deletedAt: null } });
  if (!rolSoporte) throw new Error('La empresa demo no tiene el rol "Soporte de liquidación": corré antes npx prisma db seed');
  for (const x of SOPORTE) {
    const authId = await asegurarCuenta(existentes, x.email, password);
    const u = await prisma.usuario.upsert({
      where: { email: x.email },
      update: { authId, activo: true, deletedAt: null },
      create: { authId, email: x.email, nmusuario: x.nmusuario, nombreCompleto: x.nombre, esDemo: true },
    });
    if (x.nmusuario === "admin.cuenta") {
      await prisma.usuarioGrupo.upsert({
        where: { idusuario_idgrupo: { idusuario: u.idusuario, idgrupo: grupoEstudio.idgrupo } },
        update: { idrol: ROL_ADMIN_CUENTA, congelado: false, deletedAt: null },
        create: { idusuario: u.idusuario, idgrupo: grupoEstudio.idgrupo, idrol: ROL_ADMIN_CUENTA },
      });
    } else {
      await prisma.usuarioEmpresa.upsert({
        where: { idusuario_idempresa: { idusuario: u.idusuario, idempresa: empresaDirecta.idempresa } },
        update: { idrol: rolSoporte.idrol, congelado: false, deletedAt: null },
        create: { idusuario: u.idusuario, idempresa: empresaDirecta.idempresa, idrol: rolSoporte.idrol },
      });
    }
  }

  const grupo = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: GRUPO_COMPLETO, esDemo: true, deletedAt: null } });
  if (!grupo) throw new Error(`No existe el grupo demo "${GRUPO_COMPLETO}"`);
  const modulos = await prisma.modulo.findMany({ where: { codigo: { in: MODULOS } } });
  const activaciones = await prisma.moduloActivo.findMany({ where: { idgrupo: grupo.idgrupo, deletedAt: null } });
  for (const m of modulos) {
    const a = activaciones.find((x) => x.idmodulo === m.idmodulo);
    if (a?.activo && !a.hasta) continue;
    await fijarActivacion(superadmin, { codigoModulo: m.codigo, idgrupo: grupo.idgrupo, activo: true });
    console.log(`Módulo ${m.codigo} activado para ${GRUPO_COMPLETO}`);
  }

  console.log("\nLogin comprobado:");
  for (const email of [EMAIL_SUPER, ...DEMO, ...SOPORTE.map((x) => x.email)]) {
    await login(email, password);
    console.log(`  OK  ${email}`);
  }

  console.log("\nMódulos activos por empresa demo:");
  for (const e of await prisma.empresa.findMany({ where: { esDemo: true, deletedAt: null, NOT: { nmempresa: { startsWith: "__e2e" } } }, orderBy: { idempresa: "asc" } })) {
    console.log(`  #${e.idempresa} ${e.nmempresa}: ${[...(await modulosActivosDeEmpresa(e.idempresa))].sort().join(", ") || "(ninguno)"}`);
  }
  console.log(`\nLa contraseña quedó en ${ARCHIVO} (no se muestra ni se commitea).`);
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
