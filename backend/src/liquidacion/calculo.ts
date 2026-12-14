import type { Prisma } from "@prisma/client";
import { prisma } from "../services/prisma";
import {
  ErrorMotor,
  VERSION_MOTOR,
  agregarNovedades,
  aniosCompletos,
  armarSnapshot,
  calcularLegajo,
  entradasCalendario,
  fechaReferenciaAntiguedad,
  hashReglas,
  mesesCompletos,
  resolverReglas,
  type DatosReglas,
  type ReglasCalculo,
  type ReglasSnapshot,
  type ResultadoLegajo,
} from "../motor";
import { mensajeErrorLegajo } from "./mensajes";

// Cálculo de una liquidación EN MEMORIA: carga los datos de una vez (una consulta por
// tabla, no por legajo: cada consulta es un viaje al pooler) y los pasa al motor puro.
// Lo usan "calcular" (que además guarda) y "cerrar" (que recalcula en seco para
// detectar si algo cambió desde el cálculo).

const dia = (d: Date) => d.toISOString().slice(0, 10);
const num = (d: { toFixed(): string }) => d.toFixed();

export interface ErrorLegajo {
  codigo: string;
  mensaje: string;
  detalle?: unknown;
}

export interface FilaCalculada {
  idlegajo: bigint;
  nrolegajo: number;
  apellidoNombre: string;
  cuil: string;
  idlegajocondicion: bigint | null;
  estado: "CALCULADO" | "CON_ERROR";
  errores: ErrorLegajo[];
  /** Copias congeladas de lo que usó el cálculo (se guardan en liquidacion_legajos). */
  condicionesSnapshot: Prisma.InputJsonValue;
  datosReciboSnapshot: Prisma.InputJsonValue;
  entradas: Prisma.InputJsonValue;
  resultado: ResultadoLegajo | null;
  centroCosto: string | null;
}

export interface LiquidacionCalculada {
  filas: FilaCalculada[];
  snapshot: ReglasSnapshot | null;
  hashReglas: string | null;
  versionMotor: string;
}

export interface ParametrosCalculo {
  idempresa: number;
  periodo: { fechaDesde: Date; fechaHasta: Date; anio: number; mes: number; idperiodo: bigint };
  fechaReglas: Date;
  fechaPago: Date | null;
}

const aJson = (v: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))) as Prisma.InputJsonValue;

export async function calcularLiquidacion(p: ParametrosCalculo): Promise<LiquidacionCalculada> {
  const { idempresa, periodo } = p;
  const fechaReglas = dia(p.fechaReglas);

  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { idempresa } });

  // Legajos que estuvieron vigentes algún día del período.
  const legajos = await prisma.legajo.findMany({
    where: { idempresa, deletedAt: null, fechaIngreso: { lte: periodo.fechaHasta }, OR: [{ fechaEgreso: null }, { fechaEgreso: { gte: periodo.fechaDesde } }] },
    include: {
      persona: true,
      condiciones: {
        where: { deletedAt: null, vigenteDesde: { lte: p.fechaReglas } },
        orderBy: { vigenteDesde: "desc" },
        include: {
          convenio: { select: { codigo: true, nmconvenio: true } },
          categoria: { select: { codigo: true, nmcategoria: true } },
          puesto: { select: { nmpuesto: true } },
          centroCosto: { select: { codigo: true, nmcentrocosto: true } },
          establecimiento: { select: { nmestablecimiento: true } },
        },
      },
      cuentasBancarias: { where: { deletedAt: null }, orderBy: { vigenteDesde: "desc" }, take: 1, include: { banco: { select: { nmbanco: true } } } },
    },
    orderBy: { nrolegajo: "asc" },
  });

  // Condición vigente a la fecha de reglas; si el legajo egresó antes, la que tenía el día del egreso.
  const condicionDe = (l: (typeof legajos)[number]) => {
    const fecha = l.fechaEgreso && l.fechaEgreso < p.fechaReglas ? l.fechaEgreso : p.fechaReglas;
    return l.condiciones.find((c) => c.vigenteDesde <= fecha && (c.vigenteHasta === null || c.vigenteHasta >= fecha)) ?? null;
  };

  // Novedades aprobadas, agrupadas por legajo.
  const novedades = await prisma.novedad.findMany({
    where: { idempresa, idperiodo: periodo.idperiodo, deletedAt: null, estado: "APROBADA" },
    include: { tipoNovedad: { select: { claveRegla: true, codigo: true } } },
  });
  const novedadesPorLegajo = new Map<string, typeof novedades>();
  for (const n of novedades) novedadesPorLegajo.set(String(n.idlegajo), [...(novedadesPorLegajo.get(String(n.idlegajo)) ?? []), n]);

  // Reglas: una carga para todos los convenios y categorías que aparecen.
  const condiciones = legajos.map(condicionDe);
  const idsConvenio = [...new Set(condiciones.map((c) => c?.idconvenio).filter((x): x is number => !!x))];
  const idsCategoria = [...new Set(condiciones.map((c) => c?.idcategoria).filter((x): x is number => !!x))];
  const datos = await cargarDatosReglas(idempresa, idsConvenio, idsCategoria);

  const filas: FilaCalculada[] = [];
  const reglasOk: ReglasCalculo[] = [];
  const cache = new Map<string, ReglasCalculo>();
  const rangoPeriodo = { fechaDesde: dia(periodo.fechaDesde), fechaHasta: dia(periodo.fechaHasta) };

  for (const l of legajos) {
    const cond = condicionDe(l);
    const base = {
      idlegajo: l.idlegajo,
      nrolegajo: l.nrolegajo,
      apellidoNombre: `${l.persona.apellido}, ${l.persona.nombre}`,
      cuil: l.persona.cuil,
      idlegajocondicion: cond?.idlegajocondicion ?? null,
      centroCosto: cond?.centroCosto?.codigo ?? null,
    };
    const snapshots = {
      condicionesSnapshot: aJson(cond ?? { sinCondicion: true }),
      // Todo lo que imprime el recibo, congelado: el recibo se arma desde acá y nunca desde las tablas vivas.
      datosReciboSnapshot: aJson({
        empresa: { razonSocial: empresa.razonSocial, cuit: empresa.cuit, domicilio: [empresa.domCalle, empresa.domNumero].filter(Boolean).join(" ") || null },
        periodo: { anio: periodo.anio, mes: periodo.mes, desde: dia(periodo.fechaDesde), hasta: dia(periodo.fechaHasta) },
        fechaPago: p.fechaPago ? dia(p.fechaPago) : null,
        legajo: { nrolegajo: l.nrolegajo, apellido: l.persona.apellido, nombre: l.persona.nombre, cuil: l.persona.cuil, tipoDocumento: l.persona.tipoDocumento, nroDocumento: l.persona.nroDocumento, fechaIngreso: dia(l.fechaIngreso), fechaAntiguedad: l.fechaAntiguedad ? dia(l.fechaAntiguedad) : null },
        condicion: cond
          ? {
              convenio: cond.convenio?.codigo ?? null,
              nmconvenio: cond.convenio?.nmconvenio ?? null,
              categoria: cond.categoria?.nmcategoria ?? null,
              puesto: cond.puesto?.nmpuesto ?? null,
              centroCosto: cond.centroCosto ? `${cond.centroCosto.codigo} ${cond.centroCosto.nmcentrocosto}` : null,
              establecimiento: cond.establecimiento?.nmestablecimiento ?? null,
              jornada: cond.jornada,
            }
          : null,
        // Solo el banco y los últimos 4: el CBU en claro nunca va a un recibo ni a un snapshot.
        cuenta: l.cuentasBancarias[0] ? { banco: l.cuentasBancarias[0].banco?.nmbanco ?? null, ultimos4: l.cuentasBancarias[0].cbuUltimos4 } : null,
      }),
    };
    const fallar = (codigo: string, mensaje: string, detalle?: unknown, entradas: unknown = {}): FilaCalculada => ({
      ...base,
      ...snapshots,
      entradas: aJson(entradas),
      estado: "CON_ERROR",
      errores: [{ codigo, mensaje, ...(detalle !== undefined ? { detalle } : {}) }],
      resultado: null,
    });

    if (!cond) {
      filas.push(fallar("SIN_CONDICION", "El legajo no tiene una condición laboral vigente en la fecha de la liquidación"));
      continue;
    }
    if (!cond.idconvenio || !cond.idcategoria) {
      filas.push(fallar("SIN_CONVENIO", "La condición laboral no tiene convenio y categoría: no hay reglas para calcular"));
      continue;
    }

    try {
      const clave = `${idempresa}:${cond.idconvenio}:${cond.idcategoria}`;
      let reglas = cache.get(clave);
      if (!reglas) {
        reglas = resolverReglas(datos, { fechaReglas, idempresa, idconvenio: cond.idconvenio, idcategoria: cond.idcategoria });
        cache.set(clave, reglas);
      }
      // Una remuneración pactada pisa el básico de la escala; si no hay escala la crea.
      if (cond.remuneracion) reglas = { ...reglas, escala: { ...(reglas.escala ?? { valores: {} }), basico: num(cond.remuneracion) } };
      if (!reglas.escala) {
        filas.push(fallar("SIN_ESCALA", "No hay una escala salarial vigente para la categoría ni una remuneración pactada"));
        continue;
      }

      const novs = agregarNovedades(
        (novedadesPorLegajo.get(String(l.idlegajo)) ?? [])
          .filter((n) => n.tipoNovedad.claveRegla)
          .map((n) => ({ claveRegla: n.tipoNovedad.claveRegla!, valor: num((n.cantidad ?? n.importe)!) }))
      );
      // Antigüedad medida a la fecha de reglas o, si egresó antes, al egreso.
      const refAntig = fechaReferenciaAntiguedad(fechaReglas, l.fechaEgreso ? dia(l.fechaEgreso) : null);
      const entradas: Record<string, string> = {
        anios_antiguedad: String(aniosCompletos(dia(l.fechaAntiguedad ?? l.fechaIngreso), refAntig)),
        meses_antiguedad: String(mesesCompletos(dia(l.fechaAntiguedad ?? l.fechaIngreso), refAntig)),
        // dias_periodo (corridos), dias_vinculo y dias_liquidados (base 30, por ingreso/egreso y ausencias injustificadas).
        ...entradasCalendario(rangoPeriodo, dia(l.fechaIngreso), l.fechaEgreso ? dia(l.fechaEgreso) : null, novs.ausencias_injustificadas ?? "0"),
        ...(cond.horasSemanales ? { horas_semanales: num(cond.horasSemanales) } : {}),
        ...novs,
      };
      const resultado = calcularLegajo(entradas, reglas);
      reglasOk.push(reglas);
      filas.push({ ...base, ...snapshots, entradas: aJson(entradas), estado: "CALCULADO", errores: [], resultado });
    } catch (e) {
      if (e instanceof ErrorMotor) filas.push(fallar(e.codigo, mensajeErrorLegajo(e.codigo, e.message, e.detalle), e.detalle));
      else throw e;
    }
  }

  const snapshot = reglasOk.length ? armarSnapshot(reglasOk) : null;
  return { filas, snapshot, hashReglas: snapshot ? hashReglas(snapshot) : null, versionMotor: VERSION_MOTOR };
}

// ---------------------------------------------------------------------------
// Carga de reglas
// ---------------------------------------------------------------------------

export async function cargarDatosReglas(idempresa: number, idsConvenio: number[], idsCategoria: number[]): Promise<DatosReglas> {
  const [conceptos, convenioConceptos, empresaConceptos, legales, escalas] = await Promise.all([
    prisma.concepto.findMany({
      where: { deletedAt: null, activo: true, OR: [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", idconvenio: { in: idsConvenio } }, { alcance: "EMPRESA", idempresa }] },
      include: { versiones: { where: { deletedAt: null }, include: { bases: { include: { base: { select: { codigo: true } } } }, dependencias: true } } },
    }),
    // Un concepto dado de baja o desactivado no está en `conceptos`: su fila en el convenio se saltea.
    prisma.convenioConcepto.findMany({ where: { deletedAt: null, idconvenio: { in: idsConvenio }, concepto: { deletedAt: null, activo: true } }, include: { parametros: true } }),
    prisma.empresaConcepto.findMany({ where: { deletedAt: null, idempresa }, include: { parametros: true } }),
    prisma.parametroLegal.findMany({ where: { deletedAt: null, valorNumerico: { not: null } } }),
    prisma.convenioEscala.findMany({ where: { deletedAt: null, idcategoria: { in: idsCategoria } }, include: { valores: true } }),
  ]);
  const param = (p: { clave: string; valorNumerico: { toFixed(): string } | null; valorTexto: string | null }) => ({ clave: p.clave, valor: p.valorNumerico ? num(p.valorNumerico) : (p.valorTexto ?? "") });
  return {
    conceptos: conceptos.map((c) => ({
      idconcepto: String(c.idconcepto),
      alcance: c.alcance,
      idconvenio: c.idconvenio,
      idempresa: c.idempresa,
      codigo: c.codigo,
      activo: c.activo,
      versiones: c.versiones.map((v) => ({
        idconceptoversion: String(v.idconceptoversion),
        vigenteDesde: dia(v.vigenteDesde),
        vigenteHasta: v.vigenteHasta ? dia(v.vigenteHasta) : null,
        descripcion: v.descripcion,
        tipo: v.tipo,
        formula: v.formula,
        formulaCantidad: v.formulaCantidad,
        condicion: v.condicion,
        ordenCalculo: v.ordenCalculo,
        imprimeRecibo: v.imprimeRecibo,
        modoRedondeo: v.modoRedondeo,
        decimalesRedondeo: v.decimalesRedondeo,
        bases: v.bases.map((b) => ({ base: b.base.codigo, signo: b.signo })),
        dependencias: v.dependencias.map((d) => String(d.idconceptodepende)),
      })),
    })),
    convenioConceptos: convenioConceptos.map((cc) => ({
      idconvenio: cc.idconvenio,
      idconcepto: String(cc.idconcepto),
      vigenteDesde: dia(cc.vigenteDesde),
      vigenteHasta: cc.vigenteHasta ? dia(cc.vigenteHasta) : null,
      parametros: cc.parametros.map(param),
    })),
    empresaConceptos: empresaConceptos.map((ec) => ({
      idempresa: ec.idempresa,
      idconcepto: String(ec.idconcepto),
      vigenteDesde: dia(ec.vigenteDesde),
      vigenteHasta: ec.vigenteHasta ? dia(ec.vigenteHasta) : null,
      activo: ec.activo,
      formula: ec.formula,
      descripcion: ec.descripcion,
      parametros: ec.parametros.map(param),
    })),
    parametrosLegales: legales.map((l) => ({ clave: l.clave, vigenteDesde: dia(l.vigenteDesde), vigenteHasta: l.vigenteHasta ? dia(l.vigenteHasta) : null, valor: num(l.valorNumerico!) })),
    escalas: escalas.map((e) => ({
      idescala: String(e.idescala),
      idcategoria: e.idcategoria,
      vigenteDesde: dia(e.vigenteDesde),
      vigenteHasta: e.vigenteHasta ? dia(e.vigenteHasta) : null,
      basico: num(e.basico),
      valores: e.valores.map((v) => ({ clave: v.clave, valor: num(v.valor) })),
    })),
  };
}
