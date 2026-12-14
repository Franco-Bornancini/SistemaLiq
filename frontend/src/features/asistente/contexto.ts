import { matchPath } from "react-router-dom";
import { PANTALLAS } from "@/app/pantallas";
import type { ContextoAsistente } from "./api";

// Qué está mirando la persona: la ruta (con ids reales) y, de ella, solo ids numéricos. Nunca texto libre.

export function contextoDeRuta(pathname: string): { pantalla: string; contexto?: ContextoAsistente; ruta?: string } {
  const pantalla = pathname.slice(0, 200).replace(/[^\w\-/:.]/g, "");
  for (const p of PANTALLAS) {
    const m = matchPath(p.ruta, pathname);
    if (!m) continue;
    const contexto: ContextoAsistente = {};
    if (/^\d+$/.test(m.params.id ?? "") && p.ruta.startsWith("/liquidaciones/")) contexto.idliquidacion = m.params.id;
    if (/^\d+$/.test(m.params.idll ?? "")) contexto.idliquidacionlegajo = m.params.idll;
    return { pantalla, contexto: Object.keys(contexto).length ? contexto : undefined, ruta: p.ruta };
  }
  return { pantalla };
}

const GENERALES = ["¿Para qué sirve esta pantalla?", "¿Cómo hago una liquidación?", "¿Qué significa «solo lectura»?"];

const POR_RUTA: Record<string, string[]> = {
  "/": ["¿Qué puedo hacer desde Inicio?", "¿Cómo elijo la empresa que quiero operar?", "¿Qué diferencia hay entre tercerizada y autogestión?"],
  "/legajos": ["¿Cómo doy de alta una persona?", "¿Qué datos hacen falta para poder liquidar?", "¿Cómo cargo un familiar?"],
  "/legajos/:id": ["¿Qué se completa en cada pestaña?", "¿Cómo cambio la categoría o el sueldo de la persona?", "¿Cómo se ve el historial de cambios?"],
  "/novedades": ["¿Cómo cargo una novedad de horas extra?", "¿Cómo se aprueban las novedades?", "¿Qué pasa si me equivoco en una novedad?"],
  "/importacion": ["¿Cómo importo una planilla de novedades?", "¿Qué columnas necesita el archivo?", "¿Qué hago si la importación da errores?"],
  "/liquidaciones": ["¿Cómo creo la preliquidación del mes?", "¿Cuál es la diferencia entre preliquidar y cerrar?", "¿Cómo bajo los recibos?"],
  "/liquidaciones/:id": ["¿Qué falta para poder cerrar esta liquidación?", "¿Por qué hay legajos con error?", "¿Cómo se cierra una liquidación?"],
  "/liquidaciones/:id/legajos/:idll": ["¿Cómo se calculó cada concepto de este recibo?", "¿Por qué el presentismo da ese importe?", "¿Por qué falta un concepto en este recibo?"],
  "/simulador": ["¿Qué calcula el simulador?", "¿El simulador crea un legajo?", "¿Por qué el costo es mayor que el sueldo?"],
  "/reportes": ["¿Qué reportes puedo bajar?", "¿Cómo exporto a Excel?"],
  "/conceptos": ["¿Qué es un concepto?", "¿Cómo se escribe una fórmula?", "¿De dónde sale la antigüedad?"],
  "/convenios": ["¿Qué escala salarial rige este mes?", "¿Quién mantiene los convenios?"],
  "/usuarios": ["¿Cómo invito a una persona?", "¿Qué diferencia hay entre los roles?"],
  "/roles": ["¿Qué puede hacer cada rol?", "¿Cómo cambio los permisos de un rol?"],
  "/auditoria": ["¿Qué queda registrado en la auditoría?", "¿Cómo busco lo que hizo una persona?"],
};

/** Hasta 3 preguntas útiles para la pantalla actual. */
export function sugerenciasPara(ruta?: string): string[] {
  return (ruta && POR_RUTA[ruta]) || GENERALES;
}

const HERRAMIENTAS: Record<string, string> = {
  ayuda_modulo: "la ayuda del sistema",
  listar_liquidaciones: "liquidaciones",
  explicar_traza_concepto: "el detalle de un recibo",
  estado_periodos: "períodos",
  explicar_formula_concepto: "la fórmula de un concepto",
  ver_escala_convenio: "la escala del convenio",
  parametros_legales_vigentes: "parámetros legales",
  resumen_empresa: "el estado de la empresa",
  diagnosticar_liquidacion: "el diagnóstico de la liquidación",
  diagnosticar_legajo: "el diagnóstico del legajo",
  guia_paso_a_paso: "la guía paso a paso",
};

/** Solo rutas internas del propio sitio: el servidor ya las valida, esto es la segunda barrera. */
export const esRutaInterna = (ruta: string) => /^\/(?!\/)[\w\-/]*$/.test(ruta);

export const nombreHerramienta = (nombre: string) => HERRAMIENTAS[nombre] ?? "datos del sistema";

/** Datos que no deben viajar: CBU (22 dígitos), CUIL/CUIT (11 dígitos, con o sin guiones) y DNI anunciado por la palabra. */
export function tieneDatoReservado(texto: string): boolean {
  const compacto = texto.replace(/(?<=\d)[\s.-](?=\d)/g, "");
  return /\b\d{22}\b/.test(compacto) || /\b\d{11}\b/.test(compacto) || /\b(dni|documento)\b\D{0,12}\d{7,8}\b/i.test(compacto);
}
