import { Router } from "express";
import { z } from "zod";
import * as legajos from "../services/legajos.service";
import * as catalogos from "../services/catalogos.service";
import { prisma } from "../services/prisma";

import { requireAlgunPermiso, requireModulo, requirePermiso, tienePermisoEnRequest } from "../middleware/permisos.middleware";
import { cuitSchema } from "../validators/comunes";
import { ServiceError } from "../utils/errores";

// Legajos, catálogos de la empresa y catálogos globales de lectura.
// Los legajos básicos (personas, condiciones, egreso, cuentas) no dependen de un
// módulo: hacen falta para liquidar. Familiares y documentos son del módulo LEGAJOS.
const router = Router();
// La sesión y la empresa activa las resuelve una sola vez el guard común de app.ts.

const idBig = z.coerce.bigint().positive();
const emp = (req: { empresaActiva?: { idempresa: number } }) => req.empresaActiva!.idempresa;
const fecha = z.coerce.date();
const fechaOpc = z.coerce.date().nullish();
const textoOpc = z.string().trim().nullish();

// ---------------------------------------------------------------------------
// Esquemas
// ---------------------------------------------------------------------------

const personaSchema = z.object({
  apellido: z.string().trim().min(1),
  nombre: z.string().trim().min(1),
  tipoDocumento: z.string().trim().min(1).optional(),
  nroDocumento: z.string().trim().regex(/^[0-9A-Za-z]{5,12}$/, "Documento inválido"),
  cuil: cuitSchema,
  fechaNacimiento: fechaOpc,
  sexo: textoOpc,
  idestadocivil: z.number().int().positive().nullish(),
  idnacionalidad: z.coerce.bigint().nullish(),
  calle: textoOpc,
  calleNumero: textoOpc,
  callePiso: textoOpc,
  calleDpto: textoOpc,
  codpostal: textoOpc,
  idprovincia: z.coerce.bigint().nullish(),
  idlocalidad: z.coerce.bigint().nullish(),
  telefono: textoOpc,
  email: z.email().nullish().or(z.literal("")),
});

const condicionSchema = z.object({
  vigenteDesde: fecha,
  idconvenio: z.number().int().positive().nullish(),
  idcategoria: z.number().int().positive().nullish(),
  idpuesto: z.coerce.bigint().nullish(),
  modalidad: z.enum(["TIEMPO_INDETERMINADO", "PLAZO_FIJO", "EVENTUAL", "TEMPORADA", "TIEMPO_PARCIAL", "OTRA"]).optional(),
  jornada: z.enum(["COMPLETA", "PARCIAL", "REDUCIDA"]).optional(),
  horasSemanales: z.union([z.string(), z.number()]).transform(String).refine((v) => Number(v) > 0 && Number(v) <= 168, "Horas semanales inválidas").nullish(),
  tipoRemuneracion: z.enum(["MENSUAL", "JORNAL", "HORA"]).optional(),
  remuneracion: z.union([z.string(), z.number()]).transform(String).refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Remuneración inválida (hasta 2 decimales)").nullish(),
  idestablecimiento: z.coerce.bigint().nullish(),
  idcentrocosto: z.coerce.bigint().nullish(),
  idobrasocial: z.number().int().positive().nullish(),
  idsindicato: z.number().int().positive().nullish(),
  afiliadoSindical: z.boolean().optional(),
  motivoCambio: textoOpc,
});

const legajoSchema = z.object({
  nrolegajo: z.number().int().positive().optional(),
  fechaIngreso: fecha,
  fechaAntiguedad: fechaOpc,
  obs: textoOpc,
});

const familiarSchema = z.object({
  parentesco: z.enum(["CONYUGE", "CONVIVIENTE", "HIJO", "HIJO_CONYUGE", "MENOR_A_CARGO", "PADRE_MADRE", "OTRO"]),
  apellido: z.string().trim().min(1),
  nombre: z.string().trim().min(1),
  nroDocumento: textoOpc,
  cuil: cuitSchema.nullish(),
  fechaNacimiento: fechaOpc,
  discapacidad: z.boolean().optional(),
  aCargo: z.boolean().optional(),
  aCargoDesde: fechaOpc,
  aCargoHasta: fechaOpc,
});

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

// De lectura para armar formularios: el que carga legajos los necesita aunque no administre catálogos.
router.get("/catalogos/globales", requireAlgunPermiso("catalogos.ver", "legajos.ver", "legajos.crear"), async (req, res) => {
  const e = await prisma.empresa.findUnique({ where: { idempresa: emp(req) }, select: { esDemo: true } });
  res.json(await catalogos.catalogosGlobales(!!e?.esDemo));
});

const tipoCatalogo = z.enum(catalogos.TIPOS_CATALOGO as [catalogos.TipoCatalogo, ...catalogos.TipoCatalogo[]]);
const catalogoSchema = z.object({ nombre: z.string().trim().min(1), codigo: z.string().trim().min(1).nullish(), activo: z.boolean().optional() });

router.get("/catalogos/:tipo", requireAlgunPermiso("catalogos.ver", "legajos.ver", "legajos.crear"), async (req, res) =>
  res.json(await catalogos.listarCatalogo(tipoCatalogo.parse(req.params.tipo), emp(req)))
);
router.post("/catalogos/:tipo", requirePermiso("catalogos.crear"), async (req, res) =>
  res.status(201).json(await catalogos.guardarCatalogo(req.usuario!, tipoCatalogo.parse(req.params.tipo), emp(req), catalogoSchema.parse(req.body)))
);
router.put("/catalogos/:tipo/:id", requirePermiso("catalogos.editar"), async (req, res) =>
  res.json(await catalogos.guardarCatalogo(req.usuario!, tipoCatalogo.parse(req.params.tipo), emp(req), catalogoSchema.parse(req.body), idBig.parse(req.params.id)))
);
router.delete("/catalogos/:tipo/:id", requirePermiso("catalogos.eliminar"), async (req, res) => {
  await catalogos.eliminarCatalogo(req.usuario!, tipoCatalogo.parse(req.params.tipo), emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Legajos
// ---------------------------------------------------------------------------

const filtroSchema = z.object({
  q: z.string().trim().optional(),
  estado: z.enum(["activos", "egresados", "todos"]).optional(),
  pagina: z.coerce.number().int().positive().optional(),
  limite: z.coerce.number().int().positive().max(200).optional(),
});

router.get("/legajos", requirePermiso("legajos.ver"), async (req, res) =>
  res.json(await legajos.listarLegajos(emp(req), filtroSchema.parse(req.query), await tienePermisoEnRequest(req, "legajos.ver_remuneracion")))
);

// Fijar una remuneración exige poder verla: no se puede escribir a ciegas.
async function exigirRemuneracion(req: Parameters<typeof tienePermisoEnRequest>[0], c: { remuneracion?: string | null }) {
  if (c.remuneracion && !(await tienePermisoEnRequest(req, "legajos.ver_remuneracion"))) {
    throw new ServiceError("No tenés permiso para fijar la remuneración", 403);
  }
}

router.post("/legajos", requirePermiso("legajos.crear"), async (req, res) => {
  const body = z.object({ persona: personaSchema, legajo: legajoSchema, condicion: condicionSchema.optional() }).parse(req.body);
  if (body.condicion) await exigirRemuneracion(req, body.condicion);
  res.status(201).json(await legajos.crearLegajo(req.usuario!, emp(req), body.persona, body.legajo, body.condicion));
});

router.get("/legajos/:id", requirePermiso("legajos.ver"), async (req, res) =>
  res.json(await legajos.obtenerLegajo(emp(req), idBig.parse(req.params.id), await tienePermisoEnRequest(req, "legajos.ver_remuneracion")))
);

router.put("/legajos/:id/persona", requirePermiso("legajos.editar"), async (req, res) => {
  const body = personaSchema.extend({ fechaAntiguedad: fechaOpc, obs: textoOpc }).parse(req.body);
  res.json(await legajos.editarPersona(req.usuario!, emp(req), idBig.parse(req.params.id), body));
});

router.post("/legajos/:id/condiciones", requirePermiso("legajos.editar"), async (req, res) => {
  const c = condicionSchema.parse(req.body);
  await exigirRemuneracion(req, c);
  res.status(201).json(await legajos.agregarCondicion(req.usuario!, emp(req), idBig.parse(req.params.id), c));
});

router.put("/legajos/:id/egreso", requirePermiso("legajos.editar"), async (req, res) => {
  const body = z.object({ fechaEgreso: fecha, idmotivoegreso: z.number().int().positive(), obsEgreso: textoOpc }).parse(req.body);
  await legajos.egresarLegajo(req.usuario!, emp(req), idBig.parse(req.params.id), body);
  res.status(204).end();
});

router.delete("/legajos/:id", requirePermiso("legajos.eliminar"), async (req, res) => {
  await legajos.eliminarLegajo(req.usuario!, emp(req), idBig.parse(req.params.id));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Familiares (módulo LEGAJOS)
// ---------------------------------------------------------------------------

router.post("/legajos/:id/familiares", requireModulo("LEGAJOS"), requirePermiso("legajos.editar"), async (req, res) =>
  res.status(201).json(await legajos.guardarFamiliar(req.usuario!, emp(req), idBig.parse(req.params.id), familiarSchema.parse(req.body)))
);
router.put("/legajos/:id/familiares/:idf", requireModulo("LEGAJOS"), requirePermiso("legajos.editar"), async (req, res) =>
  res.json(await legajos.guardarFamiliar(req.usuario!, emp(req), idBig.parse(req.params.id), familiarSchema.parse(req.body), idBig.parse(req.params.idf)))
);
router.delete("/legajos/:id/familiares/:idf", requireModulo("LEGAJOS"), requirePermiso("legajos.editar"), async (req, res) => {
  await legajos.eliminarFamiliar(req.usuario!, emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idf));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Cuentas bancarias (datos sensibles: permiso propio y auditoría de cada lectura)
// ---------------------------------------------------------------------------

const cuentaSchema = z.object({
  cbu: z.string().trim().regex(/^\d{22}$/, "El CBU son 22 dígitos"),
  alias: textoOpc,
  tipoCuenta: z.enum(["CAJA_AHORRO", "CUENTA_CORRIENTE", "CUENTA_SUELDO"]).optional(),
  vigenteDesde: fecha,
});

router.post("/legajos/:id/cuentas", requirePermiso("legajos.editar_datos_bancarios"), async (req, res) =>
  res.status(201).json(await legajos.agregarCuenta(req.usuario!, emp(req), idBig.parse(req.params.id), cuentaSchema.parse(req.body)))
);
router.get("/legajos/:id/cuentas/:idc/cbu", requirePermiso("legajos.ver_datos_bancarios"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await legajos.verCbu(req.usuario!, emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idc), req.ip));
});
router.delete("/legajos/:id/cuentas/:idc", requirePermiso("legajos.editar_datos_bancarios"), async (req, res) => {
  await legajos.eliminarCuenta(req.usuario!, emp(req), idBig.parse(req.params.id), idBig.parse(req.params.idc));
  res.status(204).end();
});

export default router;
