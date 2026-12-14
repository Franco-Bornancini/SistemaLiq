// Asistente de IA: reducción de costo para volumen (enrutado por dificultad, prefijo cacheable, historial acotado,
// prompt más corto). Sin red ni base: el proveedor y la base son falsos.
import { describe, expect, it, vi } from "vitest";
import type { Usuario } from "@prisma/client";

vi.mock("../services/prisma", () => ({ prisma: {} }));
vi.mock("../services/modulos.service", () => ({ modulosEfectivosDeEmpresa: async () => new Set<string>() }));

import { capacidadesDe } from "../asistente/capacidades";
import { leerConfig } from "../asistente/config";
import { armarPromptSistema, PREFIJO_ESTABLE } from "../asistente/contexto";
import { elegirModelo, esPreguntaDificil, puedeEscalar, tocaLimiteDelRol } from "../asistente/enrutado";
import { herramientasDisponibles, recortarResultado } from "../asistente/herramientas";
import { crearClienteOpenRouter, marcarPrefijoCacheable, type ClienteLLM, type MensajeLLM, type PedidoLLM, type RespuestaLLM } from "../asistente/openrouter";
import { historialAMensajes, responder, type Solicitante } from "../asistente/servicio";
import { mensajeSchema } from "../asistente/validadores";
import { contextoDeRol, ROLES_BANCO, type RolBanco } from "./fixtures/bancoAsistente";
import { fuentes } from "./fixtures/fuentesSimuladas";

const BASE = "proveedor/barato";
const FUERTE = "proveedor/fuerte";
const cfg = (extra = {}) => ({ ...leerConfig(), reintentos: 0, modelo: BASE, modeloFuerte: FUERTE, ...extra });

const resp = (extra: Partial<RespuestaLLM> = {}): RespuestaLLM => ({ contenido: "Listo.", llamadas: [], tokensEntrada: 1000, tokensSalida: 100, costoUsd: null, modelo: BASE, ...extra });
const llamada = (nombre: string, args = "{}") => [{ id: "c1", type: "function" as const, function: { name: nombre, arguments: args } }];
const almacen = (guardado: { modelo?: string; costoUsd?: number }[] = []) => ({
  async usoDeHoy() { return { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 }; },
  async registrarConsulta(_u: unknown, _e: number, r: { modelo: string; costoUsd: number }) { guardado.push(r); },
  async rolYModalidad() { return { rol: "R", modalidad: "TERCERIZADA" as const, empresa: "X" }; },
});
const solic = (r: RolBanco = "LIQUIDADOR"): Solicitante => {
  const c = contextoDeRol(r);
  return { usuario: { idusuario: 7, esSuperadmin: r === "SUPERADMIN" } as Usuario, idempresa: 1, idrol: 3, permisos: c.permisos, modulos: c.modulos, tipoAcceso: "empresa" };
};
const falso = (guion: ((p: PedidoLLM) => RespuestaLLM)[]) => {
  const pedidos: PedidoLLM[] = [];
  const llm: ClienteLLM = { async completar(p) { pedidos.push(JSON.parse(JSON.stringify(p))); return guion[Math.min(pedidos.length - 1, guion.length - 1)](p); } };
  return { llm, pedidos };
};

describe("enrutado por dificultad", () => {
  it("reconoce preguntas de fórmula y de diagnóstico, y deja lo demás al modelo barato", () => {
    for (const t of ["¿De dónde sale el divisor del presentismo?", "¿Cómo se calculó la jubilación?", "Me dio el error CICLO_DEPENDENCIAS", "El neto no coincide con la calculadora", "No me deja cerrar la liquidación"]) {
      expect(esPreguntaDificil(t), t).toBe(true);
    }
    for (const t of ["¿Cómo cargo una novedad de horas extra?", "¿Qué puedo hacer yo en esta empresa?", "¿Cómo bajo el recibo en PDF?", "hola"]) {
      expect(esPreguntaDificil(t), t).toBe(false);
    }
  });

  it("dentro de un recibo, un «por qué» es de cálculo", () => {
    expect(esPreguntaDificil("¿Por qué?", "/liquidaciones/12/legajos/5")).toBe(true);
    expect(esPreguntaDificil("¿Por qué?", "/novedades")).toBe(false);
  });

  it("sin ASISTENTE_MODELO_FUERTE no hay enrutado; con el mismo modelo tampoco", () => {
    expect(elegirModelo({ modelo: BASE, modeloFuerte: "" }, "¿Cómo se calculó el neto?")).toEqual({ modelo: BASE, motivo: "base" });
    expect(elegirModelo({ modelo: BASE, modeloFuerte: BASE }, "¿Cómo se calculó el neto?").motivo).toBe("base");
    expect(puedeEscalar({ modelo: BASE, modeloFuerte: "" }, BASE)).toBe(false);
  });

  it("con modelo fuerte: difícil → fuerte, resto → barato", () => {
    expect(elegirModelo(cfg(), "¿Cómo se calculó el neto?")).toEqual({ modelo: FUERTE, motivo: "dificil" });
    expect(elegirModelo(cfg(), "¿Cómo cargo una novedad?")).toEqual({ modelo: BASE, motivo: "base" });
  });

  it("una pregunta sobre algo que el rol no puede hacer va al fuerte", () => {
    const c = capacidadesDe(contextoDeRol("CONSULTA"));
    expect(tocaLimiteDelRol("¿Cómo reabro una liquidación?", c.noPuede)).toBe(true);
    expect(tocaLimiteDelRol("¿Por qué no veo el botón?", [])).toBe(true);
    expect(tocaLimiteDelRol("¿Cómo bajo el recibo en PDF?", capacidadesDe(contextoDeRol("LIQUIDADOR")).noPuede)).toBe(false);
    expect(elegirModelo(cfg(), "¿Cómo calculo la liquidación?", undefined, c.noPuede).motivo).toBe("dificil");
  });

  it("el servicio pide cada consulta al modelo elegido y audita el que respondió", async () => {
    const guardado: { modelo?: string }[] = [];
    const facil = falso([() => resp({ llamadas: llamada("ayuda_modulo", '{"buscar":"novedades"}') }), (p) => resp({ modelo: p.modelo })]);
    await responder({ llm: facil.llm, config: cfg(), almacen: almacen(guardado) as never, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje: "¿Cómo cargo una novedad?" }));
    expect(facil.pedidos.map((p) => p.modelo)).toEqual([BASE, BASE]);

    const dificil = falso([() => resp({ llamadas: llamada("resumen_empresa") }), (p) => resp({ modelo: p.modelo })]);
    await responder({ llm: dificil.llm, config: cfg(), almacen: almacen(guardado) as never, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje: "¿Cómo se calculó el neto?" }));
    expect(dificil.pedidos.map((p) => p.modelo)).toEqual([FUERTE, FUERTE]);
    expect(guardado.map((g) => g.modelo)).toEqual([BASE, FUERTE]);
  });

  it("si el barato contesta de memoria cuando debía consultar, se repite una vez con el fuerte y se suman los costos", async () => {
    const guardado: { costoUsd?: number; modelo?: string }[] = [];
    const g = falso([
      () => resp({ contenido: "De memoria", costoUsd: 0.001 }), // barato, sin herramienta
      (p) => resp({ modelo: p.modelo, llamadas: llamada("resumen_empresa"), costoUsd: 0.01 }), // fuerte consulta
      (p) => resp({ modelo: p.modelo, contenido: "Con datos", costoUsd: 0.005 }),
    ]);
    const r = await responder({ llm: g.llm, config: cfg(), almacen: almacen(guardado) as never, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje: "¿Cómo cargo una novedad?" }));
    expect(g.pedidos.map((p) => p.modelo)).toEqual([BASE, FUERTE, FUERTE]);
    expect(r.respuesta).toBe("Con datos");
    expect(guardado[0].costoUsd).toBeCloseTo(0.016, 6);
    expect(guardado[0].modelo).toBe(FUERTE);
  });

  it("sin modelo fuerte no escala: una sola llamada", async () => {
    const g = falso([() => resp({ contenido: "De memoria" })]);
    await responder({ llm: g.llm, config: cfg({ modeloFuerte: "" }), almacen: almacen() as never, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje: "¿Cómo cargo una novedad?" }));
    expect(g.pedidos).toHaveLength(1);
  });

  it("un saludo no escala aunque no use herramientas", async () => {
    const g = falso([() => resp({ contenido: "¡Hola!" })]);
    await responder({ llm: g.llm, config: cfg(), almacen: almacen() as never, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje: "hola" }));
    expect(g.pedidos).toHaveLength(1);
    expect(g.pedidos[0].modelo).toBe(BASE);
  });
});

describe("prompt caching y cuerpo del pedido", () => {
  const sistema: MensajeLLM = { role: "system", content: `${PREFIJO_ESTABLE}\n\nUSUARIO ACTUAL\n- Rol: X` };
  const usuario: MensajeLLM = { role: "user", content: "hola" };

  it("modelos anthropic/*: el prefijo estable va en su propio bloque con cache_control y lo variable aparte", () => {
    const [s, u] = marcarPrefijoCacheable([sistema, usuario], "anthropic/claude-haiku-5.5", true) as [{ content: { type: string; text: string; cache_control?: unknown }[] }, MensajeLLM];
    expect(s.content).toHaveLength(2);
    expect(s.content[0]).toMatchObject({ type: "text", text: PREFIJO_ESTABLE, cache_control: { type: "ephemeral" } });
    expect(s.content[1].cache_control).toBeUndefined();
    expect(s.content[1].text).toContain("USUARIO ACTUAL");
    expect(u).toBe(usuario);
  });

  it("otros modelos o caché apagado: los mensajes no cambian", () => {
    expect(marcarPrefijoCacheable([sistema, usuario], "deepseek/deepseek-v4-flash", true)).toEqual([sistema, usuario]);
    expect(marcarPrefijoCacheable([sistema, usuario], "anthropic/x", false)).toEqual([sistema, usuario]);
  });

  it("si el sistema no empieza con el prefijo estable, no se toca", () => {
    const otro: MensajeLLM = { role: "system", content: "otro prompt" };
    expect(marcarPrefijoCacheable([otro], "anthropic/x", true)).toEqual([otro]);
  });

  it("el cliente manda el modelo del pedido (o el de la config) y el sistema marcado", async () => {
    const cuerpos: { model: string; messages: { content: unknown }[]; max_tokens: number }[] = [];
    const fetchImpl = (async (_u: string, init: { body: string }) => {
      cuerpos.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) };
    }) as unknown as typeof fetch;
    const c = crearClienteOpenRouter({ config: { ...cfg(), modelo: BASE }, fetchImpl, clave: "clave-falsa" });
    await c.completar({ mensajes: [sistema, usuario] });
    await c.completar({ mensajes: [sistema, usuario], modelo: "anthropic/claude-haiku-5.5" });
    expect(cuerpos[0].model).toBe(BASE);
    expect(typeof cuerpos[0].messages[0].content).toBe("string");
    expect(cuerpos[1].model).toBe("anthropic/claude-haiku-5.5");
    expect(Array.isArray(cuerpos[1].messages[0].content)).toBe(true);
    expect(cuerpos[1].max_tokens).toBe(cfg().maxTokensSalida);
  });
});

describe("historial acotado", () => {
  const h = Array.from({ length: 10 }, (_, i) => ({ rol: (i % 2 ? "asistente" : "usuario") as "usuario" | "asistente", texto: `mensaje ${i} `.padEnd(100, "x") }));
  it("se queda con los últimos N mensajes", () => {
    const m = historialAMensajes(h, { historialMensajes: 4, historialCaracteres: 10_000 });
    expect(m).toHaveLength(4);
    expect(String((m[3] as { content: string }).content)).toContain("mensaje 9");
  });
  it("y con el tope de caracteres, descartando lo más viejo", () => {
    expect(historialAMensajes(h, { historialMensajes: 10, historialCaracteres: 250 })).toHaveLength(2);
  });
  it("los topes salen de las variables de entorno", () => {
    vi.stubEnv("ASISTENTE_HISTORIAL_MENSAJES", "2");
    vi.stubEnv("ASISTENTE_MODELO_FUERTE", "x/y");
    const c = leerConfig();
    expect([c.historialMensajes, c.modeloFuerte]).toEqual([2, "x/y"]);
    vi.unstubAllEnvs();
    expect(leerConfig().modeloFuerte).toBe("");
  });
});

describe("prompt más corto y con prefijo estable", () => {
  const armar = (r: RolBanco, mensaje = "¿Cómo se calcula el presentismo?", pantalla = "/liquidaciones/12") => {
    const ctx = contextoDeRol(r);
    const herr = herramientasDisponibles(ctx).map((d) => d.function.name);
    return armarPromptSistema({ pantalla, mensaje, rol: r, tipoAcceso: "empresa", modalidad: "TERCERIZADA", modulos: [...ctx.modulos], permisos: [...ctx.permisos], herramientas: herr, empresa: "Demo", capacidades: capacidadesDe(ctx) });
  };

  it("empieza con el prefijo estable (reglas + cómo ayudar), igual para todos los roles", () => {
    for (const r of ROLES_BANCO) expect(armar(r).startsWith(PREFIJO_ESTABLE)).toBe(true);
  });

  it("no repite la lista cruda de permisos cuando ya viene lo que puede y no puede", () => {
    expect(armar("LIQUIDADOR")).not.toContain("Permisos efectivos");
    expect(armar("LIQUIDADOR")).toContain("Esta persona PUEDE");
  });

  it("el prompt por rol queda acotado (≈ 4 caracteres por token)", () => {
    for (const r of ROLES_BANCO) expect(armar(r).length / 4, r).toBeLessThan(3000);
  });
});

describe("resultado de herramientas acotado", () => {
  it("no toca lo corto y recorta lo largo con una marca", () => {
    expect(recortarResultado("corto", 100)).toBe("corto");
    const r = recortarResultado("x".repeat(500), 100);
    expect(r.length).toBeLessThan(150);
    expect(r).toContain("recortado");
  });
});
