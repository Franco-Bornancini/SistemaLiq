// Herramientas de LECTURA del asistente: una lista cerrada, sin SQL libre ni escritura.
// Cada una se ejecuta con el contexto del usuario (empresa activa, permisos y módulos ya resueltos) y valida
// permiso y módulo igual que la ruta equivalente. Si falta permiso o módulo NO se ejecuta nada.
// Lo que devuelven son listas blancas de campos (sin DNI, CUIL, CBU ni nombres de personas) y además pasa
// por sanearParaModelo antes de viajar al modelo.
import { z } from "zod";
import * as liq from "../services/liquidaciones.service";
import * as periodos from "../services/periodos.service";
import * as conceptosSrv from "../services/conceptos.service";
import * as conveniosSrv from "../services/convenios.service";
import * as parametrosSrv from "../services/parametros.service";
import { vistaDe } from "../services/vigencias";
import { prisma } from "../services/prisma";
import type { DefHerramienta } from "./openrouter";
import { ayudaDePantalla, buscarEnAyudas, buscarEnManual, claveDePantalla, CONOCIMIENTO, type Conocimiento } from "./conocimiento";
import { sanearParaModelo } from "./privacidad";
import { idComoTexto, type ContextoUsuario, type Enlace, type FuentesDatos, type Herramienta, type ResultadoHerramienta } from "./herramientasTipos";
import { HERRAMIENTAS_F1 } from "./herramientasF1";
import { enlaceValido } from "./rutas";

export type { ContextoUsuario, FuentesDatos, ResultadoHerramienta, Enlace };

type Fila = Record<string, unknown>;

// Implementaciones por defecto: los MISMOS servicios que las rutas, siempre con la empresa activa. Solo lectura.
export const fuentesReales: FuentesDatos = {
  async listarLiquidaciones(idempresa, idperiodo) {
    return liq.listarLiquidaciones(idempresa, idperiodo) as unknown as Fila[];
  },
  async buscarLegajoLiquidado(idempresa, idliquidacion, nrolegajo) {
    const f = await prisma.liquidacionLegajo.findFirst({ where: { idempresa, idliquidacion, nrolegajo }, select: { idliquidacionlegajo: true } });
    return f?.idliquidacionlegajo ?? null;
  },
  async detalleLegajoLiquidado(idempresa, idliquidacion, idll) {
    return liq.detalleLegajoLiquidado(idempresa, idliquidacion, idll) as unknown as Fila;
  },
  async listarPeriodos(idempresa) {
    return periodos.listarPeriodos(idempresa) as unknown as Fila[];
  },
  async empresaBasica(idempresa) {
    const e = await prisma.empresa.findUnique({ where: { idempresa }, select: { nmempresa: true, modalidad: true } });
    return { nombre: e?.nmempresa ?? "", modalidad: e?.modalidad ?? null };
  },
  async obtenerLiquidacion(idempresa, idliquidacion) {
    return liq.obtenerLiquidacion(idempresa, idliquidacion) as unknown as Fila;
  },
  async snapshotLiquidacion(idempresa, idliquidacion) {
    return liq.obtenerSnapshot(idempresa, idliquidacion) as unknown as Fila;
  },
  async legajosLiquidadosConError(idempresa, idliquidacion) {
    const r = await liq.listarLegajosLiquidados(idempresa, idliquidacion, { estado: "CON_ERROR", limite: 100 });
    // Solo lo necesario para diagnosticar: sin nombre ni CUIL.
    return r.items.map((i) => ({ idlegajo: i.idlegajo, nrolegajo: i.nrolegajo, errores: i.errores }));
  },
  async conceptosVigentes(idempresa, esSuperadmin, codigo, fecha) {
    const filas = await conceptosSrv.listarConceptos(await vistaDe(idempresa, esSuperadmin), { q: codigo || undefined, fecha });
    return filas as unknown as Fila[];
  },
  async detalleConcepto(idempresa, esSuperadmin, idconcepto) {
    return conceptosSrv.obtenerConcepto(await vistaDe(idempresa, esSuperadmin), idconcepto) as unknown as Fila;
  },
  async listarConvenios(idempresa, esSuperadmin) {
    return conveniosSrv.listarConvenios(await vistaDe(idempresa, esSuperadmin)) as unknown as Fila[];
  },
  async detalleConvenio(idempresa, esSuperadmin, idconvenio, fecha) {
    return conveniosSrv.obtenerConvenio(await vistaDe(idempresa, esSuperadmin), idconvenio, fecha) as unknown as Fila;
  },
  async parametrosLegales(idempresa, esSuperadmin, fecha) {
    return parametrosSrv.listarParametros(await vistaDe(idempresa, esSuperadmin), { fecha }) as unknown as Fila[];
  },
  async resumenLegajos(idempresa, fecha) {
    const vigente = { vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }], deletedAt: null };
    const activos = { idempresa, deletedAt: null, fechaIngreso: { lte: fecha }, OR: [{ fechaEgreso: null }, { fechaEgreso: { gte: fecha } }] };
    const [total, sinCond, conds] = await Promise.all([
      prisma.legajo.count({ where: activos }),
      prisma.legajo.count({ where: { ...activos, condiciones: { none: vigente } } }),
      prisma.legajoCondicion.findMany({ where: { idempresa, ...vigente, legajo: { is: activos }, idconvenio: { not: null } }, select: { convenio: { select: { codigo: true, nmconvenio: true } } } }),
    ]);
    const porConvenio = new Map<string, { convenio: string; nombre: string; legajos: number }>();
    for (const c of conds) {
      if (!c.convenio) continue;
      const x = porConvenio.get(c.convenio.codigo) ?? { convenio: c.convenio.codigo, nombre: c.convenio.nmconvenio, legajos: 0 };
      x.legajos++;
      porConvenio.set(c.convenio.codigo, x);
    }
    return { activos: total, sinCondicionVigente: sinCond, porConvenio: [...porConvenio.values()] };
  },
  async datosLegajoParaDiagnostico(idempresa, ref, fecha) {
    const l = await prisma.legajo.findFirst({
      where: { idempresa, deletedAt: null, ...(ref.idlegajo ? { idlegajo: ref.idlegajo } : { nrolegajo: ref.nrolegajo }) },
      select: {
        idlegajo: true, nrolegajo: true, fechaIngreso: true, fechaEgreso: true, fechaAntiguedad: true,
        condiciones: {
          where: { vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }], deletedAt: null },
          take: 1,
          orderBy: { vigenteDesde: "desc" },
          select: { idconvenio: true, idcategoria: true, jornada: true, horasSemanales: true, remuneracion: true, convenio: { select: { codigo: true } }, categoria: { select: { codigo: true, nmcategoria: true } } },
        },
      },
    });
    if (!l) return null;
    const c = l.condiciones[0];
    let escalaVigente: boolean | null = null;
    if (c?.idcategoria) {
      escalaVigente = (await prisma.convenioEscala.count({ where: { idcategoria: c.idcategoria, deletedAt: null, vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }] } })) > 0;
    }
    return {
      idlegajo: l.idlegajo, nrolegajo: l.nrolegajo, fechaIngreso: l.fechaIngreso, fechaEgreso: l.fechaEgreso, fechaAntiguedad: l.fechaAntiguedad,
      // La remuneración pactada no se informa (permiso aparte): solo si existe.
      condicion: c ? { idconvenio: c.idconvenio, idcategoria: c.idcategoria, jornada: c.jornada, horasSemanales: c.horasSemanales, remuneracionPactada: c.remuneracion !== null, convenio: c.convenio?.codigo ?? null, categoria: c.categoria ? `${c.categoria.codigo} ${c.categoria.nmcategoria}` : null, escalaVigente } : null,
    };
  },
};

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
export const HERRAMIENTAS: Herramienta<any>[] = [ayudaModulo, listarMisLiquidaciones, explicarTraza, estadoPeriodos, ...HERRAMIENTAS_F1];

// ¿Puede el usuario usar esta herramienta? Mismo criterio que la ruta: algún módulo activo + permiso (el superadmin
// bypassea permisos pero no módulos, como requireModulo).
export function puedeUsar(ctx: ContextoUsuario, h: Pick<Herramienta<unknown>, "modulos" | "permiso" | "permisosAlternos">): { ok: true } | { ok: false; motivo: string } {
  if (h.modulos.length > 0 && !h.modulos.some((m) => ctx.modulos.has(m))) return { ok: false, motivo: "El módulo no está habilitado para esta empresa." };
  if (h.permiso && !ctx.esSuperadmin && ![h.permiso, ...(h.permisosAlternos ?? [])].some((p) => ctx.permisos.has(p))) return { ok: false, motivo: "El rol del usuario no tiene permiso para ver esto." };
  return { ok: true };
}

// Definiciones que se le ofrecen al modelo: solo las que el usuario puede usar.
export function herramientasDisponibles(ctx: ContextoUsuario): DefHerramienta[] {
  return HERRAMIENTAS.filter((h) => puedeUsar(ctx, h).ok).map((h) => ({
    type: "function" as const,
    function: { name: h.nombre, description: h.descripcion, parameters: h.parametros },
  }));
}

// Tope del resultado de una herramienta que vuelve al modelo (caracteres ≈ 3,5 por token). Cada ronda lo reenvía:
// un resultado enorme multiplica el costo. Configurable con ASISTENTE_MAX_CARACTERES_HERRAMIENTA.
export function recortarResultado(json: string, tope = Number(process.env.ASISTENTE_MAX_CARACTERES_HERRAMIENTA) || 7000): string {
  return json.length <= tope ? json : json.slice(0, tope) + '…[resultado recortado por tamaño]';
}

export interface EjecucionHerramienta {
  nombre: string;
  ok: boolean;
  // JSON listo para el mensaje `tool`.
  contenido: string;
  // Enlaces internos para el panel (ya validados: ruta cerrada, ids numéricos, la persona puede abrirla).
  enlaces: Enlace[];
}

export async function ejecutarHerramienta(
  ctx: ContextoUsuario,
  nombre: string,
  argumentosJson: string,
  f: FuentesDatos = fuentesReales,
  k: Conocimiento = CONOCIMIENTO
): Promise<EjecucionHerramienta> {
  const falla = (error: string): EjecucionHerramienta => ({ nombre, ok: false, contenido: JSON.stringify({ ok: false, error }), enlaces: [] });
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
    const enlaces = enlacesDe(datos);
    return { nombre, ok: true, contenido: recortarResultado(JSON.stringify({ ok: true, datos: sanearParaModelo(datos) })), enlaces };
  } catch (e) {
    const status = e && typeof e === "object" && "statusCode" in e ? Number((e as { statusCode: number }).statusCode) : 0;
    // Mensajes de ServiceError (404 "no encontrado", etc.) son seguros; el resto no se detalla.
    return falla(status >= 400 && status < 500 && e instanceof Error ? e.message : "No se pudo leer ese dato.");
  }
}

// Los enlaces los arman las herramientas con rutas.ts; acá se vuelven a validar antes de salir hacia el panel.
function enlacesDe(datos: unknown): Enlace[] {
  const e = datos && typeof datos === "object" ? (datos as { enlaces?: unknown }).enlaces : undefined;
  return Array.isArray(e) ? e.filter(enlaceValido).slice(0, 5).map((x) => ({ texto: x.texto, ruta: x.ruta })) : [];
}

export { claveDePantalla };
