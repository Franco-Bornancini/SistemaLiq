// Motor de liquidación (S3). Módulo puro: no importa Prisma ni toca la base.
export { calcularLegajo } from "./calculo";
export { ejecutarCasoReferencia, ejecutarCasosReferencia, entradasDeCaso } from "./casos";
export type { CasoReferenciaDatos, EntradaCaso, ResultadoCaso } from "./casos";
export { jsonCanonico } from "./canonico";
export { Decimal, aDecimal, aTexto, redondear } from "./decimal";
export type { ModoRedondeo } from "./decimal";
export { DIAS_BASE_MES, agregarNovedades, aniosCompletos, diasVinculoBase30, entradasCalendario, fechaReferenciaAntiguedad, mesesCompletos } from "./entradas";
export { ErrorMotor } from "./errores";
export type { CodigoErrorMotor } from "./errores";
export { parsearFormula, variablesDe } from "./formula/parser";
export { evaluar } from "./formula/evaluador";
export { VERSION_MOTOR, armarSnapshot, hashReglas, resolverReglas } from "./reglas";
export type { ContextoReglas, DatosReglas, ReglasSnapshot } from "./reglas";
export type * from "./tipos";
export { BASES_CATALOGO, FUNCIONES, VARIABLES_ENTRADA } from "./variables";
