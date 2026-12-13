// Verificación del ACCESO contra la base real y los datos demo (npm run demo:cargar):
// membresías, permisos (DENY gana), módulos por empresa, aislamiento entre
// empresas en los services, auditoría por empresa, clonado de roles y el borde
// HTTP (sin sesión, sin CSRF). No deja datos: lo que crea corre en una
// transacción que se revierte.
//
// Uso: npm run db:acceso

import "dotenv/config";
import "../src/utils/bigint-json";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { crearCliente } from "./cliente-prisma";
import { prisma } from "../src/services/prisma";
import { resolverAccesoEmpresas, resolverEmpresaYPermisos, empresasConPermiso } from "../src/services/permisos.service";
import { modulosActivosDeEmpresa } from "../src/services/modulos.service";
import { listarEmpresas, obtenerEmpresa, clonarRolesPlantilla } from "../src/services/empresas.service";
import { listarGrupos } from "../src/services/grupos.service";
import { listarUsuariosDeEmpresa, listarRolesDeEmpresa } from "../src/services/lectura.service";
import { listarActividad } from "../src/services/auditoria.service";
import { crearApp } from "../src/app";

const resultados: Array<{ ok: boolean; nombre: string; detalle?: string }> = [];
const check = (cond: boolean, nombre: string, detalle?: string) => resultados.push({ ok: cond, nombre, detalle });
const lista = (s: Iterable<unknown>) => [...s].join(",");

class Revertir extends Error {}

async function main() {
  const usuario = async (nm: string) => {
    const u = await prisma.usuario.findFirst({ where: { nmusuario: nm } });
    if (!u) throw new Error(`Falta el usuario demo ${nm}: correr npm run demo:cargar`);
    return u;
  };
  const empresa = async (nm: string) => {
    const e = await prisma.empresa.findFirst({ where: { nmempresa: nm } });
    if (!e) throw new Error(`Falta la empresa demo ${nm}`);
    return e;
  };
  const [adminEstudio, liqNorte, adminCom] = await Promise.all([usuario("admin.estudio"), usuario("liquidador.norte"), usuario("admin.comercio")]);
  const [norte, sur, com] = await Promise.all([empresa("Transporte Norte DEMO"), empresa("Transporte Sur DEMO"), empresa("Comercio DEMO")]);

  // --- Acceso a empresas ------------------------------------------------------
  const aEstudio = await resolverAccesoEmpresas(adminEstudio.idusuario, false);
  check(aEstudio.has(norte.idempresa) && aEstudio.has(sur.idempresa) && !aEstudio.has(com.idempresa), "Admin de grupo accede a las empresas de su holding y a ninguna de otro grupo", lista(aEstudio.keys()));
  const aLiq = await resolverAccesoEmpresas(liqNorte.idusuario, false);
  check(aLiq.size === 1 && aLiq.has(norte.idempresa), "Usuario de una empresa accede solo a esa empresa", lista(aLiq.keys()));
  const aCom = await resolverAccesoEmpresas(adminCom.idusuario, false);
  check(aCom.size === 1 && aCom.has(com.idempresa), "Admin de la empresa del otro grupo accede solo a la suya", lista(aCom.keys()));

  // --- Equipo de Vetria: cartera y módulos (cuenta demo equipo.vetria, de npm run accesos:local) -----------
  const equipo = await prisma.usuario.findFirst({ where: { nmusuario: "equipo.vetria" } });
  if (!equipo) {
    console.log("(omitido: falta el usuario demo equipo.vetria; correr npm run accesos:local)");
  } else {
    const aEq = await resolverAccesoEmpresas(equipo.idusuario, false);
    check(aEq.has(norte.idempresa) && aEq.has(com.idempresa) && !aEq.has(sur.idempresa) && aEq.size === 2, "Equipo: ve las empresas de su cartera (Norte y Comercio) y NO Sur", lista(aEq.keys()));
    check((await resolverAccesoEmpresas(equipo.idusuario, false, { soloMembresia: true })).size === 0, "Equipo: no es miembro de ninguna empresa (entra por la cartera)");
    const rN = await resolverEmpresaYPermisos(equipo.idusuario, norte.idempresa);
    check(!!rN?.equipo && rN.equipo.soloLectura === false && rN.permisos.has("liquidaciones.calcular") && !rN.permisos.has("reportes.ver"), "Equipo en Norte (tercerizada): opera, sin los permisos de módulos que no tiene");
    const rC = await resolverEmpresaYPermisos(equipo.idusuario, com.idempresa);
    check(!!rC?.equipo && rC.equipo.soloLectura === true && [...rC.permisos].every((p) => p.endsWith(".ver") || p === "legajos.ver_remuneracion"), "Equipo en Comercio (autogestión): solo lectura");
    check((await resolverEmpresaYPermisos(equipo.idusuario, sur.idempresa)) === null, "Equipo: Sur (fuera de la cartera) no resuelve nada");
    check((await listarEmpresas(equipo)).map((e) => e.idempresa).sort().join() === [norte.idempresa, com.idempresa].sort().join(), "Equipo: listarEmpresas solo trae su cartera");
    let e404eq: unknown;
    await obtenerEmpresa(equipo, sur.idempresa).catch((e) => (e404eq = e));
    check((e404eq as { statusCode?: number } | undefined)?.statusCode === 404, "Equipo: pedir Sur da 404");
    check((await listarGrupos(equipo)).length === 2, "Equipo: listarGrupos trae los dos grupos de su cartera");
    check(!(await listarUsuariosDeEmpresa(norte.idempresa)).some((u) => u.idusuario === equipo.idusuario), "Equipo: no figura entre los usuarios de la empresa del cliente");
    check(!(await empresasConPermiso(equipo.idusuario, false, "reportes.ver")).length, "Equipo: empresasConPermiso respeta los módulos recortados");
  }

  // --- Permisos: rol, DENY gana, no hay acceso cruzado ---------------------------
  const pEstudioNorte = await resolverEmpresaYPermisos(adminEstudio.idusuario, norte.idempresa);
  check(!!pEstudioNorte?.permisos.has("legajos.ver") && !pEstudioNorte.permisos.has("empresas.crear") && !pEstudioNorte.permisos.has("modulos.editar"),
    "Admin de grupo hereda permisos de la plantilla, sin permisos de plataforma");
  const pLiqNorte = await resolverEmpresaYPermisos(liqNorte.idusuario, norte.idempresa);
  check(!!pLiqNorte?.permisos.has("liquidaciones.cerrar") && !!pLiqNorte.permisos.has("legajos.ver"), "Liquidador tiene los permisos de su rol");
  check(!!pLiqNorte && !pLiqNorte.permisos.has("legajos.ver_datos_bancarios"), "DENY puntual gana sobre el rol (sin datos bancarios)");
  check((await resolverEmpresaYPermisos(liqNorte.idusuario, sur.idempresa)) === null, "Usuario de Norte no resuelve nada en Sur");
  check((await resolverEmpresaYPermisos(adminCom.idusuario, norte.idempresa)) === null, "Admin de Comercio no resuelve nada en Norte");
  check((await resolverEmpresaYPermisos(adminEstudio.idusuario, com.idempresa)) === null, "Admin de grupo no resuelve nada en una empresa de otro grupo");
  check((await empresasConPermiso(adminEstudio.idusuario, false, "liquidaciones.cerrar")).length === 2, "empresasConPermiso devuelve solo las empresas donde el permiso aplica");

  // --- Módulos activos (empresa > grupo > apagado) ---------------------------------
  const mNorte = await modulosActivosDeEmpresa(norte.idempresa);
  const mSur = await modulosActivosDeEmpresa(sur.idempresa);
  const mCom = await modulosActivosDeEmpresa(com.idempresa);
  check(mNorte.has("IMPORTACION") && mNorte.has("LIQUIDACION") && !mNorte.has("RRHH"), "Norte hereda los módulos de su grupo", lista(mNorte));
  check(!mSur.has("IMPORTACION") && mSur.has("LIQUIDACION"), "El override de empresa apaga IMPORTACION en Sur aunque el grupo la tenga", lista(mSur));
  check(mCom.has("LEGAJOS") && !mCom.has("IMPORTACION") && !mCom.has("REPORTES"), "Comercio tiene solo lo de su cuenta", lista(mCom));

  // --- Aislamiento en los services --------------------------------------------------
  const eVistasEstudio = await listarEmpresas(adminEstudio);
  check(eVistasEstudio.length === 2 && !eVistasEstudio.some((e) => e.idempresa === com.idempresa), "listarEmpresas no incluye empresas de otro grupo");
  check((await listarEmpresas(adminCom)).every((e) => e.idempresa === com.idempresa), "listarEmpresas de un usuario de empresa devuelve solo la suya");
  let e404: unknown;
  await obtenerEmpresa(adminCom, norte.idempresa).catch((e) => (e404 = e));
  check((e404 as { statusCode?: number } | undefined)?.statusCode === 404, "Pedir una empresa ajena da 404 (no 403)");
  const gruposCom = await listarGrupos(adminCom);
  check(gruposCom.length === 1 && gruposCom[0].nmgrupo.startsWith("Comercio"), "listarGrupos no muestra grupos de otras cuentas");
  const usuariosNorte = await listarUsuariosDeEmpresa(norte.idempresa);
  check(usuariosNorte.some((u) => u.idusuario === liqNorte.idusuario) && !usuariosNorte.some((u) => u.idusuario === adminCom.idusuario), "listarUsuariosDeEmpresa filtra por empresa", lista(usuariosNorte.map((u) => u.nmusuario)));
  const rolesNorte = await listarRolesDeEmpresa(norte.idempresa);
  const rolesNorteIds = new Set((await prisma.rol.findMany({ where: { idempresa: norte.idempresa, deletedAt: null } })).map((r) => r.idrol));
  check(rolesNorte.length === 6 && rolesNorteIds.size === 6 && rolesNorte.some((r) => r.nmrol === "Colaborador") && !rolesNorte.some((r) => r.nmrol === "Equipo de Vetria"), "Norte tiene sus 6 roles propios (copias de las plantillas de empresa, con Colaborador y sin el del equipo)");

  // --- Auditoría por empresa -------------------------------------------------------
  const audNorte = await listarActividad({ idempresas: [norte.idempresa] });
  const audCom = await listarActividad({ idempresas: [com.idempresa] });
  check(audNorte.items.length >= 2 && audNorte.items.every((r) => r.idempresa === norte.idempresa), "La auditoría de Norte solo trae registros de Norte", `${audNorte.items.length} registros`);
  check(audCom.items.length === 0, "La auditoría de Comercio no ve la de Norte");
  check(audNorte.items.some((r) => r.accion === "CONSULTA_SENSIBLE"), "Hay registros de consulta sensible");

  // --- Clonado de roles al crear una empresa (en una transacción que se revierte) ---
  try {
    const cliente = crearCliente();
    await cliente.$transaction(
      async (tx) => {
        const g = await tx.empresaGrupo.create({ data: { nmgrupo: "__acceso grupo", esDemo: true } });
        const e = await tx.empresa.create({ data: { idgrupo: g.idgrupo, nmempresa: "__acceso", razonSocial: "__acceso", cuit: "30999999999", esDemo: true } });
        await clonarRolesPlantilla(e.idempresa, tx);
        const roles = await tx.rol.findMany({ where: { idempresa: e.idempresa }, include: { rolPermisos: true } });
        const plantillas = await tx.rol.findMany({ where: { idempresa: null, deletedAt: null, ambito: "EMPRESA" }, include: { rolPermisos: true } });
        const igual = plantillas.every((p) => {
          const clon = roles.find((r) => r.nmrol === p.nmrol);
          return clon && clon.rolPermisos.length === p.rolPermisos.length;
        });
        check(roles.length === plantillas.length && igual, "Al crear una empresa se clonan los roles plantilla con todos sus permisos", `${roles.length} roles`);
        throw new Revertir();
      },
      { timeout: 120_000, maxWait: 20_000 }
    ).catch((e) => {
      if (!(e instanceof Revertir)) throw e;
    });
    await cliente.$disconnect();
  } catch (e) {
    check(false, "Clonado de roles al crear empresa", (e as Error).message);
  }

  // --- Borde HTTP (sin sesión real: no hay cuentas de Supabase Auth en el demo) ---------
  process.env.FRONTEND_URL ??= "http://localhost:5173";
  const server: Server = await new Promise((resolve) => {
    const s = crearApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const salud = await fetch(`${base}/health`);
    check(salud.status === 200, "GET /health responde 200");
    for (const ruta of ["/empresas", "/grupos", "/usuarios", "/roles", "/auditoria", "/modulos/activos", "/auth/me"]) {
      const r = await fetch(`${base}${ruta}`);
      check(r.status === 401, `GET ${ruta} sin sesión da 401`, `HTTP ${r.status}`);
    }
    const sinCsrf = await fetch(`${base}/empresas`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    check(sinCsrf.status === 403, "POST sin token CSRF da 403", `HTTP ${sinCsrf.status}`);
    const ruta404 = await fetch(`${base}/no-existe`);
    check(ruta404.status === 401, "Ruta inexistente sin sesión da 401 (no revela qué rutas existen)", `HTTP ${ruta404.status}`);
    const tokenRes = await fetch(`${base}/csrf-token`);
    const cookie = tokenRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const { csrfToken } = (await tokenRes.json()) as { csrfToken: string };
    const conCsrf = await fetch(`${base}/empresas`, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrfToken, cookie }, body: "{}" });
    check(conCsrf.status === 401, "POST con CSRF válido pero sin sesión da 401", `HTTP ${conCsrf.status}`);
  } finally {
    await new Promise((r) => server.close(r));
  }

  const fallas = resultados.filter((r) => !r.ok);
  for (const r of resultados) console.log(`${r.ok ? "OK  " : "FALLA"} ${r.nombre}${r.detalle ? `  (${r.detalle})` : ""}`);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} verificaciones OK`);
  if (fallas.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

