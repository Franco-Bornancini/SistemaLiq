import { aTexto, calcularLegajo, entradasCalendario, resolverReglas, type DatosReglas } from "../motor";
import { armarCostoLegajo, claveDeObservaciones, type CostoLegajo, type ItemCosto } from "./costo";

// Simulador de costo (docs/simulador-contrato.md): "cuánto cobra y cuánto cuesta una persona de la categoría X con N años en tal mes".
// Módulo puro y sin base de datos: recibe el catálogo ya cargado (el mismo `DatosReglas` que usa una liquidación real) y
// devuelve la apertura. Usa resolverReglas + calcularLegajo + armarCostoLegajo: no hay una segunda cuenta.

export interface EntradaSimulacion {
  idconvenio: number;
  idcategoria: number;
  anios: number;
  horasSemanales: number;
  anio: number;
  mes: number;
}

export interface ContextoSimulacion {
  idempresa: number;
  convenio: { idconvenio: number; codigo: string; nmconvenio: string };
  categoria: { idcategoria: number; codigo: string; nmcategoria: string };
  datos: DatosReglas;
  /** Observaciones de cada versión de concepto (id de versión → texto): ahí viene la etiqueta `costo:` y el aviso de "pendiente". */
  observaciones: Map<string, string | null>;
  /** Claves de parámetros legales cuya fuente está marcada como pendiente de validar. */
  clavesProvisorias: string[];
}

/** Error con código para el contrato (422 SIN_ESCALA, etc.). */
export class ErrorSimulacion extends Error {
  constructor(public codigo: string, message: string, public statusCode = 422) {
    super(message);
    this.name = "ErrorSimulacion";
  }
}

const dos = (d: { toFixed(n: number): string }) => d.toFixed(2);
const mm = (mes: number, anio: number) => `${String(mes).padStart(2, "0")}/${anio}`;

/** Último día del mes, YYYY-MM-DD. */
export function ultimoDiaDelMes(anio: number, mes: number): string {
  return new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
}

export function simularLiquidacion(ctx: ContextoSimulacion, e: EntradaSimulacion) {
  const fechaReglas = ultimoDiaDelMes(e.anio, e.mes);
  const desde = `${fechaReglas.slice(0, 8)}01`;

  const reglas = resolverReglas(ctx.datos, { fechaReglas, idempresa: ctx.idempresa, idconvenio: ctx.convenio.idconvenio, idcategoria: ctx.categoria.idcategoria });
  if (!reglas.escala) {
    throw new ErrorSimulacion("SIN_ESCALA", `No hay escala cargada para ${ctx.categoria.nmcategoria} en ${mm(e.mes, e.anio)}`);
  }

  // Mes completo, sin ausencias: el ingreso se fija lejos en el pasado para que dias_vinculo y dias_liquidados valgan 30.
  const entradas: Record<string, string> = {
    anios_antiguedad: String(e.anios),
    meses_antiguedad: String(e.anios * 12),
    ...entradasCalendario({ fechaDesde: desde, fechaHasta: fechaReglas }, "1900-01-01", null, "0"),
    horas_semanales: String(e.horasSemanales),
  };
  const resultado = calcularLegajo(entradas, reglas);
  const t = resultado.totales;

  const items = resultado.items.map((it) => ({
    codigo: it.codigo,
    descripcion: it.descripcion,
    tipo: it.tipo,
    imprimeRecibo: it.imprimeRecibo,
    orden: it.orden,
    cantidad: it.cantidad ? aTexto(it.cantidad) : null,
    base: it.base ? dos(it.base) : null,
    importe: dos(it.importe),
    importeSinRedondeo: aTexto(it.importeSinRedondeo.toDecimalPlaces(6)),
    formula: it.formula,
    entradas: it.entradas,
    bases: it.bases,
  }));

  const itemsCosto: ItemCosto[] = resultado.items.map((it) => ({
    codigo: it.codigo,
    descripcion: it.descripcion,
    tipo: it.tipo,
    importe: dos(it.importe),
    observaciones: it.idconceptoversion ? ctx.observaciones.get(it.idconceptoversion) ?? null : null,
  }));
  const costo: CostoLegajo = armarCostoLegajo(
    { totalRemunerativo: dos(t.remunerativo), totalNoRemunerativo: dos(t.noRemunerativo), totalDescuentos: dos(t.descuentos), neto: dos(t.neto), totalContribuciones: dos(t.contribuciones) },
    itemsCosto
  );

  return {
    fechaReglas: `${fechaReglas}T00:00:00.000Z`,
    convenio: ctx.convenio,
    categoria: ctx.categoria,
    entradas: { ...entradas, "escala.basico": reglas.escala.basico },
    totales: {
      remunerativo: dos(t.remunerativo),
      noRemunerativo: dos(t.noRemunerativo),
      descuentos: dos(t.descuentos),
      neto: dos(t.neto),
      contribuciones: dos(t.contribuciones),
      costoTotal: dos(t.remunerativo.plus(t.noRemunerativo).plus(t.contribuciones)),
    },
    items,
    bases: resultado.bases.map((b) => ({ codigoBase: b.codigo, importe: dos(b.importe) })),
    costo,
    avisos: armarAvisos(ctx, e, reglas.parametrosLegales, resultado.items),
  };
}

function armarAvisos(ctx: ContextoSimulacion, e: EntradaSimulacion, legales: Record<string, string>, items: { codigo: string; descripcion: string; tipo: string; idconcepto: string | null; idconceptoversion: string | null }[]): string[] {
  const avisos = [
    `Simulación de un mes completo (30 días), sin ausencias, novedades ni adicionales que dependan de datos del legajo.`,
  ];
  if (e.horasSemanales < 48) avisos.push(`Jornada de ${e.horasSemanales} hs semanales: los haberes se prorratean contra la jornada completa de 48 hs según las reglas del convenio.`);

  const provisorias = ctx.clavesProvisorias.filter((c) => c in legales).sort();
  if (provisorias.length) avisos.push(`Parámetros legales pendientes de validar (provisorios): ${provisorias.join(", ")}. Confirmalos con el contador antes de usar el número.`);

  const empresaPorConcepto = new Map(ctx.datos.empresaConceptos.filter((x) => x.idempresa === ctx.idempresa && x.activo !== false).map((x) => [x.idconcepto, x]));
  for (const it of items) {
    const esArt = claveDeObservaciones(it.idconceptoversion ? ctx.observaciones.get(it.idconceptoversion) : null) === "ART";
    const propio = it.idconcepto ? empresaPorConcepto.has(it.idconcepto) : false;
    if (esArt && !propio) avisos.push(`La ART de la empresa no está configurada: «${it.descripcion}» usa los valores por defecto del sistema.`);
    else if (!esArt && propio) avisos.push(`Incluye «${it.descripcion}» porque la empresa lo tiene activo.`);
  }
  return avisos;
}
