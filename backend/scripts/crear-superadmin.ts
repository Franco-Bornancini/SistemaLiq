// Crea una cuenta REAL de superadmin (no demo): la cuenta en Supabase Auth con una contraseña generada al azar y el
// usuario de VETRIA con es_superadmin = true. La contraseña se guarda en backend/.env.cuentas (ignorado por git) y
// nunca se imprime. Si la cuenta ya existe no se le cambia la contraseña.
//
// Uso: npx ts-node scripts/crear-superadmin.ts <email> "<nombre completo>" [dni]

import "dotenv/config";
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { login } from "../src/services/auth.service";

const ARCHIVO = join(__dirname, "..", ".env.cuentas");

async function buscarAuth(email: string): Promise<string | undefined> {
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await supabaseAdmin().auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudieron listar las cuentas de Auth: ${error.message}`);
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u.id;
    if (data.users.length < 200) return undefined;
  }
}

async function main() {
  const [emailArg, nombreCompleto, dni] = process.argv.slice(2);
  if (!emailArg || !nombreCompleto) throw new Error('Uso: crear-superadmin.ts <email> "<nombre completo>" [dni]');
  const email = emailArg.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("El email no es válido");

  let authId = await buscarAuth(email);
  let passwordNueva: string | undefined;
  if (!authId) {
    // El sufijo fijo cumple las políticas que exigen mayúscula, minúscula, número y símbolo.
    passwordNueva = `${randomBytes(18).toString("base64url")}-aA1`;
    // Se guarda antes de crear: si algo falla a mitad, la contraseña no se pierde.
    appendFileSync(ARCHIVO, `# ${nombreCompleto} (superadmin)\n${email}=${passwordNueva}\n`, "utf8");
    const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password: passwordNueva, email_confirm: true });
    if (error || !data.user) throw new Error(`No se pudo crear la cuenta: ${error?.message}`);
    authId = data.user.id;
  }

  const nmusuario = email.split("@")[0];
  const usuario = await prisma.usuario.upsert({
    where: { email },
    update: { authId, esSuperadmin: true, activo: true, deletedAt: null, nombreCompleto, ...(dni ? { dni } : {}) },
    create: { authId, email, nmusuario, nombreCompleto, dni: dni || null, esSuperadmin: true, esDemo: false },
  });

  if (passwordNueva) {
    await login(email, passwordNueva); // comprueba el ingreso con el mismo servicio que usa POST /auth/login
    console.log(`Cuenta creada y probada: ${email} (usuario ${usuario.idusuario}, superadmin). Contraseña en backend/.env.cuentas`);
  } else {
    console.log(`La cuenta ${email} ya existía: se la marcó como superadmin (usuario ${usuario.idusuario}). No se tocó la contraseña.`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
