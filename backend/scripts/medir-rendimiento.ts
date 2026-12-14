// Mide cada request GET de la app contra la base real: tiempo, sentencias SQL
// (viajes a la base) y llamadas HTTP a Supabase Auth, más la latencia de red para
// separar "la base está lejos" de "se consulta de más". Levanta la app en el mismo
// proceso, entra con las cuentas demo (contraseña de .env.demo) y no escribe nada.
//
// Uso: npx ts-node scripts/medir-rendimiento.ts [--guardar respuestas.json] [--transaccion]
//   --guardar  vuelca los cuerpos de las respuestas (para comparar antes/después)
//   --transaccion  mide como producción (pooler en modo transacción, puerto 6543)

import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import type { AddressInfo } from "node:net";

process.env.VETRIA_LOG_CONSULTAS = "1";
process.env.FRONTEND_URL ??= "http://localhost:5173";
if (process.argv.includes("--transaccion")) process.env.VETRIA_POOLER = "transaccion";

const mediana = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

function tcp(host: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const t = performance.now();
    const s = connect(port, host, () => {
      resolve(performance.now() - t);
      s.destroy();
    });
    s.on("error", reject);
  });
}

let sentencias: string[] = [];
const llamadas: number[] = [];

async function main() {
  const fetchReal = globalThis.fetch;
  const hostSupabase = new URL(process.env.SUPABASE_URL!).host;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : (input.url ?? String(input));
    const t = performance.now();
    const r = await fetchReal(input, init);
    if (url.includes(hostSupabase)) llamadas.push(performance.now() - t);
    return r;
  }) as typeof fetch;

  const { prisma, urlDeBase } = require("../src/services/prisma") as typeof import("../src/services/prisma");
  const { crearApp } = require("../src/app") as typeof import("../src/app");
  (prisma as any).$on("query", (e: { query: string }) => sentencias.push(e.query));

  const db = new URL(urlDeBase()!);
  const rtt: number[] = [];
  for (let i = 0; i < 5; i++) rtt.push(await tcp(db.hostname, Number(db.port)));
  await prisma.$queryRaw`SELECT 1`;
  const uno: number[] = [];
  for (let i = 0; i < 7; i++) {
    const t = performance.now();
    sentencias = [];
    await prisma.$queryRaw`SELECT 1`;
    uno.push(performance.now() - t);
  }
  console.log(`Pooler puerto ${db.port} ${db.search}: ida y vuelta TCP ${mediana(rtt).toFixed(0)} ms; una consulta trivial ${mediana(uno).toFixed(0)} ms`);

  const server = await new Promise<any>((r) => {
    const s = crearApp().listen(0, () => r(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const password = /^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(join(__dirname, "..", ".env.demo"), "utf8"))![1].trim().replace(/^"(.*)"$/, "$1");

  const cuerpos: Record<string, unknown> = {};
  console.log("\nrequest".padEnd(62) + "estado   ms  sql  auth(ms)");
  async function medir(nombre: string, ruta: string, init: RequestInit, veces = 3) {
    const ms: number[] = [];
    let n = 0, a = "", estado = 0, cuerpo: any, res!: Response;
    for (let i = 0; i < veces; i++) {
      sentencias = [];
      llamadas.length = 0;
      const t = performance.now();
      res = await fetchReal(base + ruta, init);
      const texto = await res.text();
      ms.push(performance.now() - t);
      await new Promise((r) => setTimeout(r, 50));
      estado = res.status;
      n = sentencias.length;
      a = llamadas.map((x) => x.toFixed(0)).join("+");
      cuerpo = texto ? JSON.parse(texto) : null;
    }
    console.log(`${nombre}`.padEnd(61) + `${estado}  ${mediana(ms).toFixed(0).padStart(5)}  ${String(n).padStart(3)}  ${a}`);
    cuerpos[nombre] = { estado, cuerpo };
    return { res, cuerpo };
  }

  const csrfRes = await fetchReal(`${base}/csrf-token`);
  const csrf = ((await csrfRes.json()) as { csrfToken: string }).csrfToken;
  const csrfCookie = csrfRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  async function entrar(usuario: string) {
    const { res } = await medir(
      `POST /auth/login (${usuario})`,
      "/auth/login",
      { method: "POST", headers: { "content-type": "application/json", cookie: csrfCookie, "x-csrf-token": csrf }, body: JSON.stringify({ identificador: `${usuario}@vetria-demo.invalid`, password }) },
      1
    );
    delete cuerpos[`POST /auth/login (${usuario})`];
    return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  }

  for (const usuario of ["admin.estudio", "liquidador.norte", "superadmin.local"]) {
    const cookie = await entrar(usuario);
    const { cuerpo } = await medir(`GET /auth/me (${usuario})`, "/auth/me", { headers: { cookie } });
    const empresas = (await (await fetchReal(`${base}/empresas`, { headers: { cookie } })).json()) as Array<{ idempresa: number; nmempresa: string }>;
    const norte = empresas.find((e) => e.nmempresa === "Transporte Norte DEMO")!.idempresa;
    const h = { cookie, "x-empresa-id": String(norte) };
    const rutas =
      usuario === "liquidador.norte"
        ? ["/legajos", "/novedades", "/periodos"]
        : ["/empresas", "/grupos", "/modulos/activos", "/usuarios", "/roles", "/permisos", "/auditoria", "/legajos", "/catalogos/globales", "/catalogos/puestos", "/periodos", "/novedades", "/importaciones", "/liquidaciones", "/convenios", "/conceptos", "/parametros-legales"];
    let ids: any;
    for (const r of rutas) {
      const x = await medir(`GET ${r} (${usuario})`, r, { headers: h });
      if (r === "/legajos") ids = { legajo: x.cuerpo.items?.[0]?.idlegajo };
      if (r === "/liquidaciones") ids.liq = x.cuerpo[0]?.idliquidacion;
    }
    if (usuario === "admin.estudio") {
      await medir(`GET /legajos/:id (${usuario})`, `/legajos/${ids.legajo}`, { headers: h });
      if (ids.liq) {
        await medir(`GET /liquidaciones/:id (${usuario})`, `/liquidaciones/${ids.liq}`, { headers: h });
        await medir(`GET /liquidaciones/:id/legajos (${usuario})`, `/liquidaciones/${ids.liq}/legajos`, { headers: h });
      }
    }
    void cuerpo;
  }

  const i = process.argv.indexOf("--guardar");
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(cuerpos, null, 1));
  server.close();
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
