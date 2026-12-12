// Completa lo que le falta a un demo ya cargado, sin borrar nada (no hace falta
// db:reset). Se puede correr las veces que se quiera:
//   - conceptos de ejemplo del convenio DEMO-COM, para que Comercio DEMO liquide;
//   - CBU ficticios CIFRADOS en las cuentas demo que quedaron con un texto de
//     relleno (con ese relleno, "ver CBU" fallaba).
// Todo es inventado y va marcado es_demo: ningún porcentaje es un valor normativo.
// cargar-demo.ts usa estas mismas funciones.
//
// Uso: npm run demo:completar    (necesita las claves VETRIA_CLAVE_CIFRADO_* del .env)

import "dotenv/config";
import { Prisma, type PrismaClient } from "@prisma/client";
import { crearCliente } from "./cliente-prisma";
import { cifrar } from "../src/utils/cifrado";
import { armarCbu } from "../src/validators/cbu";

const DESDE = new Date("2026-01-01T00:00:00Z");

// CBU ficticio pero con dígitos verificadores correctos. Entidad 999 = "Banco DEMO".
export function cuentaDemo(idlegajo: bigint) {
  const cbu = armarCbu("9990000", String(idlegajo).padStart(13, "0"));
  const { valor, claveId } = cifrar(cbu);
  return { cbuCifrado: valor, claveId, cbuUltimos4: cbu.slice(-4) };
}

export async function cifrarCuentasDemo(prisma: PrismaClient): Promise<number> {
  // Solo el relleno que dejaba cargar-demo, y solo de empresas demo.
  const cuentas = await prisma.legajoCuentaBancaria.findMany({
    where: { claveId: "demo", legajo: { empresa: { esDemo: true } } },
    select: { idlegajocuenta: true, idlegajo: true },
  });
  for (const c of cuentas) {
    await prisma.legajoCuentaBancaria.update({ where: { idlegajocuenta: c.idlegajocuenta }, data: cuentaDemo(c.idlegajo) });
  }
  return cuentas.length;
}

const BASES_REMUNERATIVAS = ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"];

const CONCEPTOS_COMERCIO: Array<{
  codigo: string;
  nombre: string;
  tipo: "REMUNERATIVO" | "NO_REMUNERATIVO";
  formula: string;
  condicion?: string;
  orden: number;
  depende?: string[];
  parametro?: { clave: string; valor: string };
}> = [
  { codigo: "0010", nombre: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala", orden: 10 },
  { codigo: "0020", nombre: "Antigüedad", tipo: "REMUNERATIVO", formula: "c0010 * param.porcentaje_antiguedad * anios_antiguedad", orden: 20, depende: ["0010"], parametro: { clave: "porcentaje_antiguedad", valor: "0.010000" } },
  { codigo: "0030", nombre: "Presentismo", tipo: "REMUNERATIVO", formula: "(c0010 + c0020) * param.porcentaje_presentismo", condicion: "ausencias_injustificadas == 0", orden: 30, depende: ["0010", "0020"], parametro: { clave: "porcentaje_presentismo", valor: "0.050000" } },
  { codigo: "0100", nombre: "Viáticos (no remunerativo)", tipo: "NO_REMUNERATIVO", formula: "escala.valor_viatico * dias_trabajados", orden: 100 },
];
// Conceptos de sistema demo (aporte, adelantos, contribución) que el convenio aplica.
const DE_SISTEMA = ["5010", "5900", "9010"];

export async function completarConceptosComercio(prisma: PrismaClient): Promise<number> {
  const convenio = await prisma.convenio.findFirst({ where: { codigo: "DEMO-COM", esDemo: true, deletedAt: null } });
  if (!convenio) return 0;
  const { idconvenio } = convenio;
  const bases = new Map((await prisma.baseImponible.findMany()).map((b) => [b.codigo, b.idbase]));
  const ids = new Map<string, bigint>();
  let creados = 0;

  // El enlace convenio-concepto lleva los param.* del convenio.
  const enlazar = async (idconcepto: bigint, parametro?: { clave: string; valor: string }) => {
    if (await prisma.convenioConcepto.findFirst({ where: { idconvenio, idconcepto, deletedAt: null } })) return;
    await prisma.convenioConcepto.create({
      data: {
        idconvenio, idconcepto, vigenteDesde: DESDE, esDemo: true,
        parametros: parametro ? { create: [{ clave: parametro.clave, tipoValor: "PORCENTAJE", valorNumerico: new Prisma.Decimal(parametro.valor) }] } : undefined,
      },
    });
    creados++;
  };

  for (const d of CONCEPTOS_COMERCIO) {
    const previo = await prisma.concepto.findFirst({ where: { alcance: "CONVENIO", idconvenio, codigo: d.codigo, deletedAt: null } });
    // Si alguien ya cargó un concepto con ese código, se respeta tal como está.
    const concepto = previo ?? (await prisma.concepto.create({ data: { alcance: "CONVENIO", idconvenio, codigo: d.codigo, nmconcepto: d.nombre, esDemo: true } }));
    ids.set(d.codigo, concepto.idconcepto);
    if (!concepto.esDemo) continue;
    // Concepto, versión y dependencias van en una sola escritura anidada: no queda a medias.
    if (!(await prisma.conceptoVersion.findFirst({ where: { idconcepto: concepto.idconcepto, deletedAt: null } }))) {
      await prisma.conceptoVersion.create({
        data: {
          idconcepto: concepto.idconcepto, vigenteDesde: DESDE, descripcion: d.nombre, tipo: d.tipo, formula: d.formula,
          condicion: d.condicion ?? null, ordenCalculo: d.orden,
          bases: { create: (d.tipo === "REMUNERATIVO" ? BASES_REMUNERATIVAS : []).map((b) => ({ idbase: bases.get(b)! })) },
          dependencias: { create: (d.depende ?? []).map((c) => ({ idconceptodepende: ids.get(c)! })) },
        },
      });
      creados++;
    }
    await enlazar(concepto.idconcepto, d.parametro);
  }
  for (const codigo of DE_SISTEMA) {
    const c = await prisma.concepto.findFirst({ where: { alcance: "SISTEMA", codigo, esDemo: true, deletedAt: null } });
    if (c) await enlazar(c.idconcepto);
  }
  return creados;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

// Lo que imprime el recibo, con la misma forma que arma src/liquidacion/calculo.ts (empresa, periodo,
// fechaPago, legajo, condicion, cuenta). El CBU en claro nunca va: solo banco y últimos 4.
export async function snapshotReciboDemo(prisma: PrismaClient, idlegajo: bigint, idperiodo: bigint, fechaPago: Date | null, fechaReglas: Date) {
  const periodo = await prisma.periodo.findUniqueOrThrow({ where: { idperiodo }, include: { empresa: true } });
  const l = await prisma.legajo.findUniqueOrThrow({
    where: { idlegajo },
    include: { persona: true, cuentasBancarias: { where: { deletedAt: null }, orderBy: { vigenteDesde: "desc" }, take: 1, include: { banco: { select: { nmbanco: true } } } } },
  });
  const cond = await prisma.legajoCondicion.findFirst({
    where: { idlegajo, deletedAt: null, vigenteDesde: { lte: fechaReglas }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fechaReglas } }] },
    include: { convenio: true, categoria: true, puesto: true, centroCosto: true, establecimiento: true },
  });
  const e = periodo.empresa;
  return JSON.parse(
    JSON.stringify({
      empresa: { razonSocial: e.razonSocial, cuit: e.cuit, domicilio: [e.domCalle, e.domNumero].filter(Boolean).join(" ") || null },
      periodo: { anio: periodo.anio, mes: periodo.mes, desde: dia(periodo.fechaDesde), hasta: dia(periodo.fechaHasta) },
      fechaPago: fechaPago ? dia(fechaPago) : null,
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
      cuenta: l.cuentasBancarias[0] ? { banco: l.cuentasBancarias[0].banco?.nmbanco ?? "Banco DEMO", ultimos4: l.cuentasBancarias[0].cbuUltimos4 } : null,
    })
  );
}

// Repara las liquidaciones CERRADAS de empresas demo cargadas con una versión vieja de cargar-demo:
//   - datosReciboSnapshot sin periodo / legajo / condicion: el PDF del recibo daba 500;
//   - liquidación cerrada con el período todavía abierto (el cierre real exige período cerrado).
// Una liquidación cerrada es inmutable por trigger: se lo desactiva SOLO dentro de una transacción que
// toca únicamente estas filas demo (el DDL es transaccional; si algo falla, el trigger queda activo).
export async function repararLiquidacionDemo(prisma: PrismaClient): Promise<{ snapshots: number; periodos: number }> {
  const liqs = await prisma.liquidacion.findMany({
    where: { estado: "CERRADA", empresa: { esDemo: true } },
    include: { periodo: true, legajos: { select: { idliquidacionlegajo: true, idlegajo: true, datosReciboSnapshot: true } } },
  });
  let snapshots = 0;
  let periodos = 0;
  for (const liq of liqs) {
    const malos = liq.legajos.filter((f) => {
      const s = f.datosReciboSnapshot as Record<string, unknown> | null;
      return !s || !s.periodo || !s.legajo || !("condicion" in s);
    });
    const nuevos = new Map<bigint, unknown>();
    for (const f of malos) nuevos.set(f.idliquidacionlegajo, await snapshotReciboDemo(prisma, f.idlegajo, liq.idperiodo, liq.fechaPago, liq.fechaReglas));
    if (nuevos.size > 0) {
      await prisma.$transaction([
        prisma.$executeRawUnsafe(`ALTER TABLE liquidacion_legajos DISABLE TRIGGER liquidacion_legajos_inmutable_trg`),
        ...[...nuevos].map(([id, snap]) => prisma.liquidacionLegajo.update({ where: { idliquidacionlegajo: id }, data: { datosReciboSnapshot: snap as Prisma.InputJsonValue } })),
        prisma.$executeRawUnsafe(`ALTER TABLE liquidacion_legajos ENABLE TRIGGER liquidacion_legajos_inmutable_trg`),
      ]);
      snapshots += nuevos.size;
    }
    if (liq.periodo.estado !== "CERRADO") {
      await prisma.periodo.update({ where: { idperiodo: liq.idperiodo }, data: { estado: "CERRADO", cerradoAt: liq.cerradaAt ?? new Date(), idusuarioCierra: liq.idusuarioCierra } });
      periodos++;
    }
  }
  return { snapshots, periodos };
}

export async function completarDemo(prisma: PrismaClient) {
  const conceptos = await completarConceptosComercio(prisma);
  const cuentas = await cifrarCuentasDemo(prisma);
  const rep = await repararLiquidacionDemo(prisma);
  console.log(`Demo completado: ${conceptos} altas de reglas en DEMO-COM, ${cuentas} cuentas con CBU cifrado, ${rep.snapshots} recibos con snapshot reparado, ${rep.periodos} períodos cerrados.`);
}

if (require.main === module) {
  const prisma = crearCliente();
  completarDemo(prisma)
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
