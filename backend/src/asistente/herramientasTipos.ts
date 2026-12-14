// Tipos y piezas compartidas por las herramientas del asistente (F0 y F1). Sin dependencias de servicios:
// así `herramientas.ts` y `herramientasF1.ts` se importan entre sí sin ciclos en tiempo de ejecución.
import { z } from "zod";
import type { Conocimiento } from "./conocimiento";

export interface ContextoUsuario {
  idusuario: number;
  idempresa: number;
  esSuperadmin: boolean;
  permisos: ReadonlySet<string>;
  modulos: ReadonlySet<string>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fila = Record<string, any>;

// Acceso a datos, inyectable. Las implementaciones por defecto usan los MISMOS servicios que las rutas.
// Todo es LECTURA y todo recibe la empresa activa: lo de otra empresa responde «no encontrado».
export interface FuentesDatos {
  listarLiquidaciones(idempresa: number, idperiodo?: bigint): Promise<Fila[]>;
  buscarLegajoLiquidado(idempresa: number, idliquidacion: bigint, nrolegajo: number): Promise<bigint | null>;
  detalleLegajoLiquidado(idempresa: number, idliquidacion: bigint, idll: bigint): Promise<Fila>;
  listarPeriodos(idempresa: number): Promise<Fila[]>;
  // --- F1 ---
  empresaBasica(idempresa: number): Promise<{ nombre: string; modalidad: "TERCERIZADA" | "AUTOGESTION" | null }>;
  obtenerLiquidacion(idempresa: number, idliquidacion: bigint): Promise<Fila>;
  snapshotLiquidacion(idempresa: number, idliquidacion: bigint): Promise<Fila>;
  legajosLiquidadosConError(idempresa: number, idliquidacion: bigint): Promise<Fila[]>;
  /** Conceptos visibles para la empresa (sistema + convenio + propios) vigentes a `fecha` cuyo código empieza con `codigo`. */
  conceptosVigentes(idempresa: number, esSuperadmin: boolean, codigo: string, fecha: Date): Promise<Fila[]>;
  detalleConcepto(idempresa: number, esSuperadmin: boolean, idconcepto: bigint): Promise<Fila>;
  listarConvenios(idempresa: number, esSuperadmin: boolean): Promise<Fila[]>;
  detalleConvenio(idempresa: number, esSuperadmin: boolean, idconvenio: number, fecha: Date): Promise<Fila>;
  parametrosLegales(idempresa: number, esSuperadmin: boolean, fecha: Date): Promise<Fila[]>;
  /** Cuántos legajos activos hay y con qué convenio (agregado: sin datos de personas). */
  resumenLegajos(idempresa: number, fecha: Date): Promise<{ activos: number; sinCondicionVigente: number; porConvenio: Array<{ convenio: string; nombre: string; legajos: number }> }>;
  /** Un legajo por número o id, con su condición vigente a `fecha`. Sin nombre, documento ni cuenta. */
  datosLegajoParaDiagnostico(idempresa: number, ref: { idlegajo?: bigint; nrolegajo?: number }, fecha: Date): Promise<Fila | null>;
}

export interface ResultadoHerramienta {
  ok: boolean;
  datos?: unknown;
  error?: string;
}

export interface Enlace {
  texto: string;
  ruta: string;
}

export interface Herramienta<A> {
  nombre: string;
  descripcion: string;
  parametros: Record<string, unknown>;
  esquema: z.ZodType<A>;
  // Módulos: alcanza con tener AL MENOS UNO (como requireAlgunModulo). Vacío = no depende de un módulo.
  modulos: string[];
  // Permiso de la ruta equivalente; null = ninguno (ayuda).
  permiso: string | null;
  // Otros permisos que también habilitan la herramienta (alcanza con uno de `permiso` y `permisosAlternos`).
  permisosAlternos?: string[];
  ejecutar(ctx: ContextoUsuario, args: A, f: FuentesDatos, k: Conocimiento): Promise<unknown>;
}

const idTexto = z.string().regex(/^\d{1,18}$/, "id inválido");
export const idComoTexto = z.union([idTexto, z.number().int().positive().transform(String)]);
export const fechaTexto = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha inválida (AAAA-MM-DD)");
