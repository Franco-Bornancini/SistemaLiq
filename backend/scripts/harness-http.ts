// Entorno compartido de las pruebas de punta a punta por HTTP con cuentas REALES
// de Supabase Auth: cliente con cookies + CSRF, alta de un superadmin, dos grupos,
// empresas y usuarios con distintos roles, y una limpieza que borra todo lo creado.
//
// Lo único que no se borra son los registros de auditoría (insert-only por diseño):
// quedan desvinculados de empresa y usuario. Requiere SUPABASE_SERVICE_ROLE_KEY.

import "dotenv/config";
import "../src/utils/bigint-json";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { crearApp } from "../src/app";

export const PASSWORD = "E2e-Prueba-Vetria-1!";
export const sufijo = Date.now().toString(36);

export const resultados: Array<{ ok: boolean; nombre: string; detalle?: string }> = [];
export const check = (cond: boolean, nombre: string, detalle?: string) => resultados.push({ ok: cond, nombre, detalle });

export function mostrar() {
  const fallas = resultados.filter((r) => !r.ok);
  for (const r of resultados) console.log(`${r.ok ? "OK  " : "FALLA"} ${r.nombre}${r.detalle ? `  (${r.detalle})` : ""}`);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} verificaciones OK`);
  if (fallas.length) process.exitCode = 1;
}

// CUIT/CUIL válido de prueba: prefijo + 8 dígitos + dígito verificador.
export function cuitPrueba(n: number, prefijo = "30"): string {
  const base = `${prefijo}${String(90000000 + (n % 9000000))}`;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, p, i) => a + p * Number(base[i]), 0);
  const r = 11 - (suma % 11);
  return base + (r === 11 ? 0 : r === 10 ? 9 : r);
}

export class Cliente {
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

  // Pedido con cuerpo ya armado (multipart): no fija content-type, lo pone fetch con el boundary.
  async reqRaw(metodo: string, ruta: string, opts: { cuerpo: FormData; empresa?: number }) {
    const headers: Record<string, string> = { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), "x-csrf-token": this.csrf };
    if (opts.empresa !== undefined) headers["x-empresa-id"] = String(opts.empresa);
    const res = await fetch(`${this.base}${ruta}`, { method: metodo, headers, body: opts.cuerpo });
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

// Subida multipart (campo "archivo" + campos de texto), como la hace el navegador.
export async function subir(c: Cliente, base: string, ruta: string, campos: Record<string, string>, archivo: { nombre: string; contenido: Buffer | Uint8Array; tipo?: string } | null, empresa: number) {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.append(k, v);
  if (archivo) form.append("archivo", new Blob([archivo.contenido as BlobPart], { type: archivo.tipo ?? "application/octet-stream" }), archivo.nombre);
  return c.reqRaw("POST", ruta, { cuerpo: form, empresa });
}

export const creadosAuth: string[] = [];
export const emailsCreados: string[] = [];
export const idsGrupos: number[] = [];
export const idsEmpresas: number[] = [];
export const idsConvenios: number[] = [];
// Limpiezas propias de cada prueba (p. ej. convenios, conceptos y escalas de prueba): corren antes de borrar los convenios.
export const limpiezasExtra: Array<() => Promise<void>> = [];

export interface Entorno {
  base: string;
  server: Server;
  su: Cliente;
  grupoA: number;
  grupoB: number;
  A1: number;
  B1: number;
  rol: (idempresa: number, nombre: string) => number;
  alta: (cliente: Cliente, idempresa: number, nm: string, idrol: number) => Promise<{ email: string; status: number; json: any; idusuario: number }>;
  login: (email: string) => Promise<Cliente>;
}

export async function crearEntorno(): Promise<Entorno> {
  process.env.FRONTEND_URL ??= "http://localhost:5173";
  const server: Server = await new Promise((resolve) => {
    const s = crearApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const emailSuper = `e2e.super.${sufijo}@vetria-test.invalid`;
  const { data, error } = await supabaseAdmin().auth.admin.createUser({ email: emailSuper, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw new Error(`No se pudo crear la cuenta de Auth: ${error?.message}`);
  creadosAuth.push(data.user.id);
  emailsCreados.push(emailSuper);
  await prisma.usuario.create({ data: { authId: data.user.id, nmusuario: `e2e.super.${sufijo}`, nombreCompleto: "__e2e superadmin", email: emailSuper, esSuperadmin: true, esDemo: true } });

  const su = await new Cliente(base).iniciar();
  if ((await su.req("POST", "/auth/login", { body: { identificador: emailSuper, password: PASSWORD } })).status !== 200) throw new Error("No inició sesión el superadmin de prueba");

  const gA = await su.req("POST", "/grupos", { body: { nmgrupo: `__e2e A ${sufijo}` } });
  const gB = await su.req("POST", "/grupos", { body: { nmgrupo: `__e2e B ${sufijo}` } });
  idsGrupos.push(gA.json.idgrupo, gB.json.idgrupo);
  const n = Date.now() % 9000000;
  const crearEmp = async (idgrupo: number, nm: string, k: number) => {
    const r = await su.req("POST", "/empresas", { body: { idgrupo, nmempresa: nm, razonSocial: `${nm} S.A.`, cuit: cuitPrueba(n + k) } });
    if (r.status !== 201) throw new Error(`No se pudo crear la empresa ${nm}: HTTP ${r.status} ${JSON.stringify(r.json)}`);
    idsEmpresas.push(r.json.idempresa);
    return r.json.idempresa as number;
  };
  const A1 = await crearEmp(gA.json.idgrupo, `__e2e A1 ${sufijo}`, 0);
  const B1 = await crearEmp(gB.json.idgrupo, `__e2e B1 ${sufijo}`, 1);

  const roles = new Map<string, number>();
  for (const e of [A1, B1]) {
    for (const r of (await su.req("GET", "/roles", { empresa: e })).json as Array<{ idrol: number; nmrol: string }>) roles.set(`${e}:${r.nmrol}`, r.idrol);
  }

  return {
    base,
    server,
    su,
    grupoA: gA.json.idgrupo,
    grupoB: gB.json.idgrupo,
    A1,
    B1,
    rol: (e, nm) => roles.get(`${e}:${nm}`)!,
    alta: async (cliente, idempresa, nm, idrol) => {
      const email = `e2e.${nm}.${sufijo}@vetria-test.invalid`.toLowerCase();
      const r = await cliente.req("POST", "/usuarios", { empresa: idempresa, body: { nmusuario: `e2e.${nm}.${sufijo}`, nombreCompleto: `__e2e ${nm}`, email, idrol, password: PASSWORD } });
      emailsCreados.push(email);
      const u = await prisma.usuario.findFirst({ where: { email } });
      if (u?.authId) creadosAuth.push(u.authId);
      return { email, ...r, idusuario: u?.idusuario ?? 0 };
    },
    login: async (email) => {
      const c = await new Cliente(base).iniciar();
      const r = await c.req("POST", "/auth/login", { body: { identificador: email, password: PASSWORD } });
      if (r.status !== 200) throw new Error(`No inició sesión ${email}: HTTP ${r.status}`);
      return c;
    },
  };
}

// Alta de un miembro del equipo de Vetria por la API del superadmin (la cuenta de Auth y el usuario se
// borran al limpiar). `config`: { modulos, cartera: { grupos, empresas }, puedeGestionarEmpresas?, puedeGestionarGrupos? }.
export async function altaMiembro(su: Cliente, nm: string, config: object) {
  const email = `e2e.${nm}.${sufijo}@vetria-test.invalid`.toLowerCase();
  const r = await su.req("POST", "/equipo", { body: { nmusuario: `e2e.${nm}.${sufijo}`, nombreCompleto: `__e2e ${nm}`, email, password: PASSWORD, ...config } });
  emailsCreados.push(email);
  const u = await prisma.usuario.findFirst({ where: { email } });
  if (u?.authId) creadosAuth.push(u.authId);
  if (u) await prisma.usuario.update({ where: { idusuario: u.idusuario }, data: { esDemo: true } });
  return { email, ...r, idusuario: u?.idusuario ?? 0 };
}

// Borra todo lo creado, en orden de dependencias. Los períodos cerrados se reabren
// primero (con su registro de reapertura) porque un trigger impide borrar las
// novedades de un período cerrado. La auditoría queda, desvinculada.
export async function limpiar(entorno?: Entorno) {
  try {
    if (entorno) await new Promise((r) => entorno.server.close(r));
    const usuarios = await prisma.usuario.findMany({ where: { email: { in: emailsCreados } }, select: { idusuario: true, authId: true } });
    const ids = usuarios.map((u) => u.idusuario);
    const auth = new Set([...creadosAuth, ...usuarios.map((u) => u.authId).filter((x): x is string => !!x)]);
    const E = idsEmpresas;
    const G = idsGrupos;
    const enE = E.length ? E : [0];

    if (ids.length && E.length) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO periodo_reaperturas (idperiodo, idusuario, motivo) SELECT idperiodo, ${ids[0]}, 'limpieza de pruebas' FROM periodos WHERE estado = 'CERRADO' AND idempresa = ANY($1::int[])`,
        enE
      );
      await prisma.$executeRawUnsafe(`UPDATE periodos SET estado = 'ABIERTO' WHERE estado = 'CERRADO' AND idempresa = ANY($1::int[])`, enE);
    }
    const porEmpresa = (tabla: string) => prisma.$executeRawUnsafe(`DELETE FROM ${tabla} WHERE idempresa = ANY($1::int[])`, enE);
    await prisma.$executeRawUnsafe(`DELETE FROM importacion_errores WHERE idimportacion IN (SELECT idimportacion FROM importaciones WHERE idempresa = ANY($1::int[]))`, enE);
    await prisma.$executeRawUnsafe(`DELETE FROM periodo_reaperturas WHERE idperiodo IN (SELECT idperiodo FROM periodos WHERE idempresa = ANY($1::int[]))`, enE);
    await prisma.$executeRawUnsafe(`DELETE FROM recibos WHERE idempresa = ANY($1::int[])`, enE);
    // Una liquidación cerrada o anulada es inmutable POR DISEÑO (triggers). Para limpiar los datos de
    // prueba se desactivan sus triggers dentro de UNA transacción que solo toca las empresas de prueba
    // (el DDL es transaccional: si algo falla, los triggers quedan activos).
    const disparadores = ["liquidaciones.liquidaciones_inmutable_trg", "liquidacion_legajos.liquidacion_legajos_inmutable_trg", "liquidacion_items.liquidacion_items_inmutable_trg", "liquidacion_bases.liquidacion_bases_inmutable_trg"].map((x) => x.split("."));
    if (E.length) {
      await prisma.$transaction([
        ...disparadores.map(([t, d]) => prisma.$executeRawUnsafe(`ALTER TABLE ${t} DISABLE TRIGGER ${d}`)),
        prisma.$executeRawUnsafe(`DELETE FROM liquidacion_reaperturas WHERE idliquidacion IN (SELECT idliquidacion FROM liquidaciones WHERE idempresa = ANY($1::int[]))`, enE),
        prisma.$executeRawUnsafe(`DELETE FROM liquidacion_legajos WHERE idempresa = ANY($1::int[])`, enE),
        prisma.$executeRawUnsafe(`DELETE FROM liquidaciones WHERE idempresa = ANY($1::int[])`, enE),
        ...disparadores.map(([t, d]) => prisma.$executeRawUnsafe(`ALTER TABLE ${t} ENABLE TRIGGER ${d}`)),
      ]);
    }
    for (const t of ["novedades", "importaciones", "importacion_mapeos", "periodos"]) await porEmpresa(t);
    // Sobrescrituras y conceptos propios de las empresas de prueba (los hijos caen en cascada).
    await porEmpresa("empresa_conceptos");
    await prisma.conceptoVersion.deleteMany({ where: { concepto: { idempresa: { in: E } } } });
    await porEmpresa("conceptos");
    await prisma.$executeRawUnsafe(`DELETE FROM legajo_documentos WHERE idlegajo IN (SELECT idlegajo FROM legajos WHERE idempresa = ANY($1::int[]))`, enE);
    await prisma.$executeRawUnsafe(`DELETE FROM legajo_cuentas_bancarias WHERE idlegajo IN (SELECT idlegajo FROM legajos WHERE idempresa = ANY($1::int[]))`, enE);
    await prisma.$executeRawUnsafe(`DELETE FROM legajo_familiares WHERE idlegajo IN (SELECT idlegajo FROM legajos WHERE idempresa = ANY($1::int[]))`, enE);
    for (const t of ["legajo_condiciones", "legajos", "personas", "puestos", "centros_costo", "establecimientos", "tipos_novedad"]) await porEmpresa(t);

    const roles = await prisma.rol.findMany({ where: { idempresa: { in: E } }, select: { idrol: true } });
    const idsRoles = roles.map((r) => r.idrol);
    await prisma.$transaction([
      prisma.usuarioPermisoCongelado.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: E } }] } }),
      prisma.usuarioEmpresaPermiso.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: E } }] } }),
      prisma.usuarioEmpresa.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idempresa: { in: E } }] } }),
      prisma.usuarioGrupo.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idgrupo: { in: G } }] } }),
      prisma.equipoCartera.deleteMany({ where: { OR: [{ idusuario: { in: ids } }, { idgrupo: { in: G } }, { idempresa: { in: E } }] } }),
      prisma.equipoModulo.deleteMany({ where: { idusuario: { in: ids } } }),
      prisma.equipoMiembro.deleteMany({ where: { idusuario: { in: ids } } }),
      prisma.moduloActivo.deleteMany({ where: { OR: [{ idgrupo: { in: G } }, { idempresa: { in: E } }] } }),
      prisma.rolPermiso.deleteMany({ where: { idrol: { in: idsRoles } } }),
      prisma.rol.deleteMany({ where: { idrol: { in: idsRoles } } }),
      prisma.empresa.deleteMany({ where: { idempresa: { in: E } } }),
      prisma.empresaGrupo.deleteMany({ where: { idgrupo: { in: G } } }),
      prisma.usuario.deleteMany({ where: { idusuario: { in: ids } } }),
    ]);
    for (const f of limpiezasExtra) await f();
    if (idsConvenios.length) {
      await prisma.convenioCategoria.deleteMany({ where: { idconvenio: { in: idsConvenios } } });
      await prisma.convenio.deleteMany({ where: { idconvenio: { in: idsConvenios } } });
    }
    for (const id of auth) await supabaseAdmin().auth.admin.deleteUser(id).catch(() => undefined);
    console.log(`\nLimpieza: ${auth.size} cuentas de Auth, ${ids.length} usuarios, ${E.length} empresas y ${G.length} grupos borrados.`);
  } catch (e) {
    console.error("\nNO se pudo limpiar del todo:", (e as Error).message);
    console.error(`Quedaron datos con el sufijo ${sufijo}: usuarios *.${sufijo}@vetria-test.invalid, empresas "__e2e ... ${sufijo}".`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
