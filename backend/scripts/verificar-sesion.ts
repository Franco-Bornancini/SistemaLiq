// Prueba de punta a punta del backend con cuentas REALES de Supabase Auth:
// login por HTTP con cookies httpOnly + CSRF, alta de usuarios y roles,
// aislamiento entre empresas y grupos, anti-escalada de permisos, excepciones
// DENY, cascada de roles y módulos activables.
//
// Crea un grupo, tres empresas y varias cuentas de prueba, y al final borra
// todo (cuentas de Auth, filas y empresas). Lo único que queda son registros de
// auditoría (son insert-only por diseño), ya desvinculados de empresa y usuario.
//
// Requiere SUPABASE_SERVICE_ROLE_KEY. Uso: npm run db:sesion

import "dotenv/config";
import "../src/utils/bigint-json";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { resolverEmpresaYPermisos } from "../src/services/permisos.service";
import { crearApp } from "../src/app";
import { ACCESS_TOKEN_COOKIE } from "../src/utils/cookies";

const resultados: Array<{ ok: boolean; nombre: string; detalle?: string }> = [];
const check = (cond: boolean, nombre: string, detalle?: string) => resultados.push({ ok: cond, nombre, detalle });

const PASSWORD = "E2e-Prueba-Vetria-1!";
const sufijo = Date.now().toString(36);

// CUIT válido de prueba: prefijo 30 + 8 dígitos + dígito verificador.
function cuitPrueba(n: number): string {
  const base = `30${String(90000000 + n)}`;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, p, i) => a + p * Number(base[i]), 0);
  const r = 11 - (suma % 11);
  return base + (r === 11 ? 0 : r === 10 ? 9 : r);
}

class Cliente {
  private cookies = new Map<string, string>();
  private csrf = "";
  constructor(private base: string) {}

  private guardar(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [par, ...attrs] = c.split(";");
      const i = par.indexOf("=");
      const nombre = par.slice(0, i).trim();
      const valor = par.slice(i + 1).trim();
      const borra = valor === "" || attrs.some((a) => /max-age=0/i.test(a)) || attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a));
      if (borra) this.cookies.delete(nombre);
      else this.cookies.set(nombre, valor);
    }
  }

  async iniciar() {
    const r = await fetch(`${this.base}/csrf-token`);
    this.guardar(r);
    this.csrf = ((await r.json()) as { csrfToken: string }).csrfToken;
    return this;
  }

  tiene(nombre: string) {
    return this.cookies.has(nombre);
  }

  async req(metodo: string, ruta: string, opts: { body?: unknown; empresa?: number } = {}) {
    const headers: Record<string, string> = {
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      "x-csrf-token": this.csrf,
    };
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    if (opts.empresa !== undefined) headers["x-empresa-id"] = String(opts.empresa);
    const res = await fetch(`${this.base}${ruta}`, { method: metodo, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    this.guardar(res);
    const texto = await res.text();
    let json: any = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      /* sin cuerpo JSON */
    }
    return { status: res.status, json };
  }
}

const creadosAuth: string[] = [];
const emailsCreados: string[] = [];
const idsGrupos: number[] = [];
const idsEmpresas: number[] = [];

async function main() {
  process.env.FRONTEND_URL ??= "http://localhost:5173";
  const server: Server = await new Promise((resolve) => {
    const s = crearApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // --- Superadmin de prueba (cuenta real en Auth + fila en usuarios) ---------
    const emailSuper = `e2e.super.${sufijo}@vetria-test.invalid`;
    const { data: cuentaSuper, error: errSuper } = await supabaseAdmin().auth.admin.createUser({ email: emailSuper, password: PASSWORD, email_confirm: true });
    if (errSuper || !cuentaSuper.user) throw new Error(`No se pudo crear la cuenta de Auth: ${errSuper?.message}`);
    creadosAuth.push(cuentaSuper.user.id);
    emailsCreados.push(emailSuper);
    await prisma.usuario.create({
      data: { authId: cuentaSuper.user.id, nmusuario: `e2e.super.${sufijo}`, nombreCompleto: "__e2e superadmin", email: emailSuper, esSuperadmin: true, esDemo: true },
    });

    const su = await new Cliente(base).iniciar();
    const login = await su.req("POST", "/auth/login", { body: { identificador: emailSuper, password: PASSWORD } });
    check(login.status === 200 && su.tiene("sb-access-token") && su.tiene("sb-refresh-token"), "Login real: 200 y cookies de sesión seteadas", `HTTP ${login.status}`);
    check(login.json?.usuario?.esSuperadmin === true, "/auth/login devuelve el usuario con esSuperadmin");
    const malLogin = await (await new Cliente(base).iniciar()).req("POST", "/auth/login", { body: { identificador: emailSuper, password: "incorrecta-123" } });
    check(malLogin.status === 401, "Login con contraseña incorrecta da 401", `HTTP ${malLogin.status}`);
    const sesion = await su.req("GET", "/auth/me");
    check(sesion.status === 200 && sesion.json?.usuario?.email === emailSuper, "GET /auth/me con la cookie devuelve al usuario");
    // Token falsificado con el `sub` de un usuario real: lo rechaza Supabase, aunque la base se lea en paralelo.
    const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const falso = `${parte({ alg: "HS256", typ: "JWT" })}.${parte({ sub: cuentaSuper!.user!.id, exp: 4102444800 })}.firma-falsa`;
    const conFalso = await fetch(`${base}/auth/me`, { headers: { cookie: `${ACCESS_TOKEN_COOKIE}=${falso}` } });
    check(conFalso.status === 401, "Un token falsificado con el id de un usuario real da 401", `HTTP ${conFalso.status}`);

    // --- Estructura: grupo A (2 empresas) y grupo B (1 empresa), por HTTP ---------
    const gA = await su.req("POST", "/grupos", { body: { nmgrupo: `__e2e A ${sufijo}` } });
    const gB = await su.req("POST", "/grupos", { body: { nmgrupo: `__e2e B ${sufijo}` } });
    check(gA.status === 201 && gB.status === 201, "Superadmin crea dos grupos");
    idsGrupos.push(gA.json.idgrupo, gB.json.idgrupo);
    const crearEmp = async (idgrupo: number, nm: string, n: number) => {
      const r = await su.req("POST", "/empresas", { body: { idgrupo, nmempresa: nm, razonSocial: `${nm} S.A.`, cuit: cuitPrueba(n) } });
      if (r.status !== 201) throw new Error(`No se pudo crear la empresa ${nm}: HTTP ${r.status} ${JSON.stringify(r.json)}`);
      idsEmpresas.push(r.json.idempresa);
      return r.json.idempresa as number;
    };
    const base_n = Date.now() % 9000000;
    const A1 = await crearEmp(gA.json.idgrupo, `__e2e A1 ${sufijo}`, base_n);
    const A2 = await crearEmp(gA.json.idgrupo, `__e2e A2 ${sufijo}`, base_n + 1);
    const B1 = await crearEmp(gB.json.idgrupo, `__e2e B1 ${sufijo}`, base_n + 2);
    const dup = await su.req("POST", "/empresas", { body: { idgrupo: gA.json.idgrupo, nmempresa: "dup", razonSocial: "dup", cuit: cuitPrueba(base_n) } });
    check(dup.status === 409, "CUIT repetido da 409", `HTTP ${dup.status}`);
    const cuitMal = await su.req("POST", "/empresas", { body: { idgrupo: gA.json.idgrupo, nmempresa: "x", razonSocial: "x", cuit: "30123456780" } });
    check(cuitMal.status === 400, "CUIT con dígito verificador inválido da 400", `HTTP ${cuitMal.status}`);

    const rolesDe = async (idempresa: number) => (await su.req("GET", "/roles", { empresa: idempresa })).json as Array<{ idrol: number; nmrol: string; permisos: string[] }>;
    const [rolesA1, rolesA2, rolesB1] = [await rolesDe(A1), await rolesDe(A2), await rolesDe(B1)];
    check(rolesA1.length === 6 && rolesB1.length === 6, "Cada empresa nueva recibió sus 6 roles clonados (4 base + soporte + administrador de cuenta)");
    const rol = (lista: typeof rolesA1, nm: string) => lista.find((r) => r.nmrol === nm)!;

    // --- Alta de usuarios por HTTP ---------------------------------------------------
    const altaUsuario = async (cliente: Cliente, idempresa: number, nm: string, idrol: number) => {
      // El servicio guarda el email en minúsculas: se busca igual después.
      const email = `e2e.${nm}.${sufijo}@vetria-test.invalid`.toLowerCase();
      const r = await cliente.req("POST", "/usuarios", { empresa: idempresa, body: { nmusuario: `e2e.${nm}.${sufijo}`, nombreCompleto: `__e2e ${nm}`, email, idrol, password: PASSWORD } });
      emailsCreados.push(email);
      return { email, ...r };
    };
    const adminA = await altaUsuario(su, A1, "adminA", rol(rolesA1, "Administrador de empresa").idrol);
    const adminB = await altaUsuario(su, B1, "adminB", rol(rolesB1, "Administrador de empresa").idrol);
    check(adminA.status === 201 && adminB.status === 201, "Superadmin da de alta un admin en cada empresa");
    const cuentaA = await prisma.usuario.findFirst({ where: { email: adminA.email } });
    if (cuentaA?.authId) creadosAuth.push(cuentaA.authId);
    const cuentaB = await prisma.usuario.findFirst({ where: { email: adminB.email } });
    if (cuentaB?.authId) creadosAuth.push(cuentaB.authId);
    check(!!cuentaA?.authId && !!cuentaB?.authId, "El alta crea la cuenta de Auth y enlaza auth_id");

    // --- Sesión del admin de A1 -----------------------------------------------------------
    const ca = await new Cliente(base).iniciar();
    check((await ca.req("POST", "/auth/login", { body: { identificador: adminA.email, password: PASSWORD } })).status === 200, "Admin de A1 inicia sesión");
    const meA = (await ca.req("GET", "/auth/me")).json.usuario;
    check(meA.empresas.length === 1 && meA.empresas[0].idempresa === A1 && meA.empresas[0].permisos.includes("usuarios.crear"), "/auth/me del admin trae solo su empresa con sus permisos");
    check(!meA.empresas[0].permisos.includes("modulos.editar"), "El admin de empresa no tiene permisos de plataforma");

    check((await ca.req("GET", "/usuarios", { empresa: A1 })).status === 200, "Admin lista usuarios de su empresa");
    check((await ca.req("GET", "/usuarios", { empresa: A2 })).status === 403, "Admin de A1 no entra a A2 (otra empresa, mismo grupo)", "403");
    check((await ca.req("GET", "/usuarios", { empresa: B1 })).status === 403, "Admin de A1 no entra a B1 (otro grupo)");
    check((await ca.req("GET", "/usuarios", { empresa: 999999999 })).status === 403, "Empresa inexistente da 403 (no revela cuáles existen)");
    check((await ca.req("GET", "/usuarios", { empresa: A1 })).json.every((u: any) => u.email.endsWith(`${sufijo}@vetria-test.invalid`)), "El listado trae solo usuarios de la empresa");

    // Anti-escalada: no puede dar permisos que no tiene.
    const escalada = await ca.req("POST", "/roles", { empresa: A1, body: { nmrol: "Hacker", permisos: ["modulos.editar"] } });
    check(escalada.status === 403, "No puede crear un rol con un permiso que no tiene", `HTTP ${escalada.status}`);
    const conSuperadmin = await ca.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idgrupo: gA.json.idgrupo, activo: true } });
    check(conSuperadmin.status === 403, "Admin de empresa no puede activar módulos", `HTTP ${conSuperadmin.status}`);
    const altaEmp = await ca.req("POST", "/empresas", { body: { idgrupo: gA.json.idgrupo, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(base_n + 9) } });
    check(altaEmp.status === 403, "Admin de empresa no puede crear empresas (da de alta Vetria: 403)", `HTTP ${altaEmp.status}`);
    const rolAjeno = await ca.req("POST", "/usuarios", { empresa: A1, body: { nmusuario: `e2e.x.${sufijo}`, nombreCompleto: "x", email: `e2e.x.${sufijo}@vetria-test.invalid`, idrol: rol(rolesB1, "Consulta").idrol, password: PASSWORD } });
    check(rolAjeno.status === 400, "No se puede asignar un rol de otra empresa", `HTTP ${rolAjeno.status}`);
    const adoptar = await ca.req("POST", "/usuarios", { empresa: A1, body: { nmusuario: "otro", nombreCompleto: "x", email: adminB.email, idrol: rol(rolesA1, "Consulta").idrol, password: PASSWORD } });
    check(adoptar.status === 409, "Un admin no puede adoptar una cuenta que ya existe en otra empresa", `HTTP ${adoptar.status}`);

    // Cross-tenant: el admin de B1 no ve ni toca a los de A1.
    const cb = await new Cliente(base).iniciar();
    await cb.req("POST", "/auth/login", { body: { identificador: adminB.email, password: PASSWORD } });
    const idAdminA = cuentaA!.idusuario;
    check((await cb.req("GET", `/usuarios/${idAdminA}`, { empresa: B1 })).status === 404, "Pedir un usuario de otra empresa da 404");
    check((await cb.req("PUT", `/usuarios/${idAdminA}`, { empresa: B1, body: { nombreCompleto: "hack", idrol: rol(rolesB1, "Consulta").idrol } })).status === 404, "Editar un usuario de otra empresa da 404");
    check((await cb.req("DELETE", `/usuarios/${idAdminA}`, { empresa: B1 })).status === 404, "Borrar un usuario de otra empresa da 404");
    check((await cb.req("GET", `/empresas/${A1}`)).status === 404, "Pedir una empresa ajena da 404");

    // --- Equipo de Vetria: entra por su cartera, no por membresía ----------------------------------
    const emailEq = `e2e.equipo.${sufijo}@vetria-test.invalid`;
    const altaEq = await su.req("POST", "/equipo", { body: { nmusuario: `e2e.equipo.${sufijo}`, nombreCompleto: "__e2e equipo", email: emailEq, password: PASSWORD, modulos: ["LIQUIDACION"], cartera: { grupos: [], empresas: [A1] } } });
    emailsCreados.push(emailEq);
    const cuentaEq = await prisma.usuario.findFirst({ where: { email: emailEq } });
    if (cuentaEq?.authId) creadosAuth.push(cuentaEq.authId);
    check(altaEq.status === 201, "El superadmin da de alta a un miembro del equipo con una cartera", `HTTP ${altaEq.status} ${JSON.stringify(altaEq.json)}`);
    const ceq = await new Cliente(base).iniciar();
    check((await ceq.req("POST", "/auth/login", { body: { identificador: emailEq, password: PASSWORD } })).status === 200, "El miembro del equipo inicia sesión");
    const meEq = (await ceq.req("GET", "/auth/me")).json.usuario;
    check(meEq.empresas.length === 1 && meEq.empresas[0].idempresa === A1 && meEq.empresas[0].acceso === "equipo" && meEq.grupos.length === 0, "/auth/me: solo A1, con acceso 'equipo' y sin grupos de membresía");
    check(meEq.equipo?.modulos.join() === "LIQUIDACION" && meEq.equipo.cartera.empresas[0].idempresa === A1 && meEq.esSuperadmin === false, "/auth/me: trae `equipo` con su cartera y módulos");
    check((await ceq.req("GET", "/usuarios", { empresa: A2 })).status === 403 && (await ceq.req("GET", "/usuarios", { empresa: B1 })).status === 403, "Fuera de su cartera: 403 (también otra empresa del mismo grupo)");
    check((await ceq.req("GET", "/equipo")).status === 403 && (await ceq.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idempresa: A1, activo: true } })).status === 403, "El miembro del equipo no administra el equipo ni activa módulos (403)");

    // --- Operador con rol Consulta + excepción DENY --------------------------------------------
    const op = await altaUsuario(ca, A1, "operador", rol(rolesA1, "Consulta").idrol);
    check(op.status === 201, "El admin da de alta un usuario con rol Consulta", `HTTP ${op.status} ${JSON.stringify(op.json)}`);
    const cuentaOp = await prisma.usuario.findFirst({ where: { email: op.email } });
    if (cuentaOp?.authId) creadosAuth.push(cuentaOp.authId);
    const co = await new Cliente(base).iniciar();
    check((await co.req("POST", "/auth/login", { body: { identificador: op.email, password: PASSWORD } })).status === 200, "El nuevo usuario inicia sesión");
    check((await co.req("GET", "/usuarios", { empresa: A1 })).status === 403, "Sin 'usuarios.ver' el operador recibe 403");
    check((await co.req("POST", "/usuarios", { empresa: A1, body: {} })).status === 403, "Sin 'usuarios.crear' el operador recibe 403 (antes de validar el cuerpo)");
    const permisosOp = async () => (await resolverEmpresaYPermisos(cuentaOp!.idusuario, A1))?.permisos ?? new Set<string>();
    check((await permisosOp()).has("legajos.ver"), "Consulta ve legajos");
    const deny = await ca.req("PUT", `/usuarios/${cuentaOp!.idusuario}/permisos`, { empresa: A1, body: { clave: "legajos.ver", tipo: "DENY" } });
    check(deny.status === 204 && !(await permisosOp()).has("legajos.ver"), "Una excepción DENY le saca el permiso que el rol le daba");
    const allowEscalada = await ca.req("PUT", `/usuarios/${cuentaOp!.idusuario}/permisos`, { empresa: A1, body: { clave: "modulos.editar", tipo: "ALLOW" } });
    check(allowEscalada.status === 403, "No puede dar ALLOW de un permiso que no tiene", `HTTP ${allowEscalada.status}`);
    await ca.req("PUT", `/usuarios/${cuentaOp!.idusuario}/permisos`, { empresa: A1, body: { clave: "legajos.ver", tipo: null } });
    check((await permisosOp()).has("legajos.ver"), "Quitar la excepción devuelve el permiso del rol");

    // --- Cascada de roles --------------------------------------------------------------------------
    const rx = await ca.req("POST", "/roles", { empresa: A1, body: { nmrol: "Rol X", permisos: ["legajos.ver", "novedades.ver"] } });
    check(rx.status === 201, "El admin crea un rol propio con permisos que tiene");
    const u1 = await altaUsuario(ca, A1, "u1", rx.json.idrol);
    const u2 = await altaUsuario(ca, A1, "u2", rx.json.idrol);
    for (const e of [u1.email, u2.email]) {
      const c = await prisma.usuario.findFirst({ where: { email: e } });
      if (c?.authId) creadosAuth.push(c.authId);
    }
    const idU1 = (await prisma.usuario.findFirst({ where: { email: u1.email } }))!.idusuario;
    const permsDe = async (id: number) => [...((await resolverEmpresaYPermisos(id, A1))?.permisos ?? [])].sort().join(",");
    check((await permsDe(idU1)) === "legajos.ver,novedades.ver", "Rol X da legajos.ver y novedades.ver");

    // Cascada desactivada: los usuarios conservan la versión vieja.
    const sinCascada = await ca.req("PUT", `/roles/${rx.json.idrol}`, { empresa: A1, body: { nmrol: "Rol X", permisos: ["legajos.ver"], aplicarACascada: false } });
    check(sinCascada.status === 200 && (await permsDe(idU1)) === "legajos.ver,novedades.ver", "Con cascada desactivada los usuarios quedan congelados en la versión vieja", await permsDe(idU1));
    const nuevoSin = await altaUsuario(ca, A1, "u3", rx.json.idrol);
    const c3 = await prisma.usuario.findFirst({ where: { email: nuevoSin.email } });
    if (c3?.authId) creadosAuth.push(c3.authId);
    check((await permsDe(c3!.idusuario)) === "legajos.ver", "Un usuario nuevo del rol arranca en vivo (versión nueva)", await permsDe(c3!.idusuario));
    // Cascada activada: todos quedan al día, incluso los congelados.
    const conCascada = await ca.req("PUT", `/roles/${rx.json.idrol}`, { empresa: A1, body: { nmrol: "Rol X", permisos: ["legajos.ver", "periodos.ver"], aplicarACascada: true } });
    check(conCascada.status === 200 && (await permsDe(idU1)) === "legajos.ver,periodos.ver", "Con cascada activada los congelados vuelven al día", await permsDe(idU1));
    const sinNada = await ca.req("PUT", `/roles/${rx.json.idrol}`, { empresa: A1, body: { nmrol: "Rol X", permisos: ["legajos.ver", "periodos.ver"], aplicarACascada: true } });
    check(sinNada.json?.cambios === false, "Guardar un rol sin cambios no hace nada");
    check((await ca.req("DELETE", `/roles/${rx.json.idrol}`, { empresa: A1 })).status === 409, "No se puede borrar un rol asignado");
    const propioRol = await ca.req("PUT", `/roles/${rol(rolesA1, "Administrador de empresa").idrol}`, { empresa: A1, body: { nmrol: "Administrador de empresa", permisos: ["usuarios.ver"], aplicarACascada: true } });
    check(propioRol.status === 400, "El admin no puede sacarle 'roles.editar' al rol que usa", `HTTP ${propioRol.status}`);

    // --- Quitar de la empresa ---------------------------------------------------------------------------
    check((await ca.req("DELETE", `/usuarios/${cuentaOp!.idusuario}`, { empresa: A1 })).status === 204, "El admin saca al operador de la empresa");
    check((await co.req("GET", "/auth/me")).status === 200, "El operador sigue siendo un usuario válido del sistema");
    check((await co.req("GET", "/usuarios", { empresa: A1 })).status === 403, "Pero ya no entra a la empresa de la que lo sacaron");
    check((await ca.req("DELETE", `/usuarios/${idAdminA}`, { empresa: A1 })).status === 403, "Nadie puede quitarse a sí mismo de la empresa");

    // --- Módulos activables -------------------------------------------------------------------------------
    check(JSON.stringify((await ca.req("GET", "/modulos/activos", { empresa: A1 })).json) === "[]", "Sin activaciones no hay módulos activos");
    const act = await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idgrupo: gA.json.idgrupo, activo: true } });
    check(act.status === 200, "Superadmin activa un módulo para el grupo");
    check(JSON.stringify((await ca.req("GET", "/modulos/activos", { empresa: A1 })).json) === '["LEGAJOS"]', "La empresa del grupo ve el módulo activo");
    check(JSON.stringify((await cb.req("GET", "/modulos/activos", { empresa: B1 })).json) === "[]", "La empresa de otro grupo no lo ve");
    await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idempresa: A1, activo: false } });
    check(JSON.stringify((await ca.req("GET", "/modulos/activos", { empresa: A1 })).json) === "[]", "El override de empresa apaga el módulo del grupo");
    check((await cb.req("GET", `/modulos/grupos/${gA.json.idgrupo}/activaciones`)).status === 404, "Un admin de otro grupo no ve las activaciones de este (404)");

    // --- Auditoría ---------------------------------------------------------------------------------------------------
    const aud = await ca.req("GET", "/auditoria", { empresa: A1 });
    check(aud.status === 200 && aud.json.items.length >= 8, "La auditoría de A1 registra las altas y cambios", `${aud.json?.items?.length} registros`);
    check(aud.json.items.every((r: any) => r.idempresa === A1), "La auditoría de A1 trae solo registros de A1");
    check(aud.json.items.some((r: any) => r.modulo === "Roles" && r.accion === "MODIFICACION"), "Queda registrada la edición del rol");
    check((await cb.req("GET", "/auditoria", { empresa: B1 })).json.items.every((r: any) => r.idempresa === B1), "La auditoría de B1 no incluye lo de A1");

    // --- Logout ----------------------------------------------------------------------------------------------------------
    check((await ca.req("POST", "/auth/logout")).status === 200 && !ca.tiene("sb-access-token"), "Logout limpia las cookies de sesión");
    check((await ca.req("GET", "/auth/me")).status === 401, "Tras el logout /auth/me da 401");
    // El logout cierra solo la sesión actual: otra sesión de la misma cuenta sigue viva.
    const adminEmail = adminB.email;
    const s1 = await new Cliente(base).iniciar();
    const s2 = await new Cliente(base).iniciar();
    await s1.req("POST", "/auth/login", { body: { identificador: adminEmail, password: PASSWORD } });
    await s2.req("POST", "/auth/login", { body: { identificador: adminEmail, password: PASSWORD } });
    await s1.req("POST", "/auth/logout");
    check((await s1.req("GET", "/auth/me")).status === 401 && (await s2.req("GET", "/auth/me")).status === 200, "El logout cierra solo la sesión actual, no las otras de la cuenta");
    await s2.req("POST", "/auth/logout-todos");
    check((await s2.req("GET", "/auth/me")).status === 401, "/auth/logout-todos cierra la sesión");
  } finally {
    await new Promise((r) => server.close(r));
    mostrar();
    await limpiar();
  }
}

// Se imprime siempre (también si algo explotó a mitad de camino).
function mostrar() {
  const fallas = resultados.filter((r) => !r.ok);
  for (const r of resultados) console.log(`${r.ok ? "OK  " : "FALLA"} ${r.nombre}${r.detalle ? `  (${r.detalle})` : ""}`);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} verificaciones OK`);
  if (fallas.length) process.exitCode = 1;
}

// Borra todo lo creado: cuentas de Auth y filas (en orden de dependencias). Los
// registros de auditoría quedan, desvinculados (idusuario_actor e idempresa pasan a NULL).
async function limpiar() {
  try {
    const usuarios = await prisma.usuario.findMany({ where: { email: { in: emailsCreados } }, select: { idusuario: true, authId: true } });
    const ids = usuarios.map((u) => u.idusuario);
    const auth = new Set([...creadosAuth, ...usuarios.map((u) => u.authId).filter((x): x is string => !!x)]);
    const roles = await prisma.rol.findMany({ where: { idempresa: { in: idsEmpresas } }, select: { idrol: true } });
    const idsRoles = roles.map((r) => r.idrol);
    await prisma.$transaction(
      [
        prisma.usuarioPermisoCongelado.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: idsEmpresas } }] } }),
        prisma.usuarioEmpresaPermiso.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: idsEmpresas } }] } }),
        prisma.usuarioEmpresa.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: idsEmpresas } }] } }),
        prisma.usuarioGrupo.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idgrupo: { in: idsGrupos } }] } }),
        prisma.equipoCartera.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idgrupo: { in: idsGrupos } }, { idempresa: { in: idsEmpresas } }] } }),
        prisma.equipoModulo.deleteMany({ where: { idusuario: { in: ids } } }),
        prisma.equipoMiembro.deleteMany({ where: { idusuario: { in: ids } } }),
        prisma.moduloActivo.deleteMany({ where: { OR: [{ idgrupo: { in: idsGrupos } }, { idempresa: { in: idsEmpresas } }] } }),
        prisma.rolPermiso.deleteMany({ where: { idrol: { in: idsRoles } } }),
        prisma.rol.deleteMany({ where: { idrol: { in: idsRoles } } }),
        prisma.empresa.deleteMany({ where: { idempresa: { in: idsEmpresas } } }),
        prisma.empresaGrupo.deleteMany({ where: { idgrupo: { in: idsGrupos } } }),
        prisma.usuario.deleteMany({ where: { idusuario: { in: ids } } }),
      ],
      {}
    );
    for (const id of auth) await supabaseAdmin().auth.admin.deleteUser(id).catch(() => undefined);
    console.log(`\nLimpieza: ${auth.size} cuentas de Auth, ${ids.length} usuarios, ${idsEmpresas.length} empresas y ${idsGrupos.length} grupos borrados.`);
  } catch (e) {
    console.error("\nNO se pudo limpiar del todo:", (e as Error).message);
    console.error(`Quedaron datos con el sufijo ${sufijo}: usuarios *.${sufijo}@vetria-test.invalid, empresas "__e2e ... ${sufijo}".`);
    process.exitCode = 1;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
