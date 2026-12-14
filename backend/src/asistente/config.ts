// Configuración del asistente: todo sale de variables de entorno, leído en cada uso (los tests las cambian).
// La clave de OpenRouter NUNCA se devuelve ni se loguea: solo la lee el cliente de openrouter.ts.

export interface ConfigAsistente {
  modelo: string;
  // Modelo fuerte para preguntas difíciles (fórmulas, diagnósticos). Vacío = no hay enrutado: todo va al modelo base.
  modeloFuerte: string;
  // Historial que se reenvía en cada consulta (lo más reciente primero hasta el tope).
  historialMensajes: number;
  historialCaracteres: number;
  // Marca el prefijo estable del prompt para que el proveedor lo cachee (hoy: modelos anthropic/*).
  cachePrompt: boolean;
  maxTokensSalida: number;
  timeoutMs: number;
  reintentos: number;
  maxRondasHerramientas: number;
  // Límites diarios (día calendario de Argentina). 0 = sin tope.
  limiteMensajesUsuario: number;
  limiteMensajesEmpresa: number;
  limiteUsdUsuario: number;
  limiteUsdEmpresa: number;
  // Pedido por minuto y usuario (rate limit de la ruta).
  pedidosPorMinuto: number;
  // Precios de respaldo (USD por millón de tokens) cuando OpenRouter no informa el costo.
  precioEntradaUsdPorMTok: number;
  precioSalidaUsdPorMTok: number;
  // Pide a OpenRouter que use solo proveedores que no guardan ni entrenan con los datos.
  denegarRetencion: boolean;
}

export const MODELO_POR_DEFECTO = "mistralai/mistral-small-3.2-24b-instruct";

function entero(nombre: string, def: number, min = 0): number {
  const v = Number(process.env[nombre]);
  return Number.isFinite(v) && v >= min ? Math.floor(v) : def;
}
function decimal(nombre: string, def: number): number {
  const v = Number(process.env[nombre]);
  return Number.isFinite(v) && v >= 0 ? v : def;
}

export function leerConfig(): ConfigAsistente {
  return {
    modelo: (process.env.ASISTENTE_MODELO ?? "").trim() || MODELO_POR_DEFECTO,
    modeloFuerte: (process.env.ASISTENTE_MODELO_FUERTE ?? "").trim(),
    historialMensajes: entero("ASISTENTE_HISTORIAL_MENSAJES", 6),
    historialCaracteres: entero("ASISTENTE_HISTORIAL_CARACTERES", 3000),
    cachePrompt: (process.env.ASISTENTE_CACHE_PROMPT ?? "true").toLowerCase() !== "false",
    maxTokensSalida: entero("ASISTENTE_MAX_TOKENS_SALIDA", 700, 50),
    timeoutMs: entero("ASISTENTE_TIMEOUT_MS", 30_000, 1000),
    reintentos: entero("ASISTENTE_REINTENTOS", 1),
    maxRondasHerramientas: entero("ASISTENTE_MAX_RONDAS", 3, 1),
    limiteMensajesUsuario: entero("ASISTENTE_LIMITE_MENSAJES_USUARIO", 40),
    limiteMensajesEmpresa: entero("ASISTENTE_LIMITE_MENSAJES_EMPRESA", 400),
    limiteUsdUsuario: decimal("ASISTENTE_LIMITE_USD_USUARIO", 0.5),
    limiteUsdEmpresa: decimal("ASISTENTE_LIMITE_USD_EMPRESA", 5),
    pedidosPorMinuto: entero("ASISTENTE_PEDIDOS_POR_MINUTO", 12, 1),
    precioEntradaUsdPorMTok: decimal("ASISTENTE_PRECIO_ENTRADA_USD_MTOK", 0.1),
    precioSalidaUsdPorMTok: decimal("ASISTENTE_PRECIO_SALIDA_USD_MTOK", 0.3),
    denegarRetencion: (process.env.ASISTENTE_DENEGAR_RETENCION ?? "true").toLowerCase() !== "false",
  };
}

// Interruptor general (kill switch): ASISTENTE_ACTIVO=false lo apaga para todos, aunque el módulo esté encendido.
export function asistenteEncendido(): boolean {
  return (process.env.ASISTENTE_ACTIVO ?? "true").toLowerCase() !== "false";
}

export function hayClave(): boolean {
  return limpiarClave(process.env.OPENROUTER_API_KEY).length > 0;
}

export function limpiarClave(v: string | undefined): string {
  return (v ?? "").trim().replace(/^["']|["']$/g, "");
}
