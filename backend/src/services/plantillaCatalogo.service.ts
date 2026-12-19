import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import * as convenios from "./convenios.service";
import * as conceptos from "./conceptos.service";
import * as parametros from "./parametros.service";
import { crearEnCatalogoGeneral } from "./catalogosGenerales.service";
import { obtenerEmpresa } from "./empresas.service";
import type { Vista } from "./vigencias";
import { ServiceError } from "../utils/errores";
import type { DefConcepto, DefParametroLegal } from "../plantillas/tipos";
import { CONCEPTOS_COMERCIO, TOPES_245, RAMAS, SINDICATO, CONVENIO, CODIGOS_CONVENIO, FUENTE } from "../plantillas/comercioConvenio";
import { CONCEPTOS_SISTEMA, PARAMETROS_LEGALES } from "../plantillas/comercioLegal";

// «Cargar plantilla» de la puesta en marcha (docs/puesta-en-marcha.md): deja en el catálogo el convenio de Comercio
// (CCT 130/75) con sus categorías, escala, conceptos, fórmulas y parámetros legales, para no partir de una hoja en blanco.
//
// QUÉ ES GLOBAL: sindicato, convenio, categorías, escala, conceptos (de sistema y de convenio), su aplicación al convenio y los
// parámetros legales son CATÁLOGO DE VETRIA, compartido por todas las empresas. Por eso esta acción:
//   - es solo para el superadmin (es el único que escribe parámetros legales y catálogo global);
//   - es SOLO ALTA: crea lo que falta y NUNCA modifica, corrige ni reemplaza nada que ya exista (aunque difiera de la plantilla:
//     eso lo editó alguien a propósito). Lo que ya está se cuenta como «ya existía»;
//   - es idempotente: correrla dos veces no duplica; la segunda dice «nada para cargar»;
//   - usa los mismos services que las pantallas del catálogo (validaciones y auditoría de cada alta);
//   - no vuelve a aplicar un concepto que alguien sacó del convenio (si hay o hubo una aplicación, no se toca).
// Los valores legales entran con la fuente «PENDIENTE de validar por el contador» (ver src/plantillas/comercioLegal.ts).

const DESDE = new Date("2026-12-01T00:00:00Z");
const DESDE_TXT = "2026-12-01";
const vista: Vista = { idempresa: 0, incluirDemo: true, soloCatalogo: true }; // catálogo global, como lo ve el superadmin sin empresa

export interface ResultadoPlantilla {
  /** Cuántos registros se crearon en esta corrida, por tipo. */
  creados: { sindicatos: number; convenios: number; categorias: number; escalas: number; conceptos: number; aplicaciones: number; parametros: number };
  /** Registros de la plantilla que ya existían y no se tocaron. */
  yaExistian: number;
  /** Cosas que no se pudieron cargar (y por qué). No frenan el resto. */
  avisos: string[];
  /** Texto listo para mostrar. */
  resumen: string;
}

// Una carga a la vez dentro de este servidor: dos clics seguidos no duplican (la segunda espera y encuentra todo creado).
let cola: Promise<unknown> = Promise.resolve();
function enCola<T>(fn: () => Promise<T>): Promise<T> {
  const r = cola.then(fn, fn);
  cola = r.catch(() => undefined);
  return r;
}

/** Entrada de la ruta: exige superadmin y acceso a la empresa desde donde se pide, y carga la plantilla de Comercio. */
export function cargarPlantillaComercio(actor: Usuario, idempresa: number): Promise<ResultadoPlantilla> {
  return enCola(async () => {
    await obtenerEmpresa(actor, idempresa); // 404 si no tiene acceso a esa empresa
    if (!actor.esSuperadmin) throw new ServiceError("Solo el superadmin puede cargar la plantilla del convenio: es catálogo de Vetria que usan todas las empresas", 403);
    return aplicarPlantilla(actor);
  });
}

async function aplicarPlantilla(actor: Usuario): Promise<ResultadoPlantilla> {
  const creados = { sindicatos: 0, convenios: 0, categorias: 0, escalas: 0, conceptos: 0, aplicaciones: 0, parametros: 0 };
  let yaExistian = 0;
  const avisos: string[] = [];
  const intentar = async (rotulo: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      if (e instanceof ServiceError) avisos.push(`${rotulo}: ${e.message}`);
      else throw e;
    }
  };

  // Las bases imponibles son del sistema (las crea la migración); sin ellas no hay conceptos posibles.
  const basesUsadas = [...new Set([...CONCEPTOS_COMERCIO, ...CONCEPTOS_SISTEMA].flatMap((c) => c.bases))];
  const hayBases = await prisma.baseImponible.findMany({ where: { codigo: { in: basesUsadas }, deletedAt: null }, select: { codigo: true } });
  if (hayBases.length !== basesUsadas.length) throw new ServiceError(`Faltan bases imponibles en la base de datos (se usan ${basesUsadas.join(", ")}); hay que aplicar las migraciones`, 409);

  // Si ya hay un convenio 130-75 de demostración o inactivo, no se carga nada debajo: sería mezclar datos reales con otros.
  let conv = await prisma.convenio.findFirst({ where: { codigo: { in: CODIGOS_CONVENIO }, deletedAt: null }, orderBy: { idconvenio: "asc" } });
  if (conv && (conv.esDemo || !conv.activo)) {
    throw new ServiceError(`Ya existe el convenio ${conv.codigo} pero está ${conv.esDemo ? "marcado como demostración" : "inactivo"}: la plantilla no lo toca. Corregilo desde Convenios o cargá otro convenio`, 409);
  }

  // 1) Parámetros legales (antes que los conceptos, que los usan en sus fórmulas). Solo si no hay NINGÚN tramo de esa clave.
  const legales: DefParametroLegal[] = [
    ...PARAMETROS_LEGALES,
    ...TOPES_245.map(([clave, descripcion, valor]) => ({ clave, descripcion, tipoValor: "IMPORTE" as const, valor, fuente: FUENTE })),
  ];
  for (const p of legales) {
    await intentar(`Parámetro legal ${p.clave}`, async () => {
      if (await prisma.parametroLegal.findFirst({ where: { clave: p.clave, deletedAt: null }, select: { idparametro: true } })) {
        yaExistian++;
        return;
      }
      await parametros.crearParametro(actor, { clave: p.clave, descripcion: p.descripcion, tipoValor: p.tipoValor, valorNumerico: p.valor, fuente: p.fuente, vigenteDesde: DESDE, vigenteHasta: null, esDemo: false });
      creados.parametros++;
    });
  }

  // 2) Sindicato y convenio.
  let idsindicato: number | null = null;
  await intentar("Sindicato", async () => {
    const sind = await prisma.sindicato.findFirst({ where: { deletedAt: null, codigo: { equals: SINDICATO.codigo, mode: "insensitive" } } });
    if (sind) {
      idsindicato = sind.idsindicato;
      yaExistian++;
      return;
    }
    const nuevo = (await crearEnCatalogoGeneral(actor, "sindicatos", SINDICATO)) as { idsindicato: number };
    idsindicato = nuevo.idsindicato;
    creados.sindicatos++;
  });

  if (!conv) {
    conv = await convenios.guardarConvenio(actor, { ...CONVENIO, idsindicato, activo: true, esDemo: false });
    creados.convenios++;
  } else yaExistian++;
  const idconvenio = conv.idconvenio;

  // 3) Categorías y escala (la escala solo si la categoría no tiene ninguna vigente desde la fecha de la plantilla en adelante).
  const categoriasActuales = await prisma.convenioCategoria.findMany({ where: { idconvenio, deletedAt: null } });
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  let orden = 0;
  for (const [pref, rama, cats] of RAMAS) {
    for (const [letra, basico] of cats) {
      orden += 10;
      const codigo = `${pref}-${letra}`;
      const nmcategoria = `${rama} · Categoría ${letra}`;
      await intentar(`Categoría ${codigo}`, async () => {
        let cat = categoriasActuales.find((c) => c.codigo === codigo) ?? categoriasActuales.find((c) => norm(c.nmcategoria) === norm(nmcategoria));
        if (cat) yaExistian++;
        else {
          cat = await convenios.guardarCategoria(actor, idconvenio, { codigo, nmcategoria, orden, activa: true });
          creados.categorias++;
        }
        const tramos = await convenios.listarEscalas(vista, idconvenio, cat.idcategoria);
        if (tramos.some((t) => t.vigenteHasta === null || t.vigenteHasta >= DESDE)) {
          yaExistian++; // ya tiene escala vigente (la de la plantilla u otra): no se pisa ni se cierra
          return;
        }
        await convenios.crearEscala(actor, idconvenio, cat.idcategoria, { vigenteDesde: DESDE, vigenteHasta: null, basico: String(basico), tipoValor: "MENSUAL", origen: FUENTE, valores: [] });
        creados.escalas++;
      });
    }
  }

  // 4) Conceptos: los del convenio y los de ley (de sistema), y su aplicación al convenio con sus parámetros.
  const defs: Array<{ def: DefConcepto; alcance: "CONVENIO" | "SISTEMA" }> = [
    ...CONCEPTOS_COMERCIO.map((def) => ({ def, alcance: "CONVENIO" as const })),
    ...CONCEPTOS_SISTEMA.map((def) => ({ def, alcance: "SISTEMA" as const })),
  ];
  for (const { def, alcance } of defs) {
    await intentar(`Concepto ${def.codigo} ${def.nombre}`, async () => {
      let c = await prisma.concepto.findFirst({ where: { alcance, ...(alcance === "CONVENIO" ? { idconvenio } : {}), codigo: def.codigo, deletedAt: null } });
      if (c) yaExistian++;
      else {
        const version = {
          descripcion: def.nombre, tipo: def.tipo, formula: def.formula, formulaCantidad: def.formulaCantidad ?? null, condicion: def.condicion ?? null,
          ordenCalculo: def.orden, imprimeRecibo: def.imprime ?? def.tipo !== "CONTRIBUCION", modoRedondeo: "MATEMATICO" as const, decimalesRedondeo: 2, observaciones: def.observaciones,
          bases: def.bases.map((base) => ({ base, signo: 1 as const })), dependencias: [] as bigint[], vigenteHasta: null,
        };
        const r = await conceptos.crearConcepto(actor, vista, { alcance, ...(alcance === "CONVENIO" ? { idconvenio } : {}), codigo: def.codigo, nmconcepto: def.nombre, activo: def.activo, esDemo: false, version: { vigenteDesde: DESDE, ...version } });
        c = await prisma.concepto.findUniqueOrThrow({ where: { idconcepto: BigInt(String(r.idconcepto)) } });
        creados.conceptos++;
      }
      // Aplicación al convenio: solo si nunca la tuvo (ni siquiera una dada de baja: alguien pudo sacarla a propósito).
      const aplicado = await prisma.convenioConcepto.findFirst({ where: { idconvenio, idconcepto: c.idconcepto }, select: { idconvenioconcepto: true } });
      if (aplicado) return;
      await convenios.agregarConvenioConcepto(actor, idconvenio, { idconcepto: c.idconcepto, vigenteDesde: DESDE, vigenteHasta: null, parametros: def.parametros });
      creados.aplicaciones++;
    });
  }

  const partes = (
    [
      [creados.sindicatos, "sindicato", "sindicatos"],
      [creados.convenios, "convenio", "convenios"],
      [creados.categorias, "categoría", "categorías"],
      [creados.escalas, "escala salarial", "escalas salariales"],
      [creados.conceptos, "concepto", "conceptos"],
      [creados.aplicaciones, "concepto aplicado al convenio", "conceptos aplicados al convenio"],
      [creados.parametros, "parámetro legal", "parámetros legales"],
    ] as Array<[number, string, string]>
  )
    .filter(([n]) => n > 0)
    .map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  const resumen = partes.length
    ? `Se cargó: ${partes.join(", ")}. Lo que ya existía no se tocó.${creados.parametros ? " Los parámetros legales quedaron marcados como pendientes de validar por el contador." : ""}`
    : avisos.length
      ? "No se pudo cargar nada nuevo."
      : `No había nada para cargar: la plantilla ya estaba completa desde ${DESDE_TXT}.`;
  return { creados, yaExistian, avisos, resumen };
}
