import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { obtenerEmpresa, crearEmpresa } from "./empresas.service";
import { crearGrupo } from "./grupos.service";
import { modulosActivosDeEmpresa } from "./modulos.service";
import { modulosDeMiembro } from "./equipo.service";
import { cargarDatosReglas } from "../liquidacion/calculo";
import { ultimoDiaDelMes } from "../liquidacion/simulacion";
import { mensajeErrorLegajo } from "../liquidacion/mensajes";
import { ErrorMotor, calcularLegajo, entradasCalendario, parsearFormula, resolverReglas, variablesDe, type ReglasCalculo } from "../motor";
import { clasificarVariable } from "../motor/variables";
import { cuitValido } from "../validators/comunes";
import { ServiceError } from "../utils/errores";

// Puesta en marcha guiada (docs/puesta-en-marcha.md): de una empresa vacía al recibo en PDF.
// Todo se calcula EN VIVO consultando la base: volver a pedirlo es "repetir el paso" para verificarlo.
// No escribe nada. Las pruebas de fórmulas usan el MISMO motor que la liquidación real (resolverReglas + calcularLegajo).

export type EstadoPaso = "pendiente" | "completo" | "bloqueado" | "con_problemas";

export interface PasoPuestaEnMarcha {
  clave: string;
  orden: number;
  titulo: string;
  explicacion: string;
  estado: EstadoPaso;
  detalle: string;
  problemas: string[];
  faltaPara: string[];
  rutaFrontend: string;
  accion?: { tipo: "cargar_plantilla" | "ir"; etiqueta: string };
}

export interface PuestaEnMarcha {
  empresaId: number;
  listoParaLiquidar: boolean;
  // Extra respecto del contrato mínimo (solo agrega, no cambia nada): qué mes se evaluó y de qué empresa se trata.
  contexto: { nmempresa: string; esPrueba: boolean; modalidad: "TERCERIZADA" | "AUTOGESTION"; anio: number; mes: number; fechaReglas: string; convenios: Array<{ idconvenio: number; codigo: string; nmconvenio: string }> };
  pasos: PasoPuestaEnMarcha[];
}

const MAX_PROBLEMAS = 10;
const MODULOS_BASE = ["LIQUIDACION", "LEGAJOS"];
const MODULOS_PRUEBA = ["LIQUIDACION", "LEGAJOS", "PRESENTISMO", "REPORTES", "IMPORTACION"];
const PROVISORIO = /pendiente|provisori|a validar|demo/i;

const dia = (d: Date) => d.toISOString().slice(0, 10);
const fechaDMA = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const mm = (anio: number, mes: number) => `${String(mes).padStart(2, "0")}/${anio}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const dinero = (v: string) => Number(v).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function acotar(problemas: string[]): string[] {
  if (problemas.length <= MAX_PROBLEMAS) return problemas;
  return [...problemas.slice(0, MAX_PROBLEMAS), `… y ${problemas.length - MAX_PROBLEMAS} más`];
}

// Qué pasos tienen que estar completos antes de poder hacer cada uno.
const REQUIERE: Record<string, string[]> = {
  empresa: [],
  convenio: ["empresa"],
  escalas: ["convenio"],
  conceptos: ["convenio"],
  parametros: ["conceptos"],
  formulas: ["escalas", "conceptos", "parametros"],
  legajos: ["empresa", "convenio"],
  periodo: ["empresa"],
  novedades: ["periodo", "legajos"],
  liquidacion: ["formulas", "legajos", "periodo", "novedades"],
  calculo: ["liquidacion"],
  cierre: ["calculo"],
  recibos: ["cierre"],
};

interface ParcialPaso {
  estado: Exclude<EstadoPaso, "bloqueado">;
  detalle: string;
  problemas?: string[];
  accion?: { tipo: "cargar_plantilla" | "ir"; etiqueta: string };
  rutaFrontend?: string;
}

interface Objetivo {
  idconvenio: number;
  codigoConvenio: string;
  idcategoria: number;
  nmcategoria: string;
  reglas: ReglasCalculo | null;
  errorReglas: string | null;
}

export async function calcularPuestaEnMarcha(usuario: Usuario, idempresa: number, opts: { anio?: number; mes?: number; idconvenio?: number } = {}): Promise<PuestaEnMarcha> {
  const empresa = await obtenerEmpresa(usuario, idempresa); // 404 si no tiene acceso

  // Mes que se evalúa: el pedido, o el del último período de la empresa, o el mes en curso.
  const ultimoPeriodo = opts.anio && opts.mes ? null : await prisma.periodo.findFirst({ where: { idempresa, tipo: "MENSUAL" }, orderBy: [{ anio: "desc" }, { mes: "desc" }] });
  const hoy = new Date();
  const anio = opts.anio ?? ultimoPeriodo?.anio ?? hoy.getUTCFullYear();
  const mes = opts.mes ?? ultimoPeriodo?.mes ?? hoy.getUTCMonth() + 1;
  const fechaReglas = ultimoDiaDelMes(anio, mes);
  const fechaRef = new Date(`${fechaReglas}T00:00:00Z`);
  const desde = new Date(`${fechaReglas.slice(0, 8)}01T00:00:00Z`);
  const etiqueta = mm(anio, mes);

  // ---- Datos de base ----------------------------------------------------------------------------------------------
  const [activos, legajos, periodo] = await Promise.all([
    modulosActivosDeEmpresa(idempresa),
    prisma.legajo.findMany({
      where: { idempresa, deletedAt: null, fechaIngreso: { lte: fechaRef }, OR: [{ fechaEgreso: null }, { fechaEgreso: { gte: desde } }] },
      include: {
        persona: { select: { apellido: true, nombre: true } },
        condiciones: { where: { deletedAt: null, vigenteDesde: { lte: fechaRef } }, orderBy: { vigenteDesde: "desc" } },
      },
      orderBy: { nrolegajo: "asc" },
      take: 2000,
    }),
    prisma.periodo.findFirst({ where: { idempresa, anio, mes, tipo: "MENSUAL" } }),
  ]);

  const condicionDe = (l: (typeof legajos)[number]) => {
    const f = l.fechaEgreso && l.fechaEgreso < fechaRef ? l.fechaEgreso : fechaRef;
    return l.condiciones.find((c) => c.vigenteDesde <= f && (c.vigenteHasta === null || c.vigenteHasta >= f)) ?? null;
  };
  const condiciones = legajos.map((l) => ({ l, c: condicionDe(l) }));

  // Convenios visibles (una empresa de prueba ve también los de demostración; una real, no).
  const convenios = await prisma.convenio.findMany({
    where: { deletedAt: null, activo: true, ...(empresa.esDemo ? {} : { esDemo: false }), ...(opts.idconvenio ? { idconvenio: opts.idconvenio } : {}) },
    include: { categorias: { where: { deletedAt: null, activa: true }, orderBy: [{ orden: "asc" }, { codigo: "asc" }] } },
    orderBy: { codigo: "asc" },
  });
  const conCategorias = convenios.filter((c) => c.categorias.length > 0);

  // Convenios que se evalúan: los que usan los legajos; si no hay, los reales (no demo); si no hay, todos los visibles.
  const enUso = new Set(condiciones.map((x) => x.c?.idconvenio).filter((x): x is number => !!x));
  let objetivoConvenios = conCategorias.filter((c) => enUso.has(c.idconvenio));
  if (objetivoConvenios.length === 0) {
    const reales = conCategorias.filter((c) => !c.esDemo);
    objetivoConvenios = reales.length > 0 ? reales : conCategorias;
  }
  // Categorías que se evalúan: las que usan los legajos; si no hay legajos, todas las del convenio.
  const categoriasEnUso = new Set(condiciones.map((x) => x.c?.idcategoria).filter((x): x is number => !!x));
  const hayLegajosConCategoria = categoriasEnUso.size > 0;
  const pares = objetivoConvenios.flatMap((cv) =>
    cv.categorias.filter((ca) => !hayLegajosConCategoria || categoriasEnUso.has(ca.idcategoria)).map((ca) => ({ cv, ca }))
  );

  // Reglas resueltas por categoría (mismo camino que la liquidación).
  const datos = pares.length ? await cargarDatosReglas(idempresa, [...new Set(pares.map((p) => p.cv.idconvenio))], [...new Set(pares.map((p) => p.ca.idcategoria))]) : null;
  const objetivos: Objetivo[] = pares.map(({ cv, ca }) => {
    const base = { idconvenio: cv.idconvenio, codigoConvenio: cv.codigo, idcategoria: ca.idcategoria, nmcategoria: ca.nmcategoria };
    try {
      return { ...base, reglas: resolverReglas(datos!, { fechaReglas, idempresa, idconvenio: cv.idconvenio, idcategoria: ca.idcategoria }), errorReglas: null };
    } catch (e) {
      if (e instanceof ErrorMotor) return { ...base, reglas: null, errorReglas: e.message };
      throw e;
    }
  });
  const nombreCat = (o: Objetivo) => (objetivoConvenios.length > 1 ? `${o.codigoConvenio} · ${o.nmcategoria}` : o.nmcategoria);

  // Liquidación del período (la ordinaria vigente).
  const liquidacion = periodo ? await prisma.liquidacion.findFirst({ where: { idperiodo: periodo.idperiodo, tipo: "ORDINARIA", estado: { not: "ANULADA" } }, orderBy: { nro: "desc" } }) : null;

  const parciales: Record<string, ParcialPaso> = {};

  // «Cargar plantilla»: el convenio, la escala, los conceptos y los parámetros legales son catálogo global de Vetria, así que solo
  // el superadmin puede cargarlos con un botón (services/plantillaCatalogo.service.ts: solo alta, idempotente). Al resto se le avisa.
  const PLANTILLA: ParcialPaso["accion"] = usuario.esSuperadmin ? { tipo: "cargar_plantilla", etiqueta: "Cargar la plantilla de Comercio (CCT 130/75)" } : undefined;
  const AVISO_PLANTILLA = usuario.esSuperadmin ? "" : " Pedile al superadmin que cargue la plantilla del convenio de Comercio.";

  // ---- 1. Empresa ---------------------------------------------------------------------------------------------------
  {
    const faltan = MODULOS_BASE.filter((m) => !activos.has(m));
    const modalidad = empresa.modalidad === "TERCERIZADA" ? "tercerizada: el equipo de Vetria liquida con su sistema" : "autogestionada: el equipo de Vetria solo mira; carga y calcula la propia empresa";
    parciales.empresa = faltan.length
      ? { estado: "con_problemas", detalle: `Modalidad ${modalidad}. Faltan módulos habilitados.`, problemas: faltan.map((m) => `Falta habilitar el módulo ${m} (Plataforma → Grupos y módulos)`), rutaFrontend: "/empresas", accion: { tipo: "ir", etiqueta: "Revisar la empresa" } }
      : { estado: "completo", detalle: `${empresa.nmempresa}: modalidad ${modalidad}. Módulos activos: ${[...activos].sort().join(", ")}.` };
  }

  // ---- 2. Convenio y categorías -------------------------------------------------------------------------------------------
  if (conCategorias.length === 0) {
    parciales.convenio = { estado: "pendiente", detalle: `No hay ningún convenio con categorías cargadas.${AVISO_PLANTILLA}`, rutaFrontend: "/convenios", accion: PLANTILLA ?? { tipo: "ir", etiqueta: "Cargar un convenio" } };
  } else {
    const lista = objetivoConvenios.map((c) => `${c.codigo} (${plural(c.categorias.length, "categoría", "categorías")})`).join(", ");
    parciales.convenio = {
      estado: "completo",
      detalle: `${hayLegajosConCategoria ? "Convenios que usan los legajos" : "Convenio a usar"}: ${lista}. El convenio se elige después, en la condición laboral de cada legajo.`,
      rutaFrontend: objetivoConvenios.length === 1 ? `/convenios/${objetivoConvenios[0].idconvenio}` : "/convenios",
    };
  }

  // ---- 3. Escala salarial vigente --------------------------------------------------------------------------------------------
  {
    const conEscala = objetivos.filter((o) => o.reglas?.escala);
    const sin = objetivos.filter((o) => !o.reglas?.escala);
    const base = { rutaFrontend: objetivoConvenios.length === 1 ? `/convenios/${objetivoConvenios[0].idconvenio}` : "/convenios" };
    if (objetivos.length === 0) parciales.escalas = { estado: "pendiente", detalle: "Todavía no hay categorías para evaluar.", ...base };
    else {
      const problemas = acotar([
        ...objetivos.filter((o) => o.errorReglas).map((o) => `${nombreCat(o)}: ${o.errorReglas}`),
        ...sin.filter((o) => !o.errorReglas).map((o) => `${nombreCat(o)}: no hay escala salarial vigente al ${fechaDMA(fechaReglas)}`),
      ]);
      const detalle = `${conEscala.length} de ${plural(objetivos.length, "categoría", "categorías")} con escala vigente al ${fechaDMA(fechaReglas)}${hayLegajosConCategoria ? " (las que usan los legajos)" : ""}.`;
      parciales.escalas =
        sin.length === 0 ? { estado: "completo", detalle, ...base } : { estado: conEscala.length === 0 ? "pendiente" : "con_problemas", detalle, problemas, ...base, accion: PLANTILLA ?? { tipo: "ir", etiqueta: "Cargar la escala" } };
    }
  }

  // ---- 4. Conceptos del convenio y de ley ---------------------------------------------------------------------------------------
  {
    const rutaFrontend = "/conceptos";
    const evaluables = objetivos.filter((o) => o.reglas);
    if (objetivos.length === 0) parciales.conceptos = { estado: "pendiente", detalle: "Todavía no hay categorías para evaluar.", rutaFrontend };
    else {
      const problemas: string[] = objetivos.filter((o) => o.errorReglas).map((o) => `${nombreCat(o)}: ${o.errorReglas}`);
      // Los conceptos son del convenio (no de la categoría): se resumen sobre la primera categoría de cada convenio.
      const resumenes: string[] = [];
      for (const cv of objetivoConvenios) {
        const r = evaluables.find((o) => o.idconvenio === cv.idconvenio)?.reglas;
        if (!r) continue;
        const cuenta = (t: string) => r.conceptos.filter((c) => c.tipo === t).length;
        resumenes.push(`${cv.codigo}: ${plural(r.conceptos.length, "concepto", "conceptos")} (${cuenta("REMUNERATIVO")} remunerativos, ${cuenta("NO_REMUNERATIVO")} no remunerativos, ${cuenta("APORTE")} aportes, ${cuenta("DESCUENTO")} descuentos, ${cuenta("CONTRIBUCION")} contribuciones)`);
        if (cuenta("REMUNERATIVO") === 0) problemas.push(`${cv.codigo}: no hay ningún concepto remunerativo vigente (falta el sueldo básico)`);
        if (cuenta("APORTE") === 0) problemas.push(`${cv.codigo}: no hay aportes de ley vigentes (jubilación, obra social…): los conceptos de sistema tienen que estar asociados al convenio`);
      }
      parciales.conceptos =
        evaluables.length === 0 || resumenes.length === 0
          ? { estado: "pendiente", detalle: `Ningún concepto aplica todavía al convenio.${AVISO_PLANTILLA}`, problemas: acotar(problemas), rutaFrontend, accion: PLANTILLA ?? { tipo: "ir", etiqueta: "Cargar los conceptos" } }
          : { estado: problemas.length ? "con_problemas" : "completo", detalle: `Vigentes al ${fechaDMA(fechaReglas)} — ${resumenes.join(" · ")}.`, problemas: acotar(problemas), rutaFrontend, ...(problemas.length ? { accion: { tipo: "ir" as const, etiqueta: "Revisar los conceptos" } } : {}) };
    }
  }

  // ---- 5. Parámetros legales ------------------------------------------------------------------------------------------------------
  {
    const rutaFrontend = "/parametros";
    const evaluables = objetivos.filter((o) => o.reglas);
    if (evaluables.length === 0) parciales.parametros = { estado: "pendiente", detalle: "Primero tienen que aplicar conceptos al convenio.", rutaFrontend };
    else {
      const usadas = new Set<string>();
      const faltantes = new Map<string, Set<string>>();
      for (const o of evaluables) {
        const r = o.reglas!;
        for (const c of r.conceptos) {
          for (const src of [c.formula, c.formulaCantidad, c.condicion]) {
            if (!src) continue;
            let nombres: string[] = [];
            try {
              nombres = variablesDe(parsearFormula(src));
            } catch {
              continue; // la fórmula mal escrita se informa en el paso de fórmulas
            }
            for (const n of nombres) {
              const cl = clasificarVariable(n);
              if (cl?.tipo !== "legal") continue;
              usadas.add(cl.clave);
              if (!(cl.clave in r.parametrosLegales)) faltantes.set(cl.clave, (faltantes.get(cl.clave) ?? new Set()).add(`${c.codigo} ${c.descripcion}`));
            }
          }
        }
      }
      const filas = usadas.size ? await prisma.parametroLegal.findMany({ where: { deletedAt: null, clave: { in: [...usadas] }, vigenteDesde: { lte: fechaRef }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fechaRef } }] } }) : [];
      const provisorios = [...new Set(filas.filter((p) => p.esDemo || PROVISORIO.test(`${p.fuente ?? ""} ${p.descripcion ?? ""}`)).map((p) => p.clave))].sort();
      const problemas = [...faltantes.entries()].map(([clave, usos]) => `Falta el parámetro legal «${clave}» vigente al ${fechaDMA(fechaReglas)} (lo usa: ${[...usos].slice(0, 3).join("; ")})`);
      const detalle =
        `${plural(usadas.size, "parámetro legal usado", "parámetros legales usados")} por las fórmulas, ${usadas.size - faltantes.size} vigentes al ${fechaDMA(fechaReglas)}.` +
        (provisorios.length ? ` Ojo: ${plural(provisorios.length, "está marcado", "están marcados")} como pendiente de validar por el contador (${provisorios.slice(0, 4).join(", ")}${provisorios.length > 4 ? "…" : ""}).` : "");
      parciales.parametros = faltantes.size
        ? { estado: "con_problemas", detalle, problemas: acotar(problemas), rutaFrontend, accion: PLANTILLA ?? { tipo: "ir", etiqueta: "Cargar el parámetro" } }
        : { estado: "completo", detalle, rutaFrontend };
    }
  }

  // ---- 6. Fórmulas (prueba de cálculo por categoría) ----------------------------------------------------------------------------------
  {
    const rutaFrontend = "/simulador";
    const evaluables = objetivos.filter((o) => o.reglas?.escala);
    if (evaluables.length === 0) parciales.formulas = { estado: "pendiente", detalle: "Hace falta al menos una categoría con escala y conceptos para probar el cálculo.", rutaFrontend };
    else {
      const problemas: string[] = [];
      let ok = 0;
      let ejemplo = "";
      for (const o of evaluables) {
        // Mes completo, sin ausencias, jornada completa de 48 hs: es la misma prueba del Simulador de costo.
        const entradas: Record<string, string> = {
          anios_antiguedad: "5",
          meses_antiguedad: "60",
          ...entradasCalendario({ fechaDesde: dia(desde), fechaHasta: fechaReglas }, "1900-01-01", null, "0"),
          horas_semanales: "48",
        };
        try {
          const res = calcularLegajo(entradas, o.reglas!);
          ok++;
          if (!ejemplo) ejemplo = ` Ejemplo (${nombreCat(o)}, 5 años, 48 hs, mes completo): bruto ${dinero(res.totales.remunerativo.plus(res.totales.noRemunerativo).toFixed(2))}, neto ${dinero(res.totales.neto.toFixed(2))}.`;
        } catch (e) {
          if (e instanceof ErrorMotor) problemas.push(`${nombreCat(o)}: ${mensajeErrorLegajo(e.codigo, e.message, e.detalle)}`);
          else throw e;
        }
      }
      const detalle = `${ok} de ${plural(objetivos.length, "categoría calcula", "categorías calculan")} bien con el motor real.${ejemplo}`;
      parciales.formulas = problemas.length
        ? { estado: "con_problemas", detalle, problemas: acotar(problemas), rutaFrontend: "/conceptos", accion: { tipo: "ir", etiqueta: "Corregir la fórmula" } }
        : objetivos.length > evaluables.length
          ? { estado: "con_problemas", detalle, problemas: acotar(objetivos.filter((o) => !o.reglas?.escala).map((o) => `${nombreCat(o)}: no se pudo probar (falta escala o reglas)`)), rutaFrontend }
          : { estado: "completo", detalle, rutaFrontend, accion: { tipo: "ir", etiqueta: "Abrir el Simulador de costo" } };
    }
  }

  // ---- 7. Legajos ------------------------------------------------------------------------------------------------------------------------
  {
    const rutaFrontend = "/legajos";
    if (legajos.length === 0) parciales.legajos = { estado: "pendiente", detalle: `No hay legajos vigentes en ${etiqueta}. Hace falta al menos uno, con convenio, categoría y horas semanales.`, rutaFrontend, accion: { tipo: "ir", etiqueta: "Crear un legajo" } };
    else {
      const problemas: string[] = [];
      let listos = 0;
      const reglasPorCat = new Map(objetivos.map((o) => [o.idcategoria, o.reglas]));
      for (const { l, c } of condiciones) {
        const quien = `Legajo ${l.nrolegajo} (${l.persona.apellido}, ${l.persona.nombre})`;
        const antes = problemas.length;
        if (!c) problemas.push(`${quien}: no tiene una condición laboral vigente en ${etiqueta}`);
        else if (!c.idconvenio || !c.idcategoria) problemas.push(`${quien}: la condición laboral no tiene convenio y categoría`);
        else {
          const r = reglasPorCat.get(c.idcategoria);
          if (!c.remuneracion && r && !r.escala) problemas.push(`${quien}: su categoría no tiene escala vigente y no tiene remuneración pactada`);
          const usaHoras = r?.conceptos.some((k) => [k.formula, k.formulaCantidad, k.condicion].some((s) => s && /\bhoras_semanales\b/.test(s)));
          if (usaHoras && !c.horasSemanales) problemas.push(`${quien}: falta cargar las horas semanales en su condición laboral (en Comercio, jornada completa: 48)`);
        }
        if (problemas.length === antes) listos++;
      }
      const detalle = `${plural(legajos.length, "legajo vigente", "legajos vigentes")} en ${etiqueta}, ${listos} listos para liquidar.`;
      parciales.legajos = problemas.length ? { estado: "con_problemas", detalle, problemas: acotar(problemas), rutaFrontend, accion: { tipo: "ir", etiqueta: "Completar los legajos" } } : { estado: "completo", detalle, rutaFrontend };
    }
  }

  // ---- 8. Período ----------------------------------------------------------------------------------------------------------------------------
  parciales.periodo = periodo
    ? { estado: "completo", detalle: `Período ${etiqueta}: ${periodo.estado === "ABIERTO" ? "abierto" : "cerrado"}.`, rutaFrontend: "/liquidaciones" }
    : { estado: "pendiente", detalle: `Todavía no se abrió el período ${etiqueta}.`, rutaFrontend: "/liquidaciones", accion: { tipo: "ir", etiqueta: "Abrir el período" } };

  // ---- 9. Novedades -----------------------------------------------------------------------------------------------------------------------------
  {
    const rutaFrontend = "/novedades";
    if (!periodo) parciales.novedades = { estado: "pendiente", detalle: "Primero se abre el período.", rutaFrontend };
    else {
      const porEstado = await prisma.novedad.groupBy({ by: ["estado"], where: { idempresa, idperiodo: periodo.idperiodo, deletedAt: null }, _count: true });
      const n = (e: string) => porEstado.find((x) => x.estado === e)?._count ?? 0;
      const total = porEstado.reduce((a, x) => a + x._count, 0);
      const sinAprobar = total - n("APROBADA");
      parciales.novedades = sinAprobar
        ? { estado: "con_problemas", detalle: `${total} novedades: ${n("APROBADA")} aprobadas, ${sinAprobar} sin aprobar.`, problemas: [`Hay ${sinAprobar} novedades sin aprobar (${n("CARGADA")} cargadas, ${n("OBSERVADA")} observadas): sin aprobarlas no se puede calcular`], rutaFrontend, accion: { tipo: "ir", etiqueta: "Aprobar las novedades" } }
        : { estado: "completo", detalle: total === 0 ? "Sin novedades en el período: no es obligatorio cargarlas (mes completo, sin ausencias ni adicionales)." : `${total} novedades aprobadas.`, rutaFrontend };
    }
  }

  // ---- 10. Liquidación creada ------------------------------------------------------------------------------------------------------------------
  const rutaLiq = liquidacion ? `/liquidaciones/${liquidacion.idliquidacion}` : "/liquidaciones";
  parciales.liquidacion = liquidacion
    ? { estado: "completo", detalle: `Liquidación ordinaria ${etiqueta} nº ${liquidacion.nro}: ${liquidacion.estado.toLowerCase()}.`, rutaFrontend: rutaLiq }
    : { estado: "pendiente", detalle: `Todavía no se creó la liquidación ordinaria de ${etiqueta}.`, rutaFrontend: "/liquidaciones", accion: { tipo: "ir", etiqueta: "Crear la liquidación" } };

  // ---- 11. Cálculo ---------------------------------------------------------------------------------------------------------------------------------
  if (!liquidacion || !liquidacion.calculadaAt) {
    parciales.calculo = { estado: "pendiente", detalle: liquidacion ? "La liquidación todavía no se calculó." : "Primero se crea la liquidación.", rutaFrontend: rutaLiq, accion: liquidacion ? { tipo: "ir", etiqueta: "Calcular" } : undefined };
  } else {
    const filas = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: liquidacion.idliquidacion }, select: { estado: true, neto: true, nrolegajo: true, apellidoNombre: true, errores: true } });
    const calculados = filas.filter((f) => f.estado === "CALCULADO");
    const conError = filas.filter((f) => f.estado === "CON_ERROR");
    const neto = calculados.reduce((a, f) => a + Number(f.neto), 0);
    const mensajes = (e: unknown) => (Array.isArray(e) ? e.map((x) => (x as { mensaje?: string }).mensaje).filter(Boolean).join("; ") : "");
    parciales.calculo = conError.length
      ? { estado: "con_problemas", detalle: `${calculados.length} calculados, ${conError.length} con error.`, problemas: acotar(conError.map((f) => `Legajo ${f.nrolegajo} (${f.apellidoNombre}): ${mensajes(f.errores)}`)), rutaFrontend: rutaLiq, accion: { tipo: "ir", etiqueta: "Ver los errores" } }
      : { estado: "completo", detalle: `${plural(calculados.length, "legajo calculado", "legajos calculados")}, neto total ${dinero(neto.toFixed(2))}.`, rutaFrontend: rutaLiq, accion: { tipo: "ir", etiqueta: "Revisar el cálculo" } };
  }

  // ---- 12. Cierre ---------------------------------------------------------------------------------------------------------------------------------------
  {
    const cerradaLiq = liquidacion?.estado === "CERRADA";
    const cerradoPer = periodo?.estado === "CERRADO";
    parciales.cierre =
      cerradaLiq && cerradoPer
        ? { estado: "completo", detalle: `Período ${etiqueta} y liquidación cerrados.`, rutaFrontend: rutaLiq }
        : { estado: "pendiente", detalle: !liquidacion ? "Primero se calcula la liquidación." : `Falta cerrar: ${[!cerradoPer ? "el período" : "", !cerradaLiq ? "la liquidación" : ""].filter(Boolean).join(" y ")}. Se cierra primero el período y después la liquidación (eso numera los recibos).`, rutaFrontend: rutaLiq, accion: liquidacion ? { tipo: "ir", etiqueta: "Cerrar" } : undefined };
  }

  // ---- 13. Recibos -------------------------------------------------------------------------------------------------------------------------------------
  {
    const recibos = liquidacion ? await prisma.recibo.findMany({ where: { idempresa, liquidacionLegajo: { idliquidacion: liquidacion.idliquidacion } }, select: { numero: true } }) : [];
    const numeros = recibos.map((r) => r.numero);
    parciales.recibos = recibos.length
      ? { estado: "completo", detalle: `${plural(recibos.length, "recibo emitido", "recibos emitidos")} (nº ${Math.min(...numeros)}${recibos.length > 1 ? ` al ${Math.max(...numeros)}` : ""}). Se bajan en PDF desde la liquidación.`, rutaFrontend: rutaLiq, accion: { tipo: "ir", etiqueta: "Bajar los recibos en PDF" } }
      : { estado: "pendiente", detalle: "Los recibos se numeran al cerrar la liquidación.", rutaFrontend: rutaLiq };
  }

  // ---- Armado: orden, bloqueos y listo ----------------------------------------------------------------------------------------------------------
  const TITULOS: Array<[string, string, string]> = [
    ["empresa", "Empresa y módulos", "La empresa donde se liquida. Tiene que tener habilitados los módulos de Legajos y Liquidación. Para probar el flujo completo usá una empresa tercerizada (el equipo de Vetria carga y calcula)."],
    ["convenio", "Convenio y categorías", "El convenio colectivo (CCT) define las categorías de los trabajadores y sus reglas. Es un catálogo de Vetria que usan todas las empresas: acá se elige cuál se va a usar, y cada legajo lo toma en su condición laboral."],
    ["escalas", "Escala salarial", "El sueldo básico de cada categoría en cada fecha (lo fija la paritaria). Sin escala vigente a la fecha del período no hay de dónde sacar el básico."],
    ["conceptos", "Conceptos del recibo", "Cada línea del recibo: sueldo básico, antigüedad, presentismo, aportes de ley, cuota sindical, contribuciones del empleador. Se cargan con su tipo (remunerativo, no remunerativo, descuento…), su fórmula y las bases sobre las que se calculan."],
    ["parametros", "Parámetros legales", "Los valores de ley que usan las fórmulas: porcentajes de aportes y contribuciones, topes, mínimos. Rigen por fecha y los valida el contador."],
    ["formulas", "Fórmulas probadas", "Una prueba de cálculo por categoría con el mismo motor que liquida de verdad (mes completo, sin novedades): detecta fórmulas rotas, variables inexistentes o parámetros que faltan antes de tocar un legajo. Repetirlo después de corregir confirma que quedó bien."],
    ["legajos", "Legajos", "Las personas a liquidar, cada una con su condición laboral: convenio, categoría, jornada y horas semanales. Sin eso el motor no sabe qué reglas aplicarle."],
    ["periodo", "Período", "El mes que se liquida. Mientras está abierto se pueden cargar y aprobar novedades."],
    ["novedades", "Novedades", "Lo que cambia mes a mes: ausencias, horas extra, adicionales. Es opcional si el mes es completo y sin cambios, pero lo que se cargue tiene que estar aprobado antes de calcular."],
    ["liquidacion", "Crear la liquidación", "La liquidación ordinaria del período: es el contenedor donde se calcula a todos los legajos juntos."],
    ["calculo", "Calcular", "El motor aplica las reglas vigentes a cada legajo y guarda el resultado con su traza (cada importe con su fórmula). Si un legajo falla, se ve el motivo y se corrige."],
    ["cierre", "Cerrar período y liquidación", "Se revisan los números y se cierra: primero el período (congela novedades), después la liquidación (queda inmutable y numera los recibos). Un cierre no se borra."],
    ["recibos", "Recibos en PDF", "Un recibo por persona, armado con los datos congelados al cerrar. Se bajan desde el detalle de la liquidación."],
  ];

  const completo = (k: string) => parciales[k].estado === "completo";
  const pasos: PasoPuestaEnMarcha[] = TITULOS.map(([clave, titulo, explicacion], i) => {
    const p = parciales[clave];
    const faltaPara = REQUIERE[clave].filter((r) => !completo(r));
    const estado: EstadoPaso = p.estado === "pendiente" && faltaPara.length ? "bloqueado" : p.estado;
    return {
      clave,
      orden: i + 1,
      titulo,
      explicacion,
      estado,
      detalle: p.detalle,
      problemas: p.problemas ?? [],
      faltaPara,
      rutaFrontend: p.rutaFrontend ?? ({ empresa: "/empresas", convenio: "/convenios", escalas: "/convenios", conceptos: "/conceptos", parametros: "/parametros", formulas: "/simulador", legajos: "/legajos", periodo: "/liquidaciones", novedades: "/novedades" } as Record<string, string>)[clave] ?? "/liquidaciones",
      ...(p.accion && estado !== "bloqueado" ? { accion: p.accion } : {}),
    };
  });

  // Listo para liquidar: todo lo anterior a "crear la liquidación" está completo.
  const listoParaLiquidar = TITULOS.slice(0, 9).every(([k]) => completo(k));

  return {
    empresaId: idempresa,
    listoParaLiquidar,
    contexto: { nmempresa: empresa.nmempresa, esPrueba: empresa.esDemo, modalidad: empresa.modalidad, anio, mes, fechaReglas, convenios: objetivoConvenios.map((c) => ({ idconvenio: c.idconvenio, codigo: c.codigo, nmconvenio: c.nmconvenio })) },
    pasos,
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Empresa de prueba
// ---------------------------------------------------------------------------------------------------------------------------------

function cuitAleatorio(): string {
  const cuerpo = "30" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, p, i) => a + p * Number(cuerpo[i]), 0);
  const resto = 11 - (suma % 11);
  const digito = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return cuerpo + digito;
}

// Crea una empresa de prueba LIMPIA: tercerizada, marcada es_demo (así no se mezcla con clientes reales ni sus
// catálogos), sin legajos, períodos ni liquidaciones, dentro de un grupo propio de pruebas. Puede haber varias.
export async function crearEmpresaDePrueba(actor: Usuario, input: { nombre?: string } = {}) {
  const nombreGrupo = actor.esSuperadmin ? "Empresas de prueba" : `Empresas de prueba (usuario ${actor.idusuario})`;
  let grupo = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: nombreGrupo, esDemo: true, deletedAt: null } });
  if (!grupo) {
    const nuevo = await crearGrupo(actor, nombreGrupo); // exige poder gestionar grupos; agrega el grupo a la cartera de quien lo crea
    grupo = await prisma.empresaGrupo.update({ where: { idgrupo: nuevo.idgrupo }, data: { esDemo: true } });
  }

  const n = (await prisma.empresa.count({ where: { idgrupo: grupo.idgrupo } })) + 1;
  const nmempresa = input.nombre?.trim() || `Empresa de prueba ${n}`;
  let cuit = cuitAleatorio();
  while (!cuitValido(cuit) || (await prisma.empresa.findFirst({ where: { cuit, deletedAt: null } }))) cuit = cuitAleatorio();

  // Un miembro del equipo solo puede habilitar los módulos que él tiene.
  const modulos = actor.esSuperadmin ? MODULOS_PRUEBA : await filtrarModulosDeMiembro(actor);
  if (!modulos.includes("LIQUIDACION") || !modulos.includes("LEGAJOS")) throw new ServiceError("Para crear una empresa de prueba necesitás tener asignados los módulos Liquidación y Legajos", 403);

  const creada = await crearEmpresa(actor, { idgrupo: grupo.idgrupo, nmempresa, razonSocial: `${nmempresa} S.A.`, cuit, modalidad: "TERCERIZADA", modulos, esDemo: true });
  return { idempresa: creada.idempresa, nmempresa: creada.nmempresa, cuit: creada.cuit, idgrupo: grupo.idgrupo, modalidad: creada.modalidad, esPrueba: true, modulos: creada.resumen.modulos.activosResultantes };
}

async function filtrarModulosDeMiembro(actor: Usuario): Promise<string[]> {
  const propios = await modulosDeMiembro(actor.idusuario);
  return MODULOS_PRUEBA.filter((m) => propios.has(m));
}
