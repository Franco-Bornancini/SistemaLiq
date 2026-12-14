import { api } from "@/lib/api";
import type { ItemLiquidado } from "@/features/liquidaciones/api";

// Costo laboral y simulador. Todo el contrato provisorio vive en ESTE archivo:
//  - costo de una liquidación / de un legajo liquidado: lo define T3 (backend) y todavía no está
//    en docs/liquidacion.md; los tipos de abajo son lo que el frontend espera.
//  - simulador: docs/simulador-contrato.md (el endpoint aún no existe).
// Importes siempre como string (nunca Number()).
//
// Para ver las pantallas sin backend: VITE_COSTO_MOCK=1 en frontend/.env.local (solo en desarrollo).
// Cuando los endpoints existan, se borra la sección MOCKS y las constantes MOCK.

/** Una línea de la apertura: lo que se descuenta al trabajador y lo que aporta el empleador (grupos de costo del backend). */
export interface FilaComposicion {
  /** SIPA, SINDICAL, OBRA_SOCIAL, INSSJP, ART, FAL, SCVO, OTROS_CCT, OTROS_TRABAJADOR. */
  clave: string;
  etiqueta: string;
  trabajador: string;
  empleador: string;
  total: string;
}

/**
 * Forma de `GET /liquidaciones/:id/legajos/:idll/costo` (docs/liquidacion.md, "Costo laboral").
 * Invariantes del backend: bruto = remunerativo + noRemunerativo · costoTotal = bruto + contribuciones ·
 * suma(grupos.trabajador) = descuentos · suma(grupos.empleador) = contribuciones.
 * El neto no es un grupo: la pantalla lo agrega como primera fila.
 */
export interface Costo {
  remunerativo: string;
  noRemunerativo: string;
  bruto: string;
  descuentos: string;
  neto: string;
  contribuciones: string;
  costoTotal: string;
  grupos: FilaComposicion[];
  /** Una línea por aporte o contribución (solo en el costo de un legajo). */
  detalle?: { codigo: string; descripcion: string; tipo: string; lado: "TRABAJADOR" | "EMPLEADOR"; grupo: string; importe: string }[];
  /** Cantidad de legajos que suman (solo en el costo de una liquidación). */
  legajos?: number;
}

/** `GET /liquidaciones/:id/costo`: totales y grupos vienen separados. */
interface CostoLiquidacionApi {
  legajos: number;
  totales: Omit<Costo, "grupos" | "detalle" | "legajos">;
  grupos: FilaComposicion[];
}

export interface ConceptoSimulado extends ItemLiquidado {}

export interface EntradasSimulacion {
  idconvenio: number;
  idcategoria: number;
  /** Años enteros de antigüedad. */
  anios: number;
  /** Horas semanales (48 = jornada completa del convenio). */
  horasSemanales: number;
  anio: number;
  mes: number;
}

export interface ResultadoSimulacion {
  fechaReglas: string;
  convenio: { idconvenio: number; codigo: string; nmconvenio: string };
  categoria: { idcategoria: number; codigo: string; nmcategoria: string };
  /** Lo que leyó el motor: antigüedad, días, horas, escala usada. */
  entradas: Record<string, string>;
  totales: { remunerativo: string; noRemunerativo: string; descuentos: string; neto: string; contribuciones: string; costoTotal: string };
  items: ConceptoSimulado[];
  bases: { codigoBase: string; importe: string }[];
  costo: Costo;
  /** Avisos del backend, p. ej. "escala de otro mes" o parámetros provisorios. */
  avisos: string[];
}

const MOCK_ACTIVO = import.meta.env.DEV && import.meta.env.VITE_COSTO_MOCK === "1";
export const usandoMocks = MOCK_ACTIVO;

export const costoDeLiquidacion = (idliquidacion: string): Promise<Costo> =>
  MOCK_ACTIVO
    ? Promise.resolve({ ...MOCK_COSTO, detalle: undefined, legajos: 1 })
    : api.get<CostoLiquidacionApi>(`/liquidaciones/${idliquidacion}/costo`).then((r) => ({ ...r.totales, grupos: r.grupos, legajos: r.legajos }));

export const costoDeLegajoLiquidado = (idliquidacion: string, idll: string): Promise<Costo> =>
  MOCK_ACTIVO ? Promise.resolve(MOCK_COSTO) : api.get<Costo>(`/liquidaciones/${idliquidacion}/legajos/${idll}/costo`);

export const simularLiquidacion = (e: EntradasSimulacion): Promise<ResultadoSimulacion> =>
  MOCK_ACTIVO ? Promise.resolve(MOCK_SIMULACION) : api.post<ResultadoSimulacion>("/simulaciones/liquidacion", e);

// ─────────────────────────────────── MOCKS ───────────────────────────────────
// Caso de oro de docs/liquidacion-comercio-diseno.md (Administrativo A, 10 años, dic 2026).

const MOCK_COSTO: Costo = {
  remunerativo: "1539252.00",
  noRemunerativo: "119166.66",
  bruto: "1658418.66",
  descuentos: "306708.30",
  neto: "1351710.36",
  contribuciones: "493719.95",
  costoTotal: "2152138.61",
  grupos: [
    { clave: "SIPA", etiqueta: "Seguridad social (SIPA)", trabajador: "169317.72", empleador: "237498.49", total: "406816.21" },
    { clave: "SINDICAL", etiqueta: "Costo sindical", trabajador: "41460.46", empleador: "34391.11", total: "75851.57" },
    { clave: "OBRA_SOCIAL", etiqueta: "Obra social", trabajador: "49752.56", empleador: "99505.12", total: "149257.68" },
    { clave: "INSSJP", etiqueta: "INSSJP (Ley 19.032)", trabajador: "46177.56", empleador: "0", total: "46177.56" },
    { clave: "ART", etiqueta: "ART + FFEP", trabajador: "0", empleador: "51762.56", total: "51762.56" },
    { clave: "FAL", etiqueta: "FAL (Fondo de Asistencia Laboral)", trabajador: "0", empleador: "38306.21", total: "38306.21" },
    { clave: "SCVO", etiqueta: "Seguro de Vida Obligatorio", trabajador: "0", empleador: "424.62", total: "424.62" },
    { clave: "OTROS_CCT", etiqueta: "Otros del convenio", trabajador: "0", empleador: "31831.84", total: "31831.84" },
  ],
  detalle: [
    { codigo: "6110", descripcion: "SIPA 15,5 %", tipo: "CONTRIBUCION", lado: "EMPLEADOR", grupo: "SIPA", importe: "237498.49" },
    { codigo: "6120", descripcion: "FAL 2,5 %", tipo: "CONTRIBUCION", lado: "EMPLEADOR", grupo: "FAL", importe: "38306.21" },
    { codigo: "6010", descripcion: "Jubilación 11 %", tipo: "APORTE", lado: "TRABAJADOR", grupo: "SIPA", importe: "169317.72" },
  ],
};

const it = (
  orden: number,
  codigo: string,
  descripcion: string,
  tipo: ItemLiquidado["tipo"],
  importe: string,
  formula: string | null,
  bases: string[] = [],
  entradas: Record<string, string> = {}
): ItemLiquidado => ({
  codigo,
  descripcion,
  tipo,
  imprimeRecibo: true,
  orden,
  cantidad: null,
  base: null,
  importe,
  importeSinRedondeo: importe,
  formula,
  entradas,
  bases: bases.map((b) => ({ base: b, signo: 1 })),
});

const MOCK_SIMULACION: ResultadoSimulacion = {
  fechaReglas: "2026-12-31T00:00:00.000Z",
  convenio: { idconvenio: 1, codigo: "130-75", nmconvenio: "Empleados de Comercio" },
  categoria: { idcategoria: 1, codigo: "ADM_A", nmcategoria: "Administrativo A" },
  entradas: { "escala.basico": "1291680.00", anios_antiguedad: "10", dias_periodo: "30", horas_semanales: "48" },
  totales: { remunerativo: "1539252.00", noRemunerativo: "119166.66", descuentos: "306708.30", neto: "1351710.36", contribuciones: "493719.95", costoTotal: "2152138.61" },
  items: [
    it(1, "BASICO", "Básico", "REMUNERATIVO", "1291680.00", "escala.basico * dias_periodo / 30", ["JUBILACION", "OBRA_SOCIAL", "SINDICAL", "ART"], { "escala.basico": "1291680.00", dias_periodo: "30" }),
    it(2, "ANTIG", "Antigüedad", "REMUNERATIVO", "129168.00", "0.01 * anios_antiguedad * BASICO", ["JUBILACION", "OBRA_SOCIAL", "SINDICAL", "ART"], { anios_antiguedad: "10" }),
    it(3, "PRESENT", "Asistencia y puntualidad (Art. 40)", "REMUNERATIVO", "118404.00", "(BASICO + ANTIG) / 12", ["JUBILACION", "OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(4, "NR_RECOMP", "Recomposición Ac. Abril 2026", "NO_REMUNERATIVO", "20000.00", "param.monto", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(5, "NR_RECOMP_ANT", "Antigüedad s/ Recomposición", "NO_REMUNERATIVO", "2000.00", "0.01 * anios_antiguedad * NR_RECOMP", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(6, "NR_RECOMP_PRES", "Presentismo s/ Recomposición", "NO_REMUNERATIVO", "1833.33", "(NR_RECOMP + NR_RECOMP_ANT) / 12", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(7, "NR_INCR", "Incremento Ac. Abril 2026", "NO_REMUNERATIVO", "80000.00", "param.monto", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(8, "NR_INCR_ANT", "Antigüedad s/ Incremento", "NO_REMUNERATIVO", "8000.00", "0.01 * anios_antiguedad * NR_INCR", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(9, "NR_INCR_PRES", "Presentismo s/ Incremento", "NO_REMUNERATIVO", "7333.33", "(NR_INCR + NR_INCR_ANT) / 12", ["OBRA_SOCIAL", "SINDICAL", "ART"]),
    it(10, "JUB", "Jubilación", "APORTE", "169317.72", "0.11 * base.JUBILACION"),
    it(11, "INSSJP", "Ley 19.032 (INSSJP)", "APORTE", "46177.56", "0.03 * base.JUBILACION"),
    it(12, "OSECAC", "Obra social OSECAC", "APORTE", "49752.56", "0.03 * base.OBRA_SOCIAL"),
    it(13, "ART100", "Aporte solidario Art. 100", "APORTE", "33168.37", "0.02 * base.SINDICAL"),
    it(14, "FAECYS", "FAECyS Art. 100", "APORTE", "8292.09", "0.005 * base.SINDICAL"),
  ],
  bases: [
    { codigoBase: "JUBILACION", importe: "1539252.00" },
    { codigoBase: "OBRA_SOCIAL", importe: "1658418.66" },
    { codigoBase: "SINDICAL", importe: "1658418.66" },
    { codigoBase: "ART", importe: "1658418.66" },
  ],
  costo: MOCK_COSTO,
  avisos: ["Datos de ejemplo (VITE_COSTO_MOCK): no vienen del backend."],
};
