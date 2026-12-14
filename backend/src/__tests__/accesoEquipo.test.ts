// T10: auditoría de acceso, sin base de datos.
//  1) Ninguna ruta (salvo las públicas) responde sin sesión: recorre el router REAL de la app.
//  2) Un miembro del equipo (aunque tenga usuarios.crear) no administra el equipo ni activa módulos ni baja empresas.
//  3) Los servicios del equipo rechazan a quien no es superadmin (defensa en profundidad).
//  4) Reglas puras de recorte de permisos del miembro.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CSRF_SECRET = "secreto-de-prueba-solo-tests";

const mocks = vi.hoisted(() => ({
  usuario: null as null | Record<string, unknown>,
  consultas: 0,
}));

// Cualquier lectura que no sea el usuario de la sesión es un error: así un guard faltante se nota y nunca se toca la base real.
vi.mock("../services/prisma", () => {
  const fallar = () => {
    mocks.consultas++;
    throw new Error("consulta a la base en un test sin base");
  };
  const modelo = new Proxy({}, { get: () => fallar });
  const prisma = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "usuario") return { findUnique: async () => mocks.usuario, findFirst: fallar };
        if (prop === "then") return undefined;
        return modelo;
      },
    }
  );
  return { prisma };
});
vi.mock("../services/supabase", () => ({
  supabaseAuth: () => ({ auth: { getUser: async (t: string) => (t.startsWith("valido") ? { data: { user: { id: SUB } }, error: null } : { data: { user: null }, error: new Error("x") }) } }),
  supabaseAdmin: () => {
    throw new Error("Auth admin no se toca en tests");
  },
}));

const SUB = "11111111-2222-3333-4444-555555555555";
const jwt = `valido.${Buffer.from(JSON.stringify({ sub: SUB })).toString("base64url")}.x`;

import { crearApp } from "../app";
import { configurarMiembro, crearMiembro, editarDatosMiembro, quitarMiembro, resolverAccesoEquipo } from "../services/equipo.service";
import { cambiarEstadoCuenta } from "../services/usuarios.service";
import { recortarParaMiembroEquipo, recortarPorModulos } from "../services/modulosPermisos";

// --- Recorrido de rutas ---------------------------------------------------------------------------------------------

interface Capa {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: Capa[] };
  matchers?: Array<(p: string) => unknown>;
}
const PREFIJOS = ["/auth", "/empresas", "/grupos", "/modulos", "/equipo", "/cartera", "/catalogos-generales", "/convenios-excel"];

function recorrer(stack: Capa[], prefijo: string, salida: Array<{ metodo: string; ruta: string }>) {
  for (const capa of stack) {
    if (capa.route) {
      for (const m of Object.keys(capa.route.methods)) salida.push({ metodo: m.toUpperCase(), ruta: (prefijo + capa.route.path).replace(/\/+/g, "/").replace(/(.)\/$/, "$1") });
    } else if (capa.handle?.stack) {
      // El prefijo de montaje no se guarda: se busca el más largo de los conocidos que el router acepta.
      const propio = PREFIJOS.filter((p) => capa.matchers?.some((fn) => fn(p))).sort((a, b) => b.length - a.length)[0];
      const nuevo = capa.matchers?.some((fn) => fn("/__no_existe__")) ? prefijo : (propio ?? prefijo);
      recorrer(capa.handle.stack, nuevo, salida);
    }
  }
}

const PUBLICAS = new Set(["GET /health", "GET /health/db", "GET /csrf-token", "POST /auth/login", "POST /auth/refresh", "POST /auth/logout"]);

let server: Server;
let base: string;
let rutas: Array<{ metodo: string; ruta: string }> = [];

async function pedir(metodo: string, ruta: string, opciones: { sesion?: boolean } = {}) {
  const cabeceras: Record<string, string> = { "content-type": "application/json" };
  const cookies = [`csrf-token=${csrf.cookie}`];
  if (opciones.sesion) cookies.push(`sb-access-token=${jwt}`);
  cabeceras.cookie = cookies.join("; ");
  cabeceras["x-csrf-token"] = csrf.token;
  const r = await fetch(base + ruta, { method: metodo, headers: cabeceras, body: ["GET", "HEAD"].includes(metodo) ? undefined : "{}" });
  return r.status;
}
const csrf = { token: "", cookie: "" };

beforeAll(async () => {
  const app = crearApp();
  rutas = [];
  recorrer((app as unknown as { router: { stack: Capa[] } }).router.stack, "", rutas);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const r = await fetch(base + "/csrf-token");
  csrf.token = ((await r.json()) as { csrfToken: string }).csrfToken;
  csrf.cookie = /csrf-token=([^;]+)/.exec(r.headers.get("set-cookie") ?? "")?.[1] ?? "";
});
afterAll(() => server?.close());

const concretar = (ruta: string) => ruta.replace(/:[A-Za-z]+/g, "1").replace(/\?$/, "");

describe("ninguna ruta responde sin sesión", () => {
  it("el recorrido encuentra las rutas de los módulos recientes", () => {
    const quiero = ["POST /simulaciones/liquidacion", "GET /liquidaciones/:id/costo", "GET /convenios-excel/plantilla", "POST /convenios-excel/aplicar", "GET /equipo", "POST /equipo", "GET /legajos", "GET /importaciones", "GET /liquidaciones/:id/resumen", "GET /convenios", "GET /catalogos-generales/:tipo"];
    const hay = new Set(rutas.map((r) => `${r.metodo} ${r.ruta}`));
    for (const q of quiero) expect(hay.has(q), `falta en el recorrido: ${q}`).toBe(true);
    expect(rutas.length).toBeGreaterThan(120);
  });

  it("todas devuelven 401 sin cookie de sesión (salvo las públicas)", async () => {
    const mal: string[] = [];
    for (const { metodo, ruta } of rutas) {
      if (PUBLICAS.has(`${metodo} ${ruta}`) || metodo === "HEAD" || metodo === "OPTIONS") continue;
      const estado = await pedir(metodo, concretar(ruta));
      if (estado !== 401) mal.push(`${metodo} ${ruta} -> ${estado}`);
    }
    expect(mal).toEqual([]);
    expect(mocks.consultas).toBe(0);
  });
});

describe("un miembro del equipo no administra el equipo ni la plataforma", () => {
  it("con sesión de un usuario común, todo lo de superadmin responde 403", async () => {
    mocks.usuario = { idusuario: 5, authId: SUB, activo: true, deletedAt: null, esSuperadmin: false };
    const solo = rutas.filter((r) => r.ruta.startsWith("/equipo") || (r.metodo === "PUT" && r.ruta === "/modulos/activaciones") || (r.metodo === "PATCH" && r.ruta === "/empresas/:id/estado") || (r.metodo === "DELETE" && r.ruta === "/empresas/:id"));
    expect(solo.length).toBeGreaterThanOrEqual(10);
    const mal: string[] = [];
    for (const { metodo, ruta } of solo) {
      const estado = await pedir(metodo, concretar(ruta), { sesion: true });
      if (estado !== 403) mal.push(`${metodo} ${ruta} -> ${estado}`);
    }
    expect(mal).toEqual([]);
  });

  it("el superadmin sí pasa el guard de /equipo (llega al servicio, que en este test no tiene base)", async () => {
    mocks.usuario = { idusuario: 1, authId: SUB, activo: true, deletedAt: null, esSuperadmin: true };
    const estado = await pedir("GET", "/equipo", { sesion: true });
    expect(estado).not.toBe(403);
    expect(estado).not.toBe(401);
  });
});

describe("los servicios del equipo exigen superadmin", () => {
  const miembro = { idusuario: 5, esSuperadmin: false } as never;
  const config = { modulos: [], cartera: { grupos: [], empresas: [] } };

  it("crear, configurar, editar datos y quitar rechazan a un miembro aunque llegue hasta el servicio", async () => {
    await expect(crearMiembro(miembro, { ...config, nmusuario: "x", nombreCompleto: "X", dni: "12345678", password: "1234567890" })).rejects.toMatchObject({ statusCode: 403 });
    await expect(configurarMiembro(miembro, 6, config)).rejects.toMatchObject({ statusCode: 403 });
    await expect(editarDatosMiembro(miembro, 6, { nombreCompleto: "Y" })).rejects.toMatchObject({ statusCode: 403 });
    await expect(quitarMiembro(miembro, 6)).rejects.toMatchObject({ statusCode: 403 });
  });

  it("activar o desactivar una cuenta es solo del superadmin", async () => {
    await expect(cambiarEstadoCuenta(miembro, 6, false)).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe("permisos del miembro recortados por sus módulos", () => {
  const rol = ["legajos.ver", "legajos.editar", "catalogos.ver", "liquidaciones.ver", "novedades.ver", "usuarios.ver", "convenios.ver"];

  it("sin el módulo LEGAJOS no ve legajos ni catálogos de la empresa, aunque su rol los tenga", () => {
    const r = recortarParaMiembroEquipo(rol, new Set(["LIQUIDACION", "PRESENTISMO"]));
    expect([...r].sort()).toEqual(["convenios.ver", "liquidaciones.ver", "novedades.ver", "usuarios.ver"]);
  });

  it("con LEGAJOS los conserva, y los módulos de liquidación se siguen recortando", () => {
    const r = recortarParaMiembroEquipo(rol, new Set(["LEGAJOS"]));
    expect([...r].sort()).toEqual(["catalogos.ver", "convenios.ver", "legajos.editar", "legajos.ver", "usuarios.ver"]);
  });

  it("a una empresa cliente no le cambia nada: para su administrador los legajos no dependen de un módulo", () => {
    expect([...recortarPorModulos(rol, new Set(["LIQUIDACION", "PRESENTISMO"]))]).toContain("legajos.ver");
  });
});

describe("alcance «todas las empresas»: ve todas y actúa según su rol y módulos", () => {
  const fila = (modalidad: "TERCERIZADA" | "AUTOGESTION", en_cartera: boolean) => ({
    idempresa: 9, activa: true, modalidad, idrol: 7, en_cartera,
    permisos: ["legajos.ver", "legajos.editar", "liquidaciones.ver", "liquidaciones.calcular", "recibos.ver", "usuarios.ver"],
    modulos: ["LEGAJOS", "LIQUIDACION"],
  });
  const db = (f: ReturnType<typeof fila>) => ({ $queryRaw: async () => [f] }) as never;

  it("tercerizada fuera de su cartera: opera (no queda en solo lectura)", async () => {
    const a = (await resolverAccesoEquipo(5, [9], db(fila("TERCERIZADA", false)))).get(9)!;
    expect(a.fueraDeCartera).toBe(true);
    expect(a.soloLectura).toBe(false);
    expect(a.permisos.has("liquidaciones.calcular")).toBe(true);
    expect(a.permisos.has("legajos.editar")).toBe(true);
  });

  it("autogestión, esté o no en su cartera: solo mira", async () => {
    for (const enCartera of [true, false]) {
      const a = (await resolverAccesoEquipo(5, [9], db(fila("AUTOGESTION", enCartera)))).get(9)!;
      expect(a.soloLectura).toBe(true);
      expect(a.permisos.has("liquidaciones.calcular")).toBe(false);
      expect(a.permisos.has("recibos.ver")).toBe(false);
      expect(a.permisos.has("liquidaciones.ver")).toBe(true);
    }
  });

  it("sin el módulo LEGAJOS no ve ni edita legajos aunque opere", async () => {
    const f = { ...fila("TERCERIZADA", false), modulos: ["LIQUIDACION"] };
    const a = (await resolverAccesoEquipo(5, [9], db(f))).get(9)!;
    expect(a.permisos.has("legajos.ver")).toBe(false);
    expect(a.permisos.has("liquidaciones.calcular")).toBe(true);
  });
});
