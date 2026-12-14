import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { noEncontrado, ServiceError } from "../utils/errores";

// Catálogos GENERALES (globales, compartidos por todas las empresas): sindicatos, obras sociales, bancos,
// provincias, motivos de egreso y tipos de novedad de sistema. Los escribe el superadmin o un miembro del
// equipo de Vetria con `catalogo.editar`; los lee quien tiene `catalogo.ver` (ver routes/catalogosGenerales.routes.ts).
// No dependen de ninguna empresa. Cada alta, cambio, baja o (des)activación queda en la auditoría con el actor.
// Los catálogos PROPIOS de cada empresa (puestos, centros de costo, establecimientos) están en catalogos.service.ts.

type Valor = string | number | boolean | null;
interface CampoCfg {
  /** Nombre de la propiedad en el modelo Prisma y en el JSON. */
  clave: string;
  etiqueta: string;
  requerido?: boolean;
  /** Para `texto`: longitud máxima (la de la columna) y patrón. */
  max?: number;
  patron?: RegExp;
  patronMensaje?: string;
  tipo: "texto" | "booleano" | "opciones" | "numero";
  opciones?: string[];
  /** Único (sin distinguir mayúsculas) entre los no borrados. */
  unico?: boolean;
}
interface Cfg {
  modelo: string;
  pk: string;
  etiqueta: string;
  /** Campo que se muestra como nombre. */
  nombre: string;
  /** Campos editables (el nombre va primero). */
  campos: CampoCfg[];
  tieneActivo: boolean;
  /** Filtro fijo (p. ej. los tipos de novedad de sistema no tienen empresa). */
  donde?: Record<string, unknown>;
  /** Cuántos registros usan esta fila hoy (para no borrar lo que está en uso). */
  enUso: (id: number | bigint) => Promise<number>;
  /** El id no es autoincremental: se calcula (máximo + 1). */
  idManual?: boolean;
  /** Campos extra que se completan solos al crear. */
  alCrear?: Record<string, unknown>;
  /** Tiene la marca de dato demo. */
  conDemo?: boolean;
  /** Campo por el que se ordena. */
  orden: string;
}

const texto = (clave: string, etiqueta: string, extra: Partial<CampoCfg> = {}): CampoCfg => ({ clave, etiqueta, tipo: "texto", ...extra });

export const CATALOGOS_GENERALES = {
  sindicatos: {
    modelo: "sindicato",
    pk: "idsindicato",
    etiqueta: "Sindicato",
    nombre: "nmsindicato",
    orden: "nmsindicato",
    tieneActivo: true,
    conDemo: true,
    campos: [
      texto("nmsindicato", "Nombre", { requerido: true }),
      texto("codigo", "Código", { requerido: true, unico: true, max: 30 }),
      texto("sigla", "Sigla", { max: 30 }),
      texto("cuit", "CUIT", { max: 11, patron: /^\d{11}$/, patronMensaje: "El CUIT son 11 números, sin guiones" }),
    ],
    enUso: async (id) =>
      (await prisma.convenio.count({ where: { idsindicato: Number(id), deletedAt: null } })) + (await prisma.legajoCondicion.count({ where: { idsindicato: Number(id), deletedAt: null } })),
  },
  "obras-sociales": {
    modelo: "obraSocial",
    pk: "idobrasocial",
    etiqueta: "Obra social",
    nombre: "nmobrasocial",
    orden: "nmobrasocial",
    tieneActivo: true,
    conDemo: true,
    campos: [
      texto("nmobrasocial", "Nombre", { requerido: true }),
      texto("codigo", "Código RNOS", { requerido: true, unico: true, max: 30 }),
      texto("sigla", "Sigla", { max: 30 }),
    ],
    enUso: async (id) => prisma.legajoCondicion.count({ where: { idobrasocial: Number(id), deletedAt: null } }),
  },
  bancos: {
    modelo: "banco",
    pk: "idbanco",
    etiqueta: "Banco",
    nombre: "nmbanco",
    orden: "nmbanco",
    tieneActivo: true,
    conDemo: true,
    campos: [
      texto("nmbanco", "Nombre", { requerido: true }),
      texto("codigo", "Código BCRA", { requerido: true, unico: true, max: 3, patron: /^\d{3}$/, patronMensaje: "El código del BCRA son 3 números (por ejemplo 011)" }),
    ],
    enUso: async (id) => prisma.legajoCuentaBancaria.count({ where: { idbanco: Number(id), deletedAt: null } }),
  },
  provincias: {
    modelo: "provincia",
    pk: "idprovincia",
    etiqueta: "Provincia",
    nombre: "nmprovincia",
    orden: "nmprovincia",
    tieneActivo: true,
    campos: [
      texto("nmprovincia", "Nombre", { requerido: true, unico: true }),
      texto("siglas", "Sigla", { max: 10 }),
      { clave: "idpais", etiqueta: "País", tipo: "numero", requerido: true },
    ],
    enUso: async (id) => {
      const idprovincia = BigInt(id);
      const [l, e, es, p] = await Promise.all([
        prisma.localidad.count({ where: { idprovincia, deletedAt: null } }),
        prisma.empresa.count({ where: { idprovincia, deletedAt: null } }),
        prisma.establecimiento.count({ where: { idprovincia, deletedAt: null } }),
        prisma.persona.count({ where: { idprovincia, deletedAt: null } }),
      ]);
      return l + e + es + p;
    },
  },
  "motivos-egreso": {
    modelo: "motivoEgreso",
    pk: "idmotivoegreso",
    etiqueta: "Motivo de egreso",
    nombre: "nmmotivoegreso",
    orden: "idmotivoegreso",
    tieneActivo: true,
    idManual: true,
    campos: [texto("nmmotivoegreso", "Nombre", { requerido: true }), texto("codigo", "Código", { requerido: true, unico: true, max: 30 })],
    enUso: async (id) => prisma.legajo.count({ where: { idmotivoegreso: Number(id), deletedAt: null } }),
  },
  "tipos-novedad": {
    modelo: "tipoNovedad",
    pk: "idtiponovedad",
    etiqueta: "Tipo de novedad",
    nombre: "nmtiponovedad",
    orden: "idtiponovedad",
    tieneActivo: true,
    donde: { idempresa: null },
    campos: [
      texto("nmtiponovedad", "Nombre", { requerido: true }),
      texto("codigo", "Código", { requerido: true, unico: true, max: 40 }),
      { clave: "unidad", etiqueta: "Unidad", tipo: "opciones", opciones: ["DIAS", "HORAS", "CANTIDAD", "IMPORTE"], requerido: true },
      { clave: "requiereRango", etiqueta: "Requiere rango de fechas", tipo: "booleano" },
    ],
    enUso: async (id) => prisma.novedad.count({ where: { idtiponovedad: Number(id), deletedAt: null } }),
  },
} satisfies Record<string, Cfg>;

export type TipoCatalogoGeneral = keyof typeof CATALOGOS_GENERALES;
export const TIPOS_CATALOGO_GENERAL = Object.keys(CATALOGOS_GENERALES) as TipoCatalogoGeneral[];

// Prisma tipa cada delegate distinto; para un molde común se usa una vista mínima.
const delegado = (cliente: unknown, tipo: TipoCatalogoGeneral) => (cliente as Record<string, any>)[CATALOGOS_GENERALES[tipo].modelo];
const cfgDe = (tipo: TipoCatalogoGeneral): Cfg => CATALOGOS_GENERALES[tipo] as unknown as Cfg;

function normalizar(c: CampoCfg, v: unknown): Valor | undefined {
  if (v === undefined) return undefined;
  if (c.tipo === "booleano") return v === true;
  if (c.tipo === "numero") {
    if (v === null || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new ServiceError(`${c.etiqueta}: número inválido`, 400);
    return n;
  }
  if (v === null) return null;
  const t = String(v).trim();
  if (c.tipo === "opciones") {
    if (!c.opciones!.includes(t)) throw new ServiceError(`${c.etiqueta}: valor inválido`, 400);
    return t;
  }
  if (t === "") return null;
  if (c.max && t.length > c.max) throw new ServiceError(`${c.etiqueta}: máximo ${c.max} caracteres`, 400);
  if (c.patron && !c.patron.test(t)) throw new ServiceError(c.patronMensaje ?? `${c.etiqueta}: formato inválido`, 400);
  return t;
}

export function metadatosCatalogosGenerales() {
  return TIPOS_CATALOGO_GENERAL.map((tipo) => {
    const c = cfgDe(tipo);
    return {
      tipo,
      etiqueta: c.etiqueta,
      pk: c.pk,
      nombre: c.nombre,
      tieneActivo: c.tieneActivo,
      conDemo: !!c.conDemo,
      campos: c.campos.map(({ clave, etiqueta, requerido, tipo: t, opciones, max }) => ({ clave, etiqueta, requerido: !!requerido, tipo: t, opciones: opciones ?? null, max: max ?? null })),
    };
  });
}

export async function listarCatalogoGeneral(tipo: TipoCatalogoGeneral) {
  const c = cfgDe(tipo);
  const filas: Record<string, unknown>[] = await delegado(prisma, tipo).findMany({ where: { deletedAt: null, ...(c.donde ?? {}) }, orderBy: { [c.orden]: "asc" } });
  // Cuántos registros usan cada fila: para mostrar "en uso" y no ofrecer borrar lo que no se puede.
  return Promise.all(filas.map(async (f) => ({ ...f, enUso: await c.enUso(f[c.pk] as number | bigint) })));
}

async function validar(tipo: TipoCatalogoGeneral, entrada: Record<string, unknown>, id?: number | bigint) {
  const c = cfgDe(tipo);
  const datos: Record<string, Valor> = {};
  for (const campo of c.campos) {
    const v = normalizar(campo, entrada[campo.clave]);
    if (campo.requerido && (v === undefined || v === null || v === "") && (id === undefined || entrada[campo.clave] !== undefined)) {
      throw new ServiceError(`${campo.etiqueta} es obligatorio`, 400);
    }
    if (v !== undefined) datos[campo.clave] = v;
  }
  if (c.tieneActivo && entrada.activo !== undefined) datos.activo = entrada.activo === true;
  for (const campo of c.campos.filter((x) => x.unico)) {
    const v = datos[campo.clave];
    if (typeof v !== "string") continue;
    const repetido = await delegado(prisma, tipo).findFirst({
      where: { deletedAt: null, ...(c.donde ?? {}), [campo.clave]: { equals: v, mode: "insensitive" }, ...(id !== undefined ? { NOT: { [c.pk]: id } } : {}) },
    });
    if (repetido) throw new ServiceError(`Ya existe ${c.etiqueta.toLowerCase()} con ese ${campo.etiqueta.toLowerCase()}`, 409);
  }
  if (datos.idpais !== undefined) {
    if (!(await prisma.pais.findFirst({ where: { idpais: BigInt(datos.idpais as number), deletedAt: null } }))) throw new ServiceError("El país no existe", 400);
  }
  return datos;
}

// Un código que choca con una restricción única de la base (incluye filas dadas de baja) se informa como duplicado.
async function conducirDuplicado<T>(c: Cfg, f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ServiceError(`Ya existe ${c.etiqueta.toLowerCase()} con ese código`, 409);
    throw e;
  }
}

const nombreAuditoria = (c: Cfg, fila: Record<string, unknown>) => `Catálogo general · ${c.etiqueta}: ${fila[c.nombre]}${fila.codigo ? ` (${fila.codigo})` : ""}`;
const camposAuditados = (c: Cfg) => [...c.campos.map((x) => x.clave), ...(c.tieneActivo ? ["activo"] : [])];

export async function crearEnCatalogoGeneral(actor: Usuario, tipo: TipoCatalogoGeneral, entrada: Record<string, unknown>) {
  const c = cfgDe(tipo);
  const datos = await validar(tipo, entrada);
  return conducirDuplicado(c, () => prisma.$transaction(async (tx) => {
    const d = delegado(tx, tipo);
    const id = c.idManual ? ((await d.aggregate({ _max: { [c.pk]: true } }))._max[c.pk] ?? 0) + 1 : undefined;
    const fila = await d.create({ data: { ...datos, ...(id !== undefined ? { [c.pk]: id } : {}), ...(c.alCrear ?? {}), ...(c.donde ?? {}) } });
    await registrarActividad(tx, actor, "ALTA", "Catalogos", fila[c.pk], { entidadNombre: nombreAuditoria(c, fila) });
    return fila;
  }));
}

export async function editarEnCatalogoGeneral(actor: Usuario, tipo: TipoCatalogoGeneral, id: number | bigint, entrada: Record<string, unknown>) {
  const c = cfgDe(tipo);
  const previo = await delegado(prisma, tipo).findFirst({ where: { [c.pk]: id, deletedAt: null, ...(c.donde ?? {}) } });
  if (!previo) throw noEncontrado(c.etiqueta);
  const datos = await validar(tipo, entrada, id);
  return conducirDuplicado(c, () => prisma.$transaction(async (tx) => {
    const fila = await delegado(tx, tipo).update({ where: { [c.pk]: id }, data: datos });
    const cambios = diffCampos(previo, fila, camposAuditados(c));
    if (cambios.length > 0) await registrarActividad(tx, actor, "MODIFICACION", "Catalogos", fila[c.pk], { entidadNombre: nombreAuditoria(c, fila), cambios });
    return fila;
  }));
}

export async function cambiarEstadoEnCatalogoGeneral(actor: Usuario, tipo: TipoCatalogoGeneral, id: number | bigint, activo: boolean) {
  const c = cfgDe(tipo);
  if (!c.tieneActivo) throw new ServiceError("Este catálogo no se activa ni se desactiva", 400);
  return editarEnCatalogoGeneral(actor, tipo, id, { activo });
}

// Solo se elimina lo que nadie usa; si está en uso, se desactiva.
export async function eliminarDeCatalogoGeneral(actor: Usuario, tipo: TipoCatalogoGeneral, id: number | bigint) {
  const c = cfgDe(tipo);
  const fila = await delegado(prisma, tipo).findFirst({ where: { [c.pk]: id, deletedAt: null, ...(c.donde ?? {}) } });
  if (!fila) throw noEncontrado(c.etiqueta);
  const usos = await c.enUso(id);
  if (usos > 0) throw new ServiceError(`${c.etiqueta} en uso (${usos}): no se puede eliminar. Desactivalo para que no se ofrezca más`, 409);
  await prisma.$transaction(async (tx) => {
    await delegado(tx, tipo).update({ where: { [c.pk]: id }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Catalogos", fila[c.pk], { entidadNombre: nombreAuditoria(c, fila) });
  });
}

// Países para el selector de provincias (solo lectura).
export const listarPaises = () => prisma.pais.findMany({ where: { deletedAt: null }, orderBy: { nmpais: "asc" }, select: { idpais: true, nmpais: true } });
