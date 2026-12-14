// Banco de preguntas reales del asistente, por rol y por pantalla. Sirve para (1) medir qué herramientas recibe cada rol,
// (2) comprobar que cada pregunta tiene al menos una herramienta útil disponible para quien la hace y (3) alimentar la
// prueba chica contra el proveedor real (backend/scripts/asistente-banco.ts). Sin datos de personas.
import type { ContextoUsuario } from "../../asistente/herramientasTipos";

export type RolBanco = "SUPERADMIN" | "EQUIPO" | "ADMIN" | "LIQUIDADOR" | "OPERADOR" | "CONSULTA" | "CONTADOR";

// Permisos reales de backend/prisma/seed.ts (resumidos) + asistente.usar. Ojo: en el seed solo el Liquidador, el
// Administrador y el equipo traen asistente.usar; a Consulta, Operador y Contador hay que dárselo (decisión del dueño).
const LIQ = [
  "convenios.ver", "conceptos.ver", "parametros.ver", "catalogos.ver", "legajos.ver", "legajos.crear", "legajos.editar", "legajos.exportar",
  "novedades.ver", "novedades.crear", "novedades.editar", "novedades.eliminar", "novedades.aprobar", "importaciones.ver", "importaciones.importar",
  "periodos.ver", "periodos.crear", "periodos.cerrar", "liquidaciones.ver", "liquidaciones.calcular", "liquidaciones.cerrar", "liquidaciones.exportar",
  "recibos.ver", "recibos.generar", "recibos.exportar", "reportes.ver", "reportes.exportar", "asistente.usar",
];
const PERMISOS: Record<RolBanco, string[]> = {
  SUPERADMIN: [],
  EQUIPO: [...LIQ, "usuarios.ver", "usuarios.crear", "roles.ver", "empresas.ver", "auditoria.ver", "periodos.reabrir", "liquidaciones.reabrir", "liquidaciones.anular"],
  ADMIN: [...LIQ, "usuarios.ver", "usuarios.crear", "usuarios.editar", "roles.ver", "auditoria.ver", "periodos.reabrir", "liquidaciones.reabrir", "liquidaciones.anular"],
  LIQUIDADOR: LIQ,
  OPERADOR: ["legajos.ver", "novedades.ver", "novedades.crear", "novedades.editar", "novedades.eliminar", "importaciones.ver", "importaciones.importar", "periodos.ver", "asistente.usar"],
  CONSULTA: ["legajos.ver", "novedades.ver", "periodos.ver", "liquidaciones.ver", "recibos.ver", "reportes.ver", "asistente.usar"],
  CONTADOR: ["legajos.ver", "legajos.ver_remuneracion", "novedades.ver", "periodos.ver", "liquidaciones.ver", "liquidaciones.exportar", "recibos.ver", "recibos.exportar", "reportes.ver", "reportes.exportar", "asistente.usar"],
};
export const MODULOS_EMPRESA = ["ASISTENTE", "LIQUIDACION", "PRESENTISMO", "IMPORTACION", "LEGAJOS", "REPORTES"];

export const ROLES_BANCO = Object.keys(PERMISOS) as RolBanco[];

export function contextoDeRol(rol: RolBanco, idempresa = 1): ContextoUsuario {
  return { idusuario: 7, idempresa, esSuperadmin: rol === "SUPERADMIN", permisos: new Set(PERMISOS[rol]), modulos: new Set(MODULOS_EMPRESA) };
}

export type Tipo = "formula" | "que-hago-si" | "como-hago" | "modulo" | "estado" | "escala-parametros";

export interface PreguntaBanco {
  id: number;
  tipo: Tipo;
  roles: RolBanco[];
  pantalla: string;
  texto: string;
  // Alguna de estas herramientas tiene que estar disponible para cada rol de la pregunta.
  herramientas: string[];
  // Cobertura de F0 (4 herramientas, ayuda y manual): sí / parcial / no.
  f0: "si" | "parcial" | "no";
}

const TODOS: RolBanco[] = ["SUPERADMIN", "EQUIPO", "ADMIN", "LIQUIDADOR", "OPERADOR", "CONSULTA", "CONTADOR"];
const LIQUIDA: RolBanco[] = ["SUPERADMIN", "EQUIPO", "ADMIN", "LIQUIDADOR"];
const VEN_LIQ: RolBanco[] = [...LIQUIDA, "CONSULTA", "CONTADOR"];

export const BANCO: PreguntaBanco[] = [
  // --- Fórmulas ---
  { id: 1, tipo: "formula", roles: VEN_LIQ, pantalla: "/liquidaciones/12/legajos/5", texto: "¿Por qué el presentismo da ese importe?", herramientas: ["explicar_traza_concepto", "explicar_formula_concepto"], f0: "parcial" },
  { id: 2, tipo: "formula", roles: LIQUIDA, pantalla: "/conceptos", texto: "¿De dónde sale el porcentaje de antigüedad del concepto 1010?", herramientas: ["explicar_formula_concepto"], f0: "no" },
  { id: 3, tipo: "formula", roles: VEN_LIQ, pantalla: "/liquidaciones/12/legajos/5", texto: "¿Cómo se calculó la jubilación de este recibo y sobre qué base?", herramientas: ["explicar_traza_concepto", "explicar_formula_concepto"], f0: "parcial" },
  { id: 4, tipo: "formula", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "¿Qué es una base imponible y qué conceptos integran la base JUBILACION?", herramientas: ["explicar_formula_concepto"], f0: "no" },
  { id: 5, tipo: "formula", roles: LIQUIDA, pantalla: "/legajos/5", texto: "Una persona ingresó el 16 del mes, ¿cómo se calcula el proporcional?", herramientas: ["explicar_formula_concepto", "guia_paso_a_paso"], f0: "parcial" },
  { id: 6, tipo: "formula", roles: ["CONSULTA", "CONTADOR"], pantalla: "/liquidaciones/12", texto: "¿Puedo ver la fórmula del concepto 1020?", herramientas: ["explicar_formula_concepto"], f0: "no" },
  // --- Escalas y parámetros ---
  { id: 7, tipo: "escala-parametros", roles: LIQUIDA, pantalla: "/convenios", texto: "¿Qué escala salarial usa la categoría ADM-A del convenio 130-75 este mes?", herramientas: ["ver_escala_convenio"], f0: "no" },
  { id: 8, tipo: "escala-parametros", roles: LIQUIDA, pantalla: "/parametros", texto: "¿Qué porcentaje de aporte jubilatorio se usa y está validado por el contador?", herramientas: ["parametros_legales_vigentes"], f0: "no" },
  { id: 9, tipo: "escala-parametros", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "No hay escala cargada para noviembre, ¿qué hago?", herramientas: ["diagnosticar_liquidacion", "ver_escala_convenio"], f0: "parcial" },
  // --- «Qué hago si…» ---
  { id: 10, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/legajos/5", texto: "El legajo 12 dice «falta cargar las horas semanales», ¿qué hago?", herramientas: ["diagnosticar_legajo", "diagnosticar_liquidacion"], f0: "parcial" },
  { id: 11, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/liquidaciones/12/legajos/5", texto: "El presentismo me dio cero en este legajo, ¿por qué?", herramientas: ["diagnosticar_liquidacion", "explicar_formula_concepto"], f0: "no" },
  { id: 12, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "No me deja cerrar la liquidación, ¿qué falta?", herramientas: ["diagnosticar_liquidacion"], f0: "parcial" },
  { id: 13, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "El neto no me coincide con la calculadora de Ignacio Online, ¿qué reviso?", herramientas: ["diagnosticar_liquidacion", "explicar_traza_concepto"], f0: "parcial" },
  { id: 14, tipo: "que-hago-si", roles: ["LIQUIDADOR", "ADMIN", "EQUIPO", "SUPERADMIN"], pantalla: "/liquidaciones/12", texto: "Me dio el error CICLO_DEPENDENCIAS en un concepto, ¿qué significa?", herramientas: ["diagnosticar_liquidacion"], f0: "no" },
  { id: 15, tipo: "que-hago-si", roles: ["OPERADOR", "LIQUIDADOR", "ADMIN"], pantalla: "/novedades", texto: "Cargué mal las horas extra de una persona, ¿cómo lo corrijo?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 16, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/importacion", texto: "La importación de novedades da errores, ¿qué hago?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 17, tipo: "que-hago-si", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "Dice «Los datos cambiaron desde el último cálculo», ¿qué significa?", herramientas: ["diagnosticar_liquidacion", "guia_paso_a_paso"], f0: "parcial" },
  { id: 18, tipo: "que-hago-si", roles: ["OPERADOR", "CONSULTA", "CONTADOR"], pantalla: "/liquidaciones", texto: "¿Por qué no veo el botón de calcular?", herramientas: ["resumen_empresa"], f0: "parcial" },
  // --- Estado de la empresa ---
  { id: 19, tipo: "estado", roles: LIQUIDA, pantalla: "/", texto: "¿Qué falta antes de liquidar este mes?", herramientas: ["resumen_empresa", "estado_periodos"], f0: "parcial" },
  { id: 20, tipo: "estado", roles: LIQUIDA, pantalla: "/novedades", texto: "¿Hay novedades pendientes de aprobar en diciembre?", herramientas: ["estado_periodos"], f0: "si" },
  { id: 21, tipo: "estado", roles: ["EQUIPO", "SUPERADMIN", "ADMIN", "CONSULTA", "CONTADOR"], pantalla: "/liquidaciones", texto: "¿Qué liquidaciones tiene la empresa y en qué estado están?", herramientas: ["listar_liquidaciones", "resumen_empresa"], f0: "si" },
  { id: 22, tipo: "estado", roles: ["EQUIPO"], pantalla: "/empresa", texto: "¿Puedo cargar un legajo en esta empresa o es de autogestión?", herramientas: ["resumen_empresa"], f0: "parcial" },
  { id: 23, tipo: "estado", roles: ["ADMIN", "LIQUIDADOR"], pantalla: "/liquidaciones", texto: "¿Por qué no puedo calcular la liquidación de este mes?", herramientas: ["resumen_empresa", "diagnosticar_liquidacion"], f0: "parcial" },
  // --- Cómo hago / módulos ---
  { id: 24, tipo: "como-hago", roles: ["OPERADOR", "LIQUIDADOR", "ADMIN", "EQUIPO"], pantalla: "/novedades", texto: "¿Cómo cargo una novedad de horas extra?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 25, tipo: "como-hago", roles: ["OPERADOR", "LIQUIDADOR", "ADMIN"], pantalla: "/importacion", texto: "¿Qué columnas necesita la planilla de novedades?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 26, tipo: "como-hago", roles: TODOS, pantalla: "/liquidaciones", texto: "¿Cómo bajo el recibo en PDF?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 27, tipo: "como-hago", roles: ["ADMIN", "SUPERADMIN"], pantalla: "/usuarios", texto: "¿Cómo invito a una persona y qué rol le doy?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 28, tipo: "como-hago", roles: TODOS, pantalla: "/roles", texto: "¿Qué diferencia hay entre el rol Liquidador y el rol Consulta?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 29, tipo: "como-hago", roles: LIQUIDA, pantalla: "/liquidaciones/12", texto: "¿Cómo reabro una liquidación cerrada?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 30, tipo: "como-hago", roles: LIQUIDA, pantalla: "/conceptos", texto: "¿Cómo se escribe una fórmula en un concepto?", herramientas: ["guia_paso_a_paso", "explicar_formula_concepto"], f0: "parcial" },
  { id: 31, tipo: "modulo", roles: ["CONTADOR", "CONSULTA", "LIQUIDADOR"], pantalla: "/reportes", texto: "¿Dónde veo el costo laboral y las contribuciones del empleador?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 32, tipo: "modulo", roles: LIQUIDA, pantalla: "/simulador", texto: "¿Para qué sirve el simulador y en qué se diferencia de liquidar?", herramientas: ["guia_paso_a_paso"], f0: "si" },
  { id: 33, tipo: "modulo", roles: TODOS, pantalla: "/", texto: "¿Qué puedo hacer yo en esta empresa?", herramientas: ["resumen_empresa"], f0: "parcial" },
  { id: 34, tipo: "como-hago", roles: LIQUIDA, pantalla: "/legajos", texto: "¿Qué datos hacen falta para poder liquidar a una persona?", herramientas: ["guia_paso_a_paso", "diagnosticar_legajo"], f0: "si" },
];

export const HERRAMIENTAS_F0 = ["ayuda_modulo", "listar_liquidaciones", "explicar_traza_concepto", "estado_periodos"];
