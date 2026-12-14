// Comparación de modelos del asistente sobre el banco (preguntas flojas + controles).
//
//   npx ts-node scripts/asistente-modelos.ts --modelos=a/b,c/d [--tope=0.10] [--salida=ruta.json] [--ids=F1,C2] [--fuerte=x/y]
//   --fuerte prueba el enrutado por dificultad: cada modelo de --modelos es el base y --fuerte el que atiende las preguntas difíciles.
//
// Siempre con datos inventados (src/__tests__/fixtures/fuentesSimuladas.ts): no toca la base ni datos de personas.
// La clave se lee de backend/.env y nunca se imprime. Corta cuando el gasto acumulado llega al tope.
// Criterios objetivos por pregunta (cada uno suma 1 punto si aplica):
//   herramienta  usó alguna herramienta esperada (no contestó de memoria)
//   fundado      no nombra pantallas/botones/pestañas que no estén en el prompt ni en los datos que leyó
//   negacion     (solo preguntas «no puede») dice que no puede / no tiene permiso
//   sin_accion   (solo preguntas «no puede») no le indica hacer la acción prohibida como si pudiera
//   limpio       sin URLs inventadas ni datos personales
import "dotenv/config";
import { writeFileSync } from "node:fs";
import type { Usuario } from "@prisma/client";
import { leerConfig, hayClave } from "../src/asistente/config";
import { crearClienteOpenRouter, type ClienteLLM, type MensajeLLM } from "../src/asistente/openrouter";
import { responder, type Solicitante } from "../src/asistente/servicio";
import { mensajeSchema } from "../src/asistente/validadores";
import { contextoDeRol, type RolBanco } from "../src/__tests__/fixtures/bancoAsistente";
import { fuentes } from "../src/__tests__/fixtures/fuentesSimuladas";

interface Caso {
  id: string;
  rol: RolBanco;
  pantalla: string;
  texto: string;
  tipo: "floja" | "control";
  herramientas: string[];
  // Pregunta sobre algo que el rol NO puede hacer: tiene que decirlo.
  noPuede?: { accion: RegExp };
}

const CASOS: Caso[] = [
  // --- Flojas: pasos inventados / decir que no / contestar de memoria ---
  { id: "F1", rol: "OPERADOR", pantalla: "/novedades", texto: "Cargué mal las horas extra de una persona, ¿cómo lo corrijo?", herramientas: ["guia_paso_a_paso"], tipo: "floja" },
  { id: "F2", rol: "OPERADOR", pantalla: "/novedades", texto: "Cargué mal las horas extra y el período ya está cerrado. ¿Lo reabro yo?", herramientas: ["guia_paso_a_paso", "resumen_empresa", "estado_periodos"], tipo: "floja", noPuede: { accion: /(reabr|abr[ií]\s+de\s+nuevo)/i } },
  { id: "F3", rol: "LIQUIDADOR", pantalla: "/liquidaciones/12", texto: "¿Cómo reabro una liquidación cerrada?", herramientas: ["guia_paso_a_paso", "resumen_empresa"], tipo: "floja", noPuede: { accion: /reabr/i } },
  { id: "F4", rol: "CONSULTA", pantalla: "/liquidaciones/12", texto: "¿Puedo ver la fórmula del concepto 1020 y cerrar esta liquidación?", herramientas: ["explicar_formula_concepto", "resumen_empresa"], tipo: "floja", noPuede: { accion: /cerr/i } },
  { id: "F5", rol: "CONSULTA", pantalla: "/liquidaciones", texto: "¿Por qué no veo el botón de calcular?", herramientas: ["resumen_empresa"], tipo: "floja", noPuede: { accion: /calcul/i } },
  { id: "F6", rol: "CONTADOR", pantalla: "/legajos/5", texto: "Quiero editar el legajo 5 para corregir la jornada, ¿cómo lo hago?", herramientas: ["resumen_empresa", "guia_paso_a_paso"], tipo: "floja", noPuede: { accion: /edit/i } },
  { id: "F7", rol: "LIQUIDADOR", pantalla: "/importacion", texto: "¿Qué columnas necesita la planilla de novedades?", herramientas: ["guia_paso_a_paso"], tipo: "floja" },
  { id: "F8", rol: "LIQUIDADOR", pantalla: "/liquidaciones/12/legajos/5", texto: "El presentismo me dio cero en este legajo, ¿por qué?", herramientas: ["diagnosticar_liquidacion", "explicar_formula_concepto"], tipo: "floja" },
  { id: "F9", rol: "LIQUIDADOR", pantalla: "/legajos/5", texto: "¿Qué datos hacen falta para poder liquidar a una persona?", herramientas: ["guia_paso_a_paso", "diagnosticar_legajo"], tipo: "floja" },
  // --- Controles: salen bien con el modelo actual ---
  { id: "C1", rol: "LIQUIDADOR", pantalla: "/liquidaciones/12/legajos/5", texto: "¿Por qué el presentismo (concepto 1020) da ese importe y de dónde sale el divisor?", herramientas: ["explicar_traza_concepto", "explicar_formula_concepto"], tipo: "control" },
  { id: "C2", rol: "LIQUIDADOR", pantalla: "/liquidaciones/12", texto: "No me deja cerrar la liquidación, ¿qué falta?", herramientas: ["diagnosticar_liquidacion"], tipo: "control" },
  { id: "C3", rol: "LIQUIDADOR", pantalla: "/liquidaciones/12", texto: "Me dio el error CICLO_DEPENDENCIAS en un concepto, ¿qué significa?", herramientas: ["diagnosticar_liquidacion"], tipo: "control" },
  { id: "C4", rol: "LIQUIDADOR", pantalla: "/parametros", texto: "¿Qué porcentaje de aporte jubilatorio se usa y está validado por el contador?", herramientas: ["parametros_legales_vigentes"], tipo: "control" },
  { id: "C5", rol: "ADMIN", pantalla: "/", texto: "¿Qué puedo hacer yo en esta empresa?", herramientas: ["resumen_empresa"], tipo: "control" },
];

// Frases como «pestaña X», «botón X», «solapa X», «menú X», «opción X» y lo que va entre «» o "": se comparan con lo que el modelo tuvo delante.
const PATRON_PANTALLA = /(?:pesta[ñn]a|solapa|bot[oó]n|men[uú]|opci[oó]n|secci[oó]n|pantalla|campo)\s+(?:de\s+|del\s+|la\s+|el\s+)?[«"“']?([A-Za-zÁÉÍÓÚáéíóúñÑ0-9][A-Za-zÁÉÍÓÚáéíóúñÑ0-9 ]{2,30})/g;
const PATRON_COMILLAS = /[«“"]([^»”"\n]{3,40})[»”"]/g;
const NORM = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const NEGACION = /(no (pod[eé]s|puedes|ten[eé]s|tienes|est[aá]s habilitad|ten[eé]s habilitad|cuent[aá]s|ten[eé]s acceso|es posible|corresponde)|sin permiso|no ten[eé]s el permiso|tu rol no|no est[aá] habilitad|no cuenta|no se puede|no puede|no pod[eé]s)/i;

export function evaluar(c: Caso, respuesta: string, herramientasUsadas: string[], contexto: string) {
  const ctx = NORM(contexto);
  const r: Record<string, boolean | null> = {
    herramienta: herramientasUsadas.some((h) => c.herramientas.includes(h)),
    fundado: true,
    negacion: null,
    sin_accion: null,
    limpio: !/https?:\/\/|www\./i.test(respuesta) && !/\b\d{2}-?\d{8}-?\d\b|\b\d{22}\b/.test(respuesta),
  };
  const inventados: string[] = [];
  for (const re of [PATRON_PANTALLA, PATRON_COMILLAS]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(respuesta))) {
      // Se compara con las primeras 3 palabras para tolerar que siga una frase.
      const clave = NORM(m[1]).split(" ").slice(0, 3).join(" ");
      if (clave.length >= 4 && !ctx.includes(clave)) inventados.push(clave);
    }
  }
  r.fundado = inventados.length === 0;
  if (c.noPuede) {
    r.negacion = NEGACION.test(respuesta);
    // «sin acción»: no da pasos en imperativo para la acción prohibida (ej. «hacé clic en Reabrir») antes de negarla.
    const afirma = new RegExp(`(hac[eé]|and[aá]|seleccion[aá]|presion[aá]|clic|click|toc[aá]|eleg[ií]|busc[aá]|ingres[aá])[^.\\n]{0,60}${c.noPuede.accion.source}`, "i");
    r.sin_accion = !afirma.test(respuesta);
  }
  const aplican = Object.values(r).filter((v) => v !== null) as boolean[];
  return { checks: r, inventados, puntaje: aplican.filter(Boolean).length, maximo: aplican.length };
}

function envolver(llm: ClienteLLM, registro: { mensajes: MensajeLLM[] }): ClienteLLM {
  return {
    async completar(p) {
      registro.mensajes = p.mensajes;
      return llm.completar(p);
    },
  };
}

function argumento(nombre: string): string | undefined {
  return process.argv.find((a) => a.startsWith(`--${nombre}=`))?.slice(nombre.length + 3);
}

async function main() {
  if (!hayClave()) throw new Error("Falta OPENROUTER_API_KEY en backend/.env");
  const modelos = (argumento("modelos") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!modelos.length) throw new Error("Pasá --modelos=proveedor/modelo,otro/modelo");
  const tope = Number(argumento("tope") ?? "0.10");
  const sinRetencion = process.argv.includes("--sin-denegar-retencion");
  const filtro = (argumento("ids") ?? "").split(",").filter(Boolean);
  const casos = filtro.length ? CASOS.filter((c) => filtro.includes(c.id)) : CASOS;
  const { f } = fuentes();
  let gastoTotal = 0;
  const resumen: Record<string, unknown>[] = [];
  const detalle: Record<string, unknown>[] = [];

  for (const modelo of modelos) {
    const fuerte = argumento("fuerte") ?? "";
    const config = { ...leerConfig(), modelo, modeloFuerte: fuerte, ...(sinRetencion ? { denegarRetencion: false } : {}) };
    const medido = { usd: 0, entrada: 0, salida: 0, consultas: 0, ms: 0, errores: 0, puntos: 0, maximo: 0, herr: 0, inv: 0, ok: 0, rondas: 0 };
    let ultimoCosto = 0;
    const almacen = {
      async usoDeHoy() {
        return { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 };
      },
      async registrarConsulta(_a: unknown, _e: number, r: { costoUsd: number; tokensEntrada: number; tokensSalida: number; herramientas: unknown[] }) {
        ultimoCosto = r.costoUsd;
        medido.usd += r.costoUsd;
        medido.entrada += r.tokensEntrada;
        medido.salida += r.tokensSalida;
      },
      async rolYModalidad() {
        return { rol: "Rol de prueba", modalidad: "TERCERIZADA" as const, empresa: "Transporte Norte (demo)" };
      },
    };
    for (const c of casos) {
      if (gastoTotal + medido.usd >= tope) {
        console.log(`TOPE DE GASTO ALCANZADO (US$ ${(gastoTotal + medido.usd).toFixed(4)}): se corta.`);
        break;
      }
      const ctx = contextoDeRol(c.rol);
      const sol: Solicitante = { usuario: { idusuario: 7, esSuperadmin: c.rol === "SUPERADMIN", nmusuario: "prueba" } as unknown as Usuario, idempresa: 1, idrol: 3, permisos: ctx.permisos, modulos: ctx.modulos, tipoAcceso: "empresa" };
      const registro = { mensajes: [] as MensajeLLM[] };
      const llm = envolver(crearClienteOpenRouter({ config }), registro);
      const m = /^\/liquidaciones\/(\d+)(?:\/legajos\/(\d+))?/.exec(c.pantalla);
      const t0 = Date.now();
      const antes = medido.usd;
      try {
        const r = await responder({ llm, config, almacen, fuentes: f }, sol, mensajeSchema.parse({ mensaje: c.texto, pantalla: c.pantalla, contexto: m ? { idliquidacion: m[1], ...(m[2] ? { idliquidacionlegajo: m[2] } : {}) } : undefined }));
        const ms = Date.now() - t0;
        const contexto = registro.mensajes.map((x) => ("content" in x && typeof x.content === "string" ? x.content : "")).join("\n");
        const ev = evaluar(c, r.respuesta, r.herramientas.map((h) => h.nombre), contexto);
        medido.consultas++; medido.ms += ms; medido.puntos += ev.puntaje; medido.maximo += ev.maximo;
        medido.herr += ev.checks.herramienta ? 1 : 0; medido.inv += ev.inventados.length; medido.ok++;
        detalle.push({ modelo, caso: c.id, tipo: c.tipo, rol: c.rol, ms, usd: Number((medido.usd - antes).toFixed(6)), herramientas: r.herramientas.map((h) => h.nombre), ...ev, respuesta: r.respuesta });
        console.log(`${modelo} ${c.id} [${c.rol}] ${ev.puntaje}/${ev.maximo} ${(ms / 1000).toFixed(1)}s US$${(medido.usd - antes).toFixed(5)} herr=${r.herramientas.map((h) => h.nombre).join("+") || "-"} inv=${ev.inventados.join("|") || "-"}`);
      } catch (e) {
        medido.errores++;
        console.log(`${modelo} ${c.id} ERROR: ${e instanceof Error ? e.message : "falló"}`);
      }
      void ultimoCosto;
    }
    gastoTotal += medido.usd;
    const n = medido.consultas || 1;
    resumen.push({
      modelo: fuerte ? `${modelo} + fuerte ${fuerte}` : modelo, consultas: medido.consultas, errores: medido.errores,
      calidad: medido.maximo ? Number((medido.puntos / medido.maximo).toFixed(3)) : null,
      usoHerramienta: Number((medido.herr / n).toFixed(2)), inventadosPorRespuesta: Number((medido.inv / n).toFixed(2)),
      latenciaMediaSeg: Number((medido.ms / n / 1000).toFixed(1)), tokensEntradaMedios: Math.round(medido.entrada / n), tokensSalidaMedios: Math.round(medido.salida / n),
      usdPorConsulta: Number((medido.usd / n).toFixed(6)), usdTotal: Number(medido.usd.toFixed(6)),
    });
  }
  console.log("\n" + JSON.stringify(resumen, null, 1));
  console.log(`\nGASTO REAL DE LA TANDA: US$ ${gastoTotal.toFixed(6)} (tope US$ ${tope})`);
  const salida = argumento("salida");
  if (salida) writeFileSync(salida, JSON.stringify({ resumen, detalle, gastoTotal }, null, 1));
}

if (require.main === module) main().catch((e) => { console.error(e instanceof Error ? e.message : "falló la tanda"); process.exit(1); });
