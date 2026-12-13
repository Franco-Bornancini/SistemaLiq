// Deja la app lista para ENTRAR EN LOCAL: crea en Supabase Auth las cuentas demo y las enlaza con los usuarios
// de cargar-demo.ts, con una contraseña generada al azar que se guarda en backend/.env.demo (ignorado por git)
// y nunca se imprime. Reentrante: si el archivo ya existe reutiliza la contraseña; si la cuenta ya existe, se la
// vuelve a fijar.
//
// Cuentas (pocas, una por situación; ver docs/modelo-dos-ramas.md):
//   Rama 1, equipo de Vetria
//   - superadmin.local@...     Superadmin (el dueño): ve y opera todo; sus entradas quedan como ACCESO_EQUIPO
//   - equipo.vetria@...        Miembro del equipo con cartera y módulos limitados: la empresa "Transporte Norte"
//                              (tercerizada: liquida) y la cuenta "Comercio Directo" (autogestión: soporte, solo
//                              lectura). NO ve "Transporte Sur". Módulos: liquidación, importación, legajos y
//                              presentismo (sin reportes)
//   Rama 2, empresas cliente
//   - admin.estudio@...        Administrador de la cuenta "Estudio Demo" (tercerizada)
//   - admin.comercio@...       Administrador de "Comercio DEMO" (autogestión)
//   - liquidador.norte@...     Usuario operativo de "Transporte Norte DEMO" (rol Liquidador)
// Marca "Estudio Demo" como TERCERIZADA y "Comercio Directo Demo" como AUTOGESTION, y BORRA las cuentas viejas
// que ya no encajan (admin.cuenta, soporte.liquidacion), también de Supabase Auth.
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
import { configurarMiembro, crearMiembro, type ConfigMiembro } from "../src/services/equipo.service";

const ARCHIVO = join(__dirname, "..", ".env.demo");
const EMAIL_SUPER = "superadmin.local@vetria-demo.invalid";
const DEMO = ["admin.estudio", "liquidador.norte", "admin.comercio"].map((n) => `${n}@vetria-demo.invalid`);
const GRUPO_COMPLETO = "Estudio Demo (modelo B)";
const GRUPO_DIRECTO = "Comercio Directo Demo (modelo A)";
const EMAIL_EQUIPO = "equipo.vetria@vetria-demo.invalid";
// Cuentas de la estructura anterior (soporte separado y administrador de cuenta): se borran.
const VIEJAS = ["admin.cuenta", "soporte.liquidacion"].map((n) => `${n}@vetria-demo.invalid`);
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
      ...[EMAIL_SUPER, EMAIL_EQUIPO, ...DEMO].map((e) => `#   ${e}`),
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

  const grupoEstudio = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: GRUPO_COMPLETO, esDemo: true, deletedAt: null } });
  const grupoDirecto = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: GRUPO_DIRECTO, esDemo: true, deletedAt: null } });
  if (!grupoEstudio || !grupoDirecto) throw new Error("Faltan los grupos demo: corré antes npm run demo:cargar");
  await prisma.empresa.updateMany({ where: { idgrupo: grupoEstudio.idgrupo, esDemo: true }, data: { modalidad: "TERCERIZADA" } });
  await prisma.empresa.updateMany({ where: { idgrupo: grupoDirecto.idgrupo, esDemo: true }, data: { modalidad: "AUTOGESTION" } });

  // Cuentas de la estructura anterior: fuera (usuario, membresías y cuenta de Auth).
  for (const email of VIEJAS) {
    const u = await prisma.usuario.findFirst({ where: { email, esDemo: true } });
    if (u) {
      await prisma.$transaction([
        prisma.usuarioPermisoCongelado.deleteMany({ where: { idusuario: u.idusuario } }),
        prisma.usuarioEmpresaPermiso.deleteMany({ where: { idusuario: u.idusuario } }),
        prisma.usuarioEmpresa.deleteMany({ where: { idusuario: u.idusuario } }),
        prisma.usuarioGrupo.deleteMany({ where: { idusuario: u.idusuario } }),
        prisma.usuario.delete({ where: { idusuario: u.idusuario } }),
      ]);
      console.log(`Borrado el usuario demo viejo ${email}`);
    }
    const idAuth = existentes.get(email) ?? u?.authId;
    if (idAuth) {
      const { error } = await supabaseAdmin().auth.admin.deleteUser(idAuth);
      if (error && !/not found/i.test(error.message)) throw new Error(`No se pudo borrar la cuenta de Auth ${email}: ${error.message}`);
      console.log(`Borrada la cuenta de Auth ${email}`);
    }
  }

  // Miembro del equipo de Vetria con cartera y módulos limitados.
  const empNorte = await prisma.empresa.findFirst({ where: { nmempresa: "Transporte Norte DEMO", esDemo: true, deletedAt: null } });
  if (!empNorte) throw new Error('Falta la empresa "Transporte Norte DEMO": corré antes npm run demo:cargar');
  const authEquipo = await asegurarCuenta(existentes, EMAIL_EQUIPO, password);
  await prisma.usuario.upsert({
    where: { email: EMAIL_EQUIPO },
    update: { authId: authEquipo, activo: true, deletedAt: null },
    create: { authId: authEquipo, email: EMAIL_EQUIPO, nmusuario: "equipo.vetria", nombreCompleto: "Equipo de Vetria (demo)", esDemo: true },
  });
  const configEquipo: ConfigMiembro = {
    modulos: ["LIQUIDACION", "IMPORTACION", "LEGAJOS", "PRESENTISMO"],
    cartera: { grupos: [grupoDirecto.idgrupo], empresas: [empNorte.idempresa] },
  };
  const yaEsMiembro = await prisma.equipoMiembro.findFirst({ where: { idusuario: (await prisma.usuario.findUniqueOrThrow({ where: { email: EMAIL_EQUIPO } })).idusuario, deletedAt: null } });
  if (yaEsMiembro) await configurarMiembro(superadmin, yaEsMiembro.idusuario, configEquipo);
  else await crearMiembro(superadmin, { ...configEquipo, nmusuario: "equipo.vetria", nombreCompleto: "Equipo de Vetria (demo)", email: EMAIL_EQUIPO, password });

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
  for (const email of [EMAIL_SUPER, EMAIL_EQUIPO, ...DEMO]) {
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
