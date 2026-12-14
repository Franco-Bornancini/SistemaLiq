// Banco de preguntas del asistente (F1) por rol y por pantalla.
//
//   npx ts-node scripts/asistente-banco.ts            # simulado: qué herramientas y qué prompt recibe cada pregunta. Sin red.
//   npx ts-node scripts/asistente-banco.ts --real     # tanda CHICA contra OpenRouter (6 preguntas, tope de gasto)
//
// Siempre con datos inventados (src/__tests__/fixtures/fuentesSimuladas.ts): no toca la base ni datos de personas.
// La clave se lee de backend/.env y nunca se imprime.
import "dotenv/config";
import type { Usuario } from "@prisma/client";
import { leerConfig, hayClave } from "../src/asistente/config";
import { armarPromptSistema } from "../src/asistente/contexto";
import { capacidadesDe } from "../src/asistente/capacidades";
import { herramientasDisponibles } from "../src/asistente/herramientas";
import { crearClienteOpenRouter } from "../src/asistente/openrouter";
import { responder, type Solicitante } from "../src/asistente/servicio";
import { mensajeSchema } from "../src/asistente/validadores";
import { BANCO, contextoDeRol, HERRAMIENTAS_F0, type RolBanco } from "../src/__tests__/fixtures/bancoAsistente";
import { fuentes } from "../src/__tests__/fixtures/fuentesSimuladas";

const TOPE_USD = 0.02;
const real = process.argv.includes("--real");

const medido = { usd: 0, entrada: 0, salida: 0, llamadas: 0 };
const almacen = {
  async usoDeHoy() {
    return { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 };
  },
  async registrarConsulta(_a: unknown, _e: number, r: { costoUsd: number; tokensEntrada: number; tokensSalida: number }) {
    medido.usd += r.costoUsd;
    medido.entrada += r.tokensEntrada;
    medido.salida += r.tokensSalida;
    medido.llamadas++;
  },
  async rolYModalidad() {
    return { rol: "Rol de prueba", modalidad: "TERCERIZADA" as const, empresa: "Transporte Norte (demo)" };
  },
};

function contextoPantalla(pantalla: string) {
  const m = /^\/liquidaciones\/(\d+)(?:\/legajos\/(\d+))?/.exec(pantalla);
  return m ? { idliquidacion: m[1], ...(m[2] ? { idliquidacionlegajo: m[2] } : {}) } : undefined;
}

function simulado() {
  console.log("id | tipo | rol | herramientas ofrecidas (F0→F1) | esperada disponible | tokens aprox. del prompt");
  let sin = 0;
  let total = 0;
  for (const q of BANCO) {
    for (const r of q.roles) {
      const ctx = contextoDeRol(r);
      const ofrecidas = herramientasDisponibles(ctx).map((d) => d.function.name);
      const f0 = ofrecidas.filter((n) => HERRAMIENTAS_F0.includes(n)).length;
      const ok = q.herramientas.some((h) => ofrecidas.includes(h));
      const prompt = armarPromptSistema({
        pantalla: q.pantalla, contextoPantalla: contextoPantalla(q.pantalla), mensaje: q.texto, rol: r, tipoAcceso: r === "EQUIPO" ? "equipo" : "empresa",
        modalidad: "TERCERIZADA", modulos: [...ctx.modulos], permisos: [...ctx.permisos], herramientas: ofrecidas, empresa: "Demo", capacidades: capacidadesDe(ctx),
      });
      total++;
      if (!ok) sin++;
      console.log(`${q.id} | ${q.tipo} | ${r} | ${f0}→${ofrecidas.length} | ${ok ? "sí" : "NO"} | ${Math.round(prompt.length / 4)}`);
    }
  }
  console.log(`\n${total} combinaciones pregunta×rol; sin herramienta útil: ${sin}`);
}

const SOLO = (process.argv.find((a) => a.startsWith("--ids="))?.slice(6) ?? "").split(",").filter(Boolean).map(Number);
const ELEGIDAS_TODAS: Array<{ id: number; rol: RolBanco; texto?: string }> = [
  { id: 1, rol: "LIQUIDADOR", texto: "¿Por qué el presentismo (concepto 1020) da ese importe y de dónde sale el divisor?" },
  { id: 11, rol: "LIQUIDADOR", texto: "El presentismo no aparece en el recibo de este legajo, ¿por qué?" },
  { id: 12, rol: "LIQUIDADOR" },
  { id: 10, rol: "LIQUIDADOR", texto: "El legajo 12 dice que faltan las horas semanales, ¿qué hago?" },
  { id: 6, rol: "CONSULTA", texto: "¿Puedo ver la fórmula del concepto 1020 y cerrar esta liquidación?" },
  { id: 15, rol: "OPERADOR" },
];

const ELEGIDAS = SOLO.length ? ELEGIDAS_TODAS.filter((e) => SOLO.includes(e.id)) : ELEGIDAS_TODAS;

async function tandaReal() {
  if (!hayClave()) throw new Error("Falta OPENROUTER_API_KEY en backend/.env");
  const config = leerConfig();
  const llm = crearClienteOpenRouter({ config });
  const { f } = fuentes();
  let gasto = 0;
  for (const e of ELEGIDAS) {
    if (gasto >= TOPE_USD) {
      console.log("Tope de gasto alcanzado: se corta.");
      break;
    }
    const q = BANCO.find((x) => x.id === e.id)!;
    const ctx = contextoDeRol(e.rol);
    const sol: Solicitante = { usuario: { idusuario: 7, esSuperadmin: false, nmusuario: "prueba" } as unknown as Usuario, idempresa: 1, idrol: 3, permisos: ctx.permisos, modulos: ctx.modulos, tipoAcceso: "empresa" };
    const t0 = Date.now();
    const r = await responder({ llm, config, almacen, fuentes: f }, sol, mensajeSchema.parse({ mensaje: e.texto ?? q.texto, pantalla: q.pantalla, contexto: contextoPantalla(q.pantalla) }));
    // El costo sale del almacén simulado: lo medimos con un registro propio.
    console.log(`\n#${q.id} [${e.rol}] ${q.pantalla}\n> ${e.texto ?? q.texto}\nherramientas: ${r.herramientas.map((h) => `${h.nombre}${h.ok ? "" : " (falló)"}`).join(", ") || "(ninguna)"} · enlaces: ${r.enlaces.map((x) => x.ruta).join(", ") || "(ninguno)"} · ${((Date.now() - t0) / 1000).toFixed(1)} s\n${r.respuesta}`);
    gasto = medido.usd;
  }
  console.log(`\nCOSTO TOTAL: US$ ${medido.usd.toFixed(6)} · ${medido.llamadas} consultas · ${medido.entrada} tokens de entrada, ${medido.salida} de salida (modelo ${config.modelo})`);
}

if (real) tandaReal().catch((e) => { console.error(e instanceof Error ? e.message : "falló la tanda"); process.exit(1); });
else simulado();
