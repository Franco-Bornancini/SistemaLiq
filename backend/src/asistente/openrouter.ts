// Cliente mínimo de OpenRouter (API compatible con OpenAI). Reglas:
//  - la clave solo se lee acá, de OPENROUTER_API_KEY, y no aparece en logs, errores ni respuestas;
//  - no se loguea el contenido de las conversaciones (ni el pedido ni la respuesta, ni el cuerpo de los errores);
//  - tope de tokens de salida, timeout por intento y UN reintento corto ante red caída, 429 o 5xx.
// El `fetch` es inyectable: los tests lo simulan y no tocan la red.
import { limpiarClave, type ConfigAsistente } from "./config";
import { PREFIJO_ESTABLE } from "./contexto";

export interface LlamadaHerramienta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type MensajeLLM =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: LlamadaHerramienta[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface DefHerramienta {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface PedidoLLM {
  mensajes: MensajeLLM[];
  herramientas?: DefHerramienta[];
  // true: el modelo tiene que llamar a una herramienta antes de responder (tool_choice "required").
  exigirHerramienta?: boolean;
  // Modelo de ESTE pedido (enrutado por dificultad). Por defecto config.modelo.
  modelo?: string;
}

export interface RespuestaLLM {
  contenido: string | null;
  llamadas: LlamadaHerramienta[];
  tokensEntrada: number;
  tokensSalida: number;
  // Costo informado por OpenRouter (USD), o null si no lo informó.
  costoUsd: number | null;
  modelo: string;
}

export interface ClienteLLM {
  completar(pedido: PedidoLLM): Promise<RespuestaLLM>;
}

// Error del proveedor de IA, ya traducido para el usuario (sin cuerpo ni clave).
export class ErrorLLM extends Error {
  constructor(message: string, public statusCode: number, public reintentable = false) {
    super(message);
    this.name = "ErrorLLM";
  }
}

const URL_API = "https://openrouter.ai/api/v1/chat/completions";
const ESPERA_REINTENTO_MS = 600;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface OpcionesCliente {
  config: ConfigAsistente;
  fetchImpl?: typeof fetch;
  // Por defecto OPENROUTER_API_KEY. Solo para tests.
  clave?: string;
  esperaReintentoMs?: number;
}

// Prompt caching: los modelos anthropic/* lo piden explícito (cache_control en el bloque del sistema); los demás
// (deepseek, openai, gemini 2.5…) cachean solos el prefijo repetido. El prompt arma primero lo estable
// (reglas + cómo ayudar) y al final lo que cambia por pregunta, para que el prefijo coincida entre consultas.
export function marcarPrefijoCacheable(mensajes: MensajeLLM[], modelo: string, activo: boolean): unknown[] {
  if (!activo || !/^anthropic\//.test(modelo)) return mensajes;
  return mensajes.map((m, i) => {
    if (i !== 0 || m.role !== "system" || !m.content.startsWith(PREFIJO_ESTABLE)) return m;
    const resto = m.content.slice(PREFIJO_ESTABLE.length);
    const bloques: unknown[] = [{ type: "text", text: PREFIJO_ESTABLE, cache_control: { type: "ephemeral" } }];
    if (resto.trim()) bloques.push({ type: "text", text: resto });
    return { role: "system", content: bloques };
  });
}

export function crearClienteOpenRouter(op: OpcionesCliente): ClienteLLM {
  const { config } = op;
  const fetchImpl = op.fetchImpl ?? fetch;
  const espera = op.esperaReintentoMs ?? ESPERA_REINTENTO_MS;

  async function intentar(pedido: PedidoLLM, clave: string): Promise<RespuestaLLM> {
    const modelo = pedido.modelo || config.modelo;
    const cuerpo = {
      model: modelo,
      messages: marcarPrefijoCacheable(pedido.mensajes, modelo, config.cachePrompt),
      ...(pedido.herramientas?.length ? { tools: pedido.herramientas, tool_choice: pedido.exigirHerramienta ? "required" : "auto" } : {}),
      max_tokens: config.maxTokensSalida,
      temperature: 0.2,
      usage: { include: true },
      ...(config.denegarRetencion ? { provider: { data_collection: "deny" } } : {}),
    };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), config.timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(URL_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json", "X-Title": "Vetria" },
        body: JSON.stringify(cuerpo),
        signal: ctrl.signal,
      });
    } catch (e) {
      const agotado = e instanceof Error && e.name === "AbortError";
      throw new ErrorLLM(agotado ? "El asistente tardó demasiado en responder." : "No se pudo conectar con el servicio de IA.", agotado ? 504 : 502, true);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      // El cuerpo del error no se lee ni se guarda: podría repetir parte del pedido.
      const reintentable = res.status === 429 || res.status >= 500;
      throw new ErrorLLM(
        res.status === 429 ? "El servicio de IA está saturado. Probá de nuevo en un momento." : res.status === 401 || res.status === 403 ? "El servicio de IA no está autorizado (revisar la configuración)." : "El servicio de IA no pudo responder.",
        res.status === 429 ? 503 : 502,
        reintentable
      );
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new ErrorLLM("El servicio de IA devolvió una respuesta ilegible.", 502, true);
    }
    return interpretar(json, modelo);
  }

  return {
    async completar(pedido) {
      const clave = limpiarClave(op.clave ?? process.env.OPENROUTER_API_KEY);
      if (!clave) throw new ErrorLLM("El asistente no está configurado.", 503);
      let ultimo: ErrorLLM | undefined;
      for (let i = 0; i <= config.reintentos; i++) {
        try {
          return await intentar(pedido, clave);
        } catch (e) {
          if (!(e instanceof ErrorLLM)) throw e;
          ultimo = e;
          if (!e.reintentable || i === config.reintentos) break;
          await dormir(espera);
        }
      }
      throw ultimo!;
    },
  };
}

// Tolerante: el contenido puede venir null cuando hay llamadas a herramientas.
export function interpretar(json: unknown, modeloPedido: string): RespuestaLLM {
  const j = json as {
    model?: string;
    choices?: { message?: { content?: unknown; tool_calls?: unknown } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  const msg = j?.choices?.[0]?.message;
  if (!msg) throw new ErrorLLM("El servicio de IA devolvió una respuesta vacía.", 502, true);
  const llamadas: LlamadaHerramienta[] = Array.isArray(msg.tool_calls)
    ? (msg.tool_calls as { id?: unknown; function?: { name?: unknown; arguments?: unknown } }[])
        .filter((c) => typeof c?.function?.name === "string")
        .map((c, i) => ({
          id: typeof c.id === "string" && c.id ? c.id : `llamada_${i}`,
          type: "function" as const,
          function: { name: String(c.function!.name), arguments: typeof c.function!.arguments === "string" ? c.function!.arguments : JSON.stringify(c.function!.arguments ?? {}) },
        }))
    : [];
  return {
    contenido: typeof msg.content === "string" ? msg.content : null,
    llamadas,
    tokensEntrada: Number(j.usage?.prompt_tokens) || 0,
    tokensSalida: Number(j.usage?.completion_tokens) || 0,
    costoUsd: typeof j.usage?.cost === "number" && Number.isFinite(j.usage.cost) ? j.usage.cost : null,
    modelo: typeof j.model === "string" ? j.model : modeloPedido,
  };
}
