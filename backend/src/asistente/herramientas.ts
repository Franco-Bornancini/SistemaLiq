// Herramientas de LECTURA del asistente: una lista cerrada, sin SQL libre ni escritura.
// Cada una se ejecuta con el contexto del usuario (empresa activa, permisos y módulos ya resueltos) y valida
// permiso y módulo igual que la ruta equivalente. Si falta permiso o módulo NO se ejecuta nada.
// Lo que devuelven son listas blancas de campos (sin DNI, CUIL, CBU ni nombres de personas) y además pasa
// por sanearParaModelo antes de viajar al modelo.
import { z } from "zod";
import * as liq from "../services/liquidaciones.service";
import * as periodos from "../services/periodos.service";
import { prisma } from "../services/prisma";
import type { DefHerramienta } from "./openrouter";
import { ayudaDePantalla, buscarEnAyudas, buscarEnManual, claveDePantalla, CONOCIMIENTO, type Conocimiento } from "./conocimiento";
import { sanearParaModelo } from "./privacidad";

export interface ContextoUsuario {
  idusuario: number;
  idempresa: number;
  esSuperadmin: boolean;
  permisos: ReadonlySet<string>;
  modulos: ReadonlySet<string>;
}

// Acceso a datos, inyectable. Las implementaciones por defecto usan los MISMOS servicios que las rutas.
export interface FuentesDatos {
  listarLiquidaciones(idempresa: number, idperiodo?: bigint): Promise<Array<Record<string, unknown>>>;
  buscarLegajoLiquidado(idempresa: number, idliquidacion: bigint, nrolegajo: number): Promise<bigint | null>;
  detalleLegajoLiquidado(idempresa: number, idliquidacion: bigint, idll: bigint): Promise<Record<string, unknown>>;
  listarPeriodos(idempresa: number): Promise<Array<Record<string, unknown>>>;
}

export const fuentesReales: FuentesDatos = {
  async listarLiquidaciones(idempresa, idperiodo) {
    return liq.listarLiquidaciones(idempresa, idperiodo) as unknown as Array<Record<string, unknown>>;
  },
  async buscarLegajoLiquidado(idempresa, idliquidacion, nrolegajo) {
    const f = await prisma.liquidacionLegajo.findFirst({ where: { idempresa, idliquidacion, nrolegajo }, select: { idliquidacionlegajo: true } });
    return f?.idliquidacionlegajo ?? null;
  },
  async detalleLegajoLiquidado(idempresa, idliquidacion, idll) {
    return liq.detalleLegajoLiquidado(idempresa, idliquidacion, idll) as unknown as Record<string, unknown>;
  },
  async listarPeriodos(idempresa) {
    return periodos.listarPeriodos(idempresa) as unknown as Array<Record<string, unknown>>;
  },
};

export interface ResultadoHerramienta {
  ok: boolean;
  // Lo que se le entrega al modelo (ya saneado).
  datos?: unknown;
  error?: string;
}

interface Herramienta<A> {
  nombre: string;
  descripcion: string;
  parametros: Record<string, unknown>;
  esquema: z.ZodType<A>;
  // Módulos: alcanza con tener AL MENOS UNO (como requireAlgunModulo). Vacío = no depende de un módulo.
  modulos: string[];
  // Permiso de la ruta equivalente; null = ninguno (ayuda).
  permiso: string | null;
  ejecutar(ctx: ContextoUsuario, args: A, f: FuentesDatos, k: Conocimiento): Promise<unknown>;
}

const idTexto = z.string().regex(/^\d{1,18}$/, "id inválido");
const idComoTexto = z.union([idTexto, z.number().int().positive().transform(String)]);

const ayudaModulo: Herramienta<{ pantalla?: string; buscar?: string }> = {
  nombre: "ayuda_modulo",
  descripcion: "Devuelve la ayuda oficial de una pantalla de Vetria (por su ruta, ej. /liquidaciones) o busca en la ayuda y el manual cómo hacer algo. Usala para preguntas de «cómo hago X».",
  parametros: {
    type: "object",
    properties: {
      pantalla: { type: "string", description: "Ruta de la pantalla, ej. /novedades o /liquidaciones/:id" },
      buscar: { type: "string", description: "Palabras clave de lo que el usuario quiere hacer" },
    },
  },
  esquema: z.object({ pantalla: z.string().max(200).optional(), buscar: z.string().max(200).optional() }).strict(),
  modulos: [],
  permiso: null,
  async ejecutar(_ctx, a, _f, k) {
    const out: Record<string, unknown> = {};
    if (a.pantalla) {
      const h = ayudaDePantalla(a.pantalla, k);
      out.pantalla = h ? { ruta: h.clave, ayuda: h.texto } : "No hay ayuda cargada para esa pantalla.";
    }
    if (a.buscar) {
      out.ayudas = buscarEnAyudas(a.buscar, 2, k).map((x) => ({ ruta: x.clave, ayuda: x.texto.slice(0, 2500) }));
      out.manual = buscarEnManual(a.buscar, 2, k).map((s) => ({ seccion: s.titulo, texto: s.texto.slice(0, 1800) }));
    }
    if (!a.pantalla && !a.buscar) return { error: "Indicá `pantalla` o `buscar`." };
    return out;
  },
};

const listarMisLiquidaciones: Herramienta<{ idperiodo?: string }> = {
  nombre: "listar_liquidaciones",
  descripcion: "Lista las liquidaciones de la empresa activa con su estado (preliquidada, cerrada, anulada...), período y novedades pendientes. Solo lectura.",
  parametros: { type: "object", properties: { idperiodo: { type: "string", description: "Opcional: id del período para filtrar" } } },
  esquema: z.object({ idperiodo: idComoTexto.optional() }).strict(),
  modulos: ["LIQUIDACION"],
  permiso: "liquidaciones.ver",
  async ejecutar(ctx, a, f) {
    const filas = await f.listarLiquidaciones(ctx.idempresa, a.idperiodo ? BigInt(a.idperiodo) : undefined);
    return {
      cantidad: filas.length,
      mostradas: Math.min(filas.length, 20),
      liquidaciones: filas.slice(0, 20).map((l) => {
        const p = l.periodo as { anio?: number; mes?: number } | undefined;
        return {
          idliquidacion: l.idliquidacion,
          idperiodo: l.idperiodo,
          periodo: p ? `${p.anio}-${String(p.mes).padStart(2, "0")}` : null,
          tipo: l.tipo,
          nro: l.nro,
          estado: l.estado,
          calculadaAt: l.calculadaAt ?? null,
          cerradaAt: l.cerradaAt ?? null,
          novedadesPendientes: l.novedadesPendientes ?? 0,
        };
      }),
    };
  },
};

const explicarTraza: Herramienta<{ idliquidacion: string; idliquidacionlegajo?: string; nrolegajo?: number; codigo?: string }> = {
  nombre: "explicar_traza_concepto",
  descripcion:
    "Trae la trazabilidad (fórmula, valores de entrada, base e importe) de un concepto del recibo de un legajo ya liquidado, para explicar por qué dio ese importe. " +
    "Sin `codigo` devuelve la lista de conceptos del recibo. No devuelve nombre, DNI, CUIL ni CBU. Solo lectura: no recalcula.",
  parametros: {
    type: "object",
    properties: {
      idliquidacion: { type: "string", description: "Id de la liquidación" },
      idliquidacionlegajo: { type: "string", description: "Id del legajo liquidado (si se conoce)" },
      nrolegajo: { type: "integer", description: "Número de legajo (alternativa a idliquidacionlegajo)" },
      codigo: { type: "string", description: "Código del concepto, ej. 1020" },
    },
    required: ["idliquidacion"],
  },
  esquema: z.object({ idliquidacion: idComoTexto, idliquidacionlegajo: idComoTexto.optional(), nrolegajo: z.number().int().positive().optional(), codigo: z.string().trim().max(30).optional() }).strict(),
  modulos: ["LIQUIDACION"],
  permiso: "liquidaciones.ver",
  async ejecutar(ctx, a, f) {
    const idLiq = BigInt(a.idliquidacion);
    let idll = a.idliquidacionlegajo ? BigInt(a.idliquidacionlegajo) : null;
    if (!idll && a.nrolegajo) idll = await f.buscarLegajoLiquidado(ctx.idempresa, idLiq, a.nrolegajo);
    if (!idll) return { error: "No encontré ese legajo en la liquidación. Indicá idliquidacionlegajo o nrolegajo." };
    const det = await f.detalleLegajoLiquidado(ctx.idempresa, idLiq, idll); // 404 si es de otra empresa (lo traduce el servicio)
    const items = (det.items as Array<Record<string, unknown>> | undefined) ?? [];
    const resumen = (i: Record<string, unknown>) => ({ codigo: i.codigo, descripcion: i.descripcion, tipo: i.tipo, importe: i.importe });
    if (!a.codigo) return { estadoLegajoLiquidado: det.estado, conceptos: items.map(resumen) };
    const item = items.find((i) => String(i.codigo) === a.codigo);
    if (!item) return { error: `El recibo no tiene el concepto ${a.codigo}.`, conceptosDisponibles: items.map((i) => i.codigo) };
    return {
      estadoLegajoLiquidado: det.estado,
      concepto: {
        ...resumen(item),
        formula: item.formula ?? null,
        entradas: item.entradas ?? {},
        cantidad: item.cantidad ?? null,
        valorUnitario: item.valorUnitario ?? null,
        porcentaje: item.porcentaje ?? null,
        base: item.base ?? null,
        importeSinRedondeo: item.importeSinRedondeo ?? null,
        basesQueIntegra: item.bases ?? null,
      },
      nota: "El importe lo calculó el motor de Vetria; explicá la fórmula y las entradas sin recalcular.",
    };
  },
};

const estadoPeriodos: Herramienta<Record<string, never>> = {
  nombre: "estado_periodos",
  descripcion: "Muestra el estado de los períodos de la empresa activa (abierto/cerrado) y cuántas novedades hay cargadas, observadas y aprobadas; sirve para saber qué falta antes de liquidar.",
  parametros: { type: "object", properties: {} },
  esquema: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
  modulos: ["PRESENTISMO", "IMPORTACION", "LIQUIDACION"],
  permiso: "periodos.ver",
  async ejecutar(ctx, _a, f) {
    const filas = await f.listarPeriodos(ctx.idempresa);
    return {
      periodos: filas.slice(0, 12).map((p) => {
        const nov = (p.novedades as Record<string, number> | undefined) ?? {};
        const pendientes = Object.entries(nov).filter(([e]) => e !== "APROBADA").reduce((s, [, n]) => s + n, 0);
        return { idperiodo: p.idperiodo, anio: p.anio, mes: p.mes, tipo: p.tipo, estado: p.estado, novedadesPorEstado: nov, novedadesPendientesDeAprobar: pendientes };
      }),
    };
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const HERRAMIENTAS: Herramienta<any>[] = [ayudaModulo, listarMisLiquidaciones, explicarTraza, estadoPeriodos];

// ¿Puede el usuario usar esta herramienta? Mismo criterio que la ruta: algún módulo activo + permiso (el superadmin
// bypassea permisos pero no módulos, como requireModulo).
export function puedeUsar(ctx: ContextoUsuario, h: Pick<Herramienta<unknown>, "modulos" | "permiso">): { ok: true } | { ok: false; motivo: string } {
  if (h.modulos.length > 0 && !h.modulos.some((m) => ctx.modulos.has(m))) return { ok: false, motivo: "El módulo no está habilitado para esta empresa." };
  if (h.permiso && !ctx.esSuperadmin && !ctx.permisos.has(h.permiso)) return { ok: false, motivo: "El rol del usuario no tiene permiso para ver esto." };
  return { ok: true };
}

// Definiciones que se le ofrecen al modelo: solo las que el usuario puede usar.
export function herramientasDisponibles(ctx: ContextoUsuario): DefHerramienta[] {
  return HERRAMIENTAS.filter((h) => puedeUsar(ctx, h).ok).map((h) => ({
    type: "function" as const,
    function: { name: h.nombre, description: h.descripcion, parameters: h.parametros },
  }));
}

export interface EjecucionHerramienta {
  nombre: string;
  ok: boolean;
  // JSON listo para el mensaje `tool`.
  contenido: string;
}

export async function ejecutarHerramienta(
  ctx: ContextoUsuario,
  nombre: string,
  argumentosJson: string,
  f: FuentesDatos = fuentesReales,
  k: Conocimiento = CONOCIMIENTO
): Promise<EjecucionHerramienta> {
  const falla = (error: string): EjecucionHerramienta => ({ nombre, ok: false, contenido: JSON.stringify({ ok: false, error }) });
  const h = HERRAMIENTAS.find((x) => x.nombre === nombre);
  if (!h) return falla("Herramienta desconocida.");
  const permitido = puedeUsar(ctx, h);
  if (!permitido.ok) return falla(permitido.motivo); // no se ejecuta nada
  let args: unknown;
  try {
    args = argumentosJson.trim() ? JSON.parse(argumentosJson) : {};
  } catch {
    return falla("Los argumentos no son un JSON válido.");
  }
  const parsed = h.esquema.safeParse(args);
  if (!parsed.success) return falla("Argumentos inválidos: " + parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"} ${i.message}`).join("; "));
  try {
    const datos = await h.ejecutar(ctx, parsed.data, f, k);
    // Los datos van marcados como DATO para el modelo (ver el prompt de sistema).
    return { nombre, ok: true, contenido: JSON.stringify({ ok: true, datos: sanearParaModelo(datos) }) };
  } catch (e) {
    const status = e && typeof e === "object" && "statusCode" in e ? Number((e as { statusCode: number }).statusCode) : 0;
    // Mensajes de ServiceError (404 "no encontrado", etc.) son seguros; el resto no se detalla.
    return falla(status >= 400 && status < 500 && e instanceof Error ? e.message : "No se pudo leer ese dato.");
  }
}

export { claveDePantalla };
