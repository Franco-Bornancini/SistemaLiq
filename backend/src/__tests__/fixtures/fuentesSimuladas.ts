// Fuentes de datos SIMULADAS del asistente (empresa 1 activa; la 2 existe para probar el aislamiento). Todo inventado.
// Las usan los tests y el script de prueba chica contra el proveedor real: ninguna toca la base.
import { mensajeErrorLegajo } from "../../liquidacion/mensajes";
import { ServiceError } from "../../utils/errores";
import type { FuentesDatos } from "../../asistente/herramientasTipos";

export const CUIL = "20123456783";
export const CBU = "0170099220000067797370";
export const SNAPSHOT = {
  esquema: 1,
  fechaReglas: "2026-12-31",
  conceptos: [
    { codigo: "1001", descripcion: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala * dias_liquidados / 30", condicion: null, formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [{ base: "JUBILACION", signo: 1 }, { base: "OBRA_SOCIAL", signo: 1 }], parametros: {} },
    { codigo: "1020", descripcion: "Asistencia y puntualidad", tipo: "REMUNERATIVO", formula: "(c1001 + c1010) / param.divisor_presentismo", condicion: "ausencias_injustificadas == 0 y dias_liquidados >= 20", formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [{ base: "JUBILACION", signo: 1 }], parametros: { divisor_presentismo: "12" } },
    { codigo: "6010", descripcion: "Jubilación 11 %", tipo: "APORTE", formula: "base.JUBILACION * legal.alicuota_jubilacion", condicion: null, formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [], parametros: {} },
  ],
  parametrosLegales: { alicuota_jubilacion: "0.11" },
  escalas: [],
};

export interface Espia { llamadas: Array<{ metodo: string; idempresa: number }> }

export function fuentes(opciones: { snapshot?: unknown; soloEmpresa?: number } = {}): { f: FuentesDatos; espia: Espia } {
  const espia: Espia = { llamadas: [] };
  const soloEmpresa = opciones.soloEmpresa ?? 1;
  const reg = (metodo: string, idempresa: number) => {
    espia.llamadas.push({ metodo, idempresa });
    // Como los servicios reales: lo de otra empresa responde «no encontrado».
    if (idempresa !== soloEmpresa) throw new ServiceError("Liquidación no encontrada", 404);
  };
  const f: FuentesDatos = {
    async listarLiquidaciones(e) { reg("listarLiquidaciones", e); return [{ idliquidacion: 12n, idperiodo: 3n, tipo: "ORDINARIA", nro: 1, estado: "PRELIQUIDADA", periodo: { anio: 2026, mes: 12 }, novedadesPendientes: 2 }]; },
    async buscarLegajoLiquidado(e) { reg("buscarLegajoLiquidado", e); return 55n; },
    async detalleLegajoLiquidado(e) {
      reg("detalleLegajoLiquidado", e);
      return {
        estado: "CALCULADO", apellidoNombre: "Pérez Juan", cuil: CUIL, datosReciboSnapshot: { cbu: CBU },
        entradas: { ausencias_injustificadas: "2", dias_liquidados: "28" },
        items: [{ codigo: "1001", descripcion: "Sueldo básico", tipo: "REMUNERATIVO", importe: "1205568.00", formula: "basico_escala * dias_liquidados / 30", entradas: { dias_liquidados: "28" } }],
      };
    },
    async listarPeriodos(e) { reg("listarPeriodos", e); return [{ idperiodo: 3n, anio: 2026, mes: 12, tipo: "MENSUAL", estado: "ABIERTO", novedades: { APROBADA: 4, CARGADA: 2 } }]; },
    async empresaBasica(e) { reg("empresaBasica", e); return { nombre: "Transporte Norte (demo)", modalidad: "TERCERIZADA" }; },
    async obtenerLiquidacion(e) {
      reg("obtenerLiquidacion", e);
      return { estado: "PRELIQUIDADA", tipo: "ORDINARIA", nro: 1, calculadaAt: new Date("2026-12-10"), periodo: { anio: 2026, mes: 12, estado: "ABIERTO" }, novedadesPendientes: 2, legajos: { CALCULADO: 3, CON_ERROR: 2 } };
    },
    async snapshotLiquidacion(e) { reg("snapshotLiquidacion", e); return { reglasSnapshot: "snapshot" in opciones ? opciones.snapshot : SNAPSHOT }; },
    async legajosLiquidadosConError(e) {
      reg("legajosLiquidadosConError", e);
      return [
        { idlegajo: 5n, nrolegajo: 12, errores: [{ codigo: "ENTRADA_FALTANTE", mensaje: mensajeErrorLegajo("ENTRADA_FALTANTE", "x", { variable: "horas_semanales" }) }] },
        { idlegajo: 6n, nrolegajo: 13, errores: [{ codigo: "SIN_CONDICION", mensaje: `El legajo no tiene una condición laboral vigente en la fecha de la liquidación (CUIL ${CUIL})` }] },
      ];
    },
    async conceptosVigentes(e) {
      reg("conceptosVigentes", e);
      return [
        { idconcepto: 20n, codigo: "1001", nmconcepto: "Sueldo básico", alcance: "CONVENIO", activo: true, versionVigente: { descripcion: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala * dias_liquidados / 30", condicion: null, formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [{ base: "JUBILACION", signo: 1 }] }, sobrescrituraVigente: null },
        { idconcepto: 21n, codigo: "1020", nmconcepto: "Asistencia y puntualidad", alcance: "CONVENIO", activo: true, versionVigente: { descripcion: "Asistencia y puntualidad", tipo: "REMUNERATIVO", formula: "(c1001 + c1010) / param.divisor_presentismo", condicion: "ausencias_injustificadas == 0 y dias_liquidados >= 20", formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [{ base: "JUBILACION", signo: 1 }] }, sobrescrituraVigente: null },
        { idconcepto: 22n, codigo: "6010", nmconcepto: "Jubilación 11 %", alcance: "SISTEMA", activo: true, versionVigente: { descripcion: "Jubilación", tipo: "APORTE", formula: "base.JUBILACION * legal.alicuota_jubilacion", condicion: null, formulaCantidad: null, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [] }, sobrescrituraVigente: null },
      ];
    },
    async detalleConcepto(e) {
      reg("detalleConcepto", e);
      return { convenios: [{ vigenteDesde: "2026-01-01", vigenteHasta: null, convenio: { codigo: "130-75" }, parametros: [{ clave: "divisor_presentismo", valorNumerico: "12", valorTexto: null }] }], sobrescrituras: [] };
    },
    async listarConvenios(e) { reg("listarConvenios", e); return [{ idconvenio: 1, codigo: "130-75", nmconvenio: "Empleados de Comercio", rubro: "Comercio", activo: true, cantidadCategorias: 2 }]; },
    async detalleConvenio(e) {
      reg("detalleConvenio", e);
      return {
        idconvenio: 1, codigo: "130-75", nmconvenio: "Empleados de Comercio",
        categorias: [
          { codigo: "ADM-A", nmcategoria: "Administrativo A", activa: true, escalaVigente: { basico: "1291680.00", vigenteDesde: "2026-12-01", vigenteHasta: null, origen: "planilla", valores: [{ clave: "suma_abril", valor: "80000" }] } },
          { codigo: "ADM-B", nmcategoria: "Administrativo B", activa: true, escalaVigente: null },
        ],
      };
    },
    async parametrosLegales(e) {
      reg("parametrosLegales", e);
      return [
        { clave: "alicuota_jubilacion", descripcion: "Aporte jubilatorio", valorNumerico: "0.11", valorTexto: null, vigenteDesde: "2026-01-01", vigenteHasta: null, fuente: "PENDIENTE de validar por el contador", esDemo: false },
        { clave: "detraccion_sipa", descripcion: "Detracción SIPA", valorNumerico: "7003.68", valorTexto: null, vigenteDesde: "2026-01-01", vigenteHasta: null, fuente: "Resolución", esDemo: false },
      ];
    },
    async resumenLegajos(e) { reg("resumenLegajos", e); return { activos: 5, sinCondicionVigente: 1, porConvenio: [{ convenio: "130-75", nombre: "Comercio", legajos: 4 }] }; },
    async datosLegajoParaDiagnostico(e, ref) {
      reg("datosLegajoParaDiagnostico", e);
      if (ref.nrolegajo === 99) return null;
      const sinHoras = ref.nrolegajo === 12;
      return { idlegajo: 5n, nrolegajo: ref.nrolegajo ?? 12, fechaIngreso: new Date("2016-03-01"), fechaEgreso: null, fechaAntiguedad: null, apellidoNombre: "Pérez Juan", cuil: CUIL, condicion: { idconvenio: 1, idcategoria: 3, jornada: "COMPLETA", horasSemanales: sinHoras ? null : "48", remuneracionPactada: false, convenio: "130-75", categoria: "ADM-A Administrativo A", escalaVigente: true } };
    },
  };
  return { f, espia };
}

