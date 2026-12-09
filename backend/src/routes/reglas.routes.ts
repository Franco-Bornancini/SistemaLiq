import { Router, type Request } from "express";
import { z } from "zod";
import * as convenios from "../services/convenios.service";
import * as parametros from "../services/parametros.service";
import * as conceptos from "../services/conceptos.service";
import { vistaDe } from "../services/vigencias";
import { requireSuperadmin } from "../middleware/auth.middleware";
import { requirePermiso } from "../middleware/permisos.middleware";
import { idParam } from "../validators/comunes";

// Administración de convenios y reglas (docs/convenios-api.md).
// Lo GLOBAL (convenios, categorías, escalas, parámetros legales, conceptos de sistema y de
// convenio) lo escribe solo el superadmin: así el administrador de una empresa cliente no
// puede cambiar las reglas de las demás. Cada empresa escribe sus conceptos propios y sus
// sobrescrituras.
const router = Router();
// La sesión y la empresa activa las resuelve una sola vez el guard común de app.ts.

const idBig = z.coerce.bigint().positive();
const vista = (req: Request) => vistaDe(req.empresaActiva!.idempresa, req.usuario!.esSuperadmin);

// ---------------------------------------------------------------------------
// Esquemas
// ---------------------------------------------------------------------------

const fecha = z.iso.date("Fecha inválida (AAAA-MM-DD)").transform((s) => new Date(`${s}T00:00:00Z`));
const texto = z.string().trim().min(1);
const textoOpc = z.string().trim().nullish();
const decimal = (re: RegExp, mensaje: string) => z.union([z.string().trim(), z.number()]).transform(String).refine((v) => re.test(v), mensaje);
const numerico = decimal(/^-?\d{1,12}(\.\d{1,6})?$/, "Número inválido (hasta 12 enteros y 6 decimales, con punto)");
const importe = decimal(/^\d{1,13}(\.\d{1,2})?$/, "Importe inválido (hasta 2 decimales)");
// Las claves se usan en las fórmulas (param.x, legal.a.b, escala.y).
const clave = z.string().trim().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/, "Clave inválida: letras, números y _ (con puntos para agrupar)").max(100);
const tipoNumerico = z.enum(["IMPORTE", "PORCENTAJE", "CANTIDAD", "BOOLEANO"]);
const sinRepetidos = (lista: { clave: string }[]) => new Set(lista.map((x) => x.clave)).size === lista.length;

const convenioSchema = z.strictObject({
  codigo: texto,
  nmconvenio: texto,
  rubro: textoOpc,
  idsindicato: z.number().int().positive().nullish(),
  activo: z.boolean().optional(),
  esDemo: z.boolean().optional(),
});

const categoriaSchema = z.strictObject({
  codigo: texto,
  nmcategoria: texto,
  orden: z.number().int().min(0).optional(),
  activa: z.boolean().optional(),
});

const valorEscala = z.strictObject({
  clave: clave.refine((c) => c !== "basico", '"basico" es el básico de la escala'),
  descripcion: textoOpc,
  tipoValor: tipoNumerico,
  valor: numerico,
});
const escalaCampos = {
  vigenteHasta: fecha.nullish(),
  basico: importe,
  tipoValor: z.enum(["MENSUAL", "JORNAL", "HORA"]).optional(),
  origen: textoOpc,
  valores: z.array(valorEscala).max(50).refine(sinRepetidos, "Hay claves repetidas").default([]),
};

const parametrosConcepto = z
  .array(z.strictObject({ clave, tipoValor: tipoNumerico, valorNumerico: numerico }))
  .max(50)
  .refine(sinRepetidos, "Hay claves repetidas")
  .default([]);

const legalCampos = {
  descripcion: textoOpc,
  tipoValor: z.enum(["IMPORTE", "PORCENTAJE", "CANTIDAD", "BOOLEANO", "TEXTO"]),
  valorNumerico: numerico.nullish(),
  valorTexto: textoOpc,
  fuente: textoOpc,
  vigenteHasta: fecha.nullish(),
};

const codigoConcepto = z.string().trim().regex(/^[0-9][A-Za-z0-9_]{0,19}$/, "El código empieza con un número y usa letras, números o _");
const formulaOpc = z.string().trim().max(2000).nullish();
const versionCampos = {
  descripcion: texto,
  tipo: z.enum(["REMUNERATIVO", "NO_REMUNERATIVO", "DESCUENTO", "APORTE", "CONTRIBUCION", "INFORMATIVO"]),
  formula: z.string().trim().min(1, "La fórmula es obligatoria").max(2000),
  formulaCantidad: formulaOpc,
  condicion: formulaOpc,
  ordenCalculo: z.number().int().min(0).max(100000).optional(),
  imprimeRecibo: z.boolean().optional(),
  modoRedondeo: z.enum(["NINGUNO", "MATEMATICO", "BANCARIO", "ARRIBA", "ABAJO"]).optional(),
  decimalesRedondeo: z.number().int().min(0).max(6).optional(),
  observaciones: textoOpc,
  bases: z.array(z.strictObject({ base: texto, signo: z.union([z.literal(1), z.literal(-1)]).default(1) })).default([]),
  dependencias: z.array(idBig).default([]),
  vigenteHasta: fecha.nullish(),
};

const sobrescrituraCampos = {
  vigenteHasta: fecha.nullish(),
  activo: z.boolean().optional(),
  formula: formulaOpc,
  descripcion: textoOpc,
  parametros: parametrosConcepto,
};

// ---------------------------------------------------------------------------
// Convenios, categorías y escalas
// ---------------------------------------------------------------------------

const filtroFecha = z.object({ fecha: fecha.optional() });

router.get("/convenios", requirePermiso("convenios.ver"), async (req, res) => res.json(await convenios.listarConvenios(await vista(req))));
router.post("/convenios", requireSuperadmin, async (req, res) =>
  res.status(201).json(await convenios.guardarConvenio(req.usuario!, convenioSchema.parse(req.body)))
);
router.get("/convenios/:id", requirePermiso("convenios.ver"), async (req, res) =>
  res.json(await convenios.obtenerConvenio(await vista(req), idParam.parse(req.params.id), filtroFecha.parse(req.query).fecha))
);
router.put("/convenios/:id", requireSuperadmin, async (req, res) =>
  res.json(await convenios.guardarConvenio(req.usuario!, convenioSchema.parse(req.body), idParam.parse(req.params.id)))
);
router.delete("/convenios/:id", requireSuperadmin, async (req, res) => {
  await convenios.eliminarConvenio(req.usuario!, idParam.parse(req.params.id));
  res.status(204).end();
});

router.post("/convenios/:id/categorias", requireSuperadmin, async (req, res) =>
  res.status(201).json(await convenios.guardarCategoria(req.usuario!, idParam.parse(req.params.id), categoriaSchema.parse(req.body)))
);
router.put("/convenios/:id/categorias/:idcat", requireSuperadmin, async (req, res) =>
  res.json(await convenios.guardarCategoria(req.usuario!, idParam.parse(req.params.id), categoriaSchema.parse(req.body), idParam.parse(req.params.idcat)))
);
router.delete("/convenios/:id/categorias/:idcat", requireSuperadmin, async (req, res) => {
  await convenios.eliminarCategoria(req.usuario!, idParam.parse(req.params.id), idParam.parse(req.params.idcat));
  res.status(204).end();
});

router.get("/convenios/:id/categorias/:idcat/escalas", requirePermiso("convenios.ver"), async (req, res) =>
  res.json(await convenios.listarEscalas(await vista(req), idParam.parse(req.params.id), idParam.parse(req.params.idcat)))
);
router.post("/convenios/:id/categorias/:idcat/escalas", requireSuperadmin, async (req, res) => {
  const body = z.strictObject({ vigenteDesde: fecha, ...escalaCampos }).parse(req.body);
  res.status(201).json(await convenios.crearEscala(req.usuario!, idParam.parse(req.params.id), idParam.parse(req.params.idcat), body));
});
router.put("/convenios/:id/categorias/:idcat/escalas/:ide", requireSuperadmin, async (req, res) => {
  const body = z.strictObject(escalaCampos).parse(req.body);
  res.json(await convenios.editarEscala(req.usuario!, idParam.parse(req.params.id), idParam.parse(req.params.idcat), idBig.parse(req.params.ide), body));
});
router.delete("/convenios/:id/categorias/:idcat/escalas/:ide", requireSuperadmin, async (req, res) => {
  await convenios.eliminarEscala(req.usuario!, idParam.parse(req.params.id), idParam.parse(req.params.idcat), idBig.parse(req.params.ide));
  res.status(204).end();
});

router.get("/convenios/:id/conceptos", requirePermiso("convenios.ver"), async (req, res) =>
  res.json(await convenios.listarConvenioConceptos(await vista(req), idParam.parse(req.params.id), filtroFecha.parse(req.query).fecha))
);
router.post("/convenios/:id/conceptos", requireSuperadmin, async (req, res) => {
  const body = z.strictObject({ idconcepto: idBig, vigenteDesde: fecha, vigenteHasta: fecha.nullish(), parametros: parametrosConcepto }).parse(req.body);
  res.status(201).json(await convenios.agregarConvenioConcepto(req.usuario!, idParam.parse(req.params.id), body));
});
router.put("/convenios/:id/conceptos/:idcc", requireSuperadmin, async (req, res) => {
  const body = z.strictObject({ vigenteHasta: fecha.nullish(), parametros: parametrosConcepto }).parse(req.body);
  res.json(await convenios.editarConvenioConcepto(req.usuario!, idParam.parse(req.params.id), idBig.parse(req.params.idcc), body));
});
router.delete("/convenios/:id/conceptos/:idcc", requireSuperadmin, async (req, res) => {
  await convenios.quitarConvenioConcepto(req.usuario!, idParam.parse(req.params.id), idBig.parse(req.params.idcc));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Parámetros legales
// ---------------------------------------------------------------------------

router.get("/parametros-legales", requirePermiso("parametros.ver"), async (req, res) => {
  const f = z.object({ clave: z.string().trim().optional(), q: z.string().trim().optional(), fecha: fecha.optional() }).parse(req.query);
  res.json(await parametros.listarParametros(await vista(req), f));
});
router.post("/parametros-legales", requireSuperadmin, async (req, res) => {
  const body = z.strictObject({ clave, vigenteDesde: fecha, esDemo: z.boolean().optional(), ...legalCampos }).parse(req.body);
  res.status(201).json(await parametros.crearParametro(req.usuario!, body));
});
router.put("/parametros-legales/:id", requireSuperadmin, async (req, res) =>
  res.json(await parametros.editarParametro(req.usuario!, idBig.parse(req.params.id), z.strictObject(legalCampos).parse(req.body)))
);
router.delete("/parametros-legales/:id", requireSuperadmin, async (req, res) => {
  await parametros.eliminarParametro(req.usuario!, idBig.parse(req.params.id));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Conceptos, versiones y sobrescrituras de la empresa
// (la regla "global = superadmin" depende del alcance y la aplica el service)
// ---------------------------------------------------------------------------

const alcanceSchema = z.enum(["SISTEMA", "CONVENIO", "EMPRESA"]);

router.get("/conceptos", requirePermiso("conceptos.ver"), async (req, res) => {
  const f = z.object({ alcance: alcanceSchema.optional(), idconvenio: idParam.optional(), q: z.string().trim().optional(), fecha: fecha.optional() }).parse(req.query);
  res.json(await conceptos.listarConceptos(await vista(req), f));
});
router.get("/conceptos/ayuda-formulas", requirePermiso("conceptos.ver"), async (req, res) => res.json(await conceptos.ayudaFormulas(await vista(req))));
router.post("/conceptos/validar-formula", requirePermiso("conceptos.ver"), async (req, res) => {
  const body = z
    .strictObject({
      alcance: alcanceSchema.default("EMPRESA"),
      idconvenio: z.number().int().positive().nullish(),
      codigo: codigoConcepto.optional(),
      formula: formulaOpc,
      formulaCantidad: formulaOpc,
      condicion: formulaOpc,
    })
    .parse(req.body);
  res.json(await conceptos.probarFormulas(await vista(req), body, { alcance: body.alcance, idconvenio: body.idconvenio }, body.codigo));
});
router.post("/conceptos", requirePermiso("conceptos.crear"), async (req, res) => {
  const body = z
    .strictObject({
      alcance: alcanceSchema,
      idconvenio: z.number().int().positive().nullish(),
      codigo: codigoConcepto,
      nmconcepto: texto,
      activo: z.boolean().optional(),
      esDemo: z.boolean().optional(),
      version: z.strictObject({ vigenteDesde: fecha, ...versionCampos }).optional(),
    })
    .parse(req.body);
  res.status(201).json(await conceptos.crearConcepto(req.usuario!, await vista(req), body));
});
router.get("/conceptos/:id", requirePermiso("conceptos.ver"), async (req, res) =>
  res.json(await conceptos.obtenerConcepto(await vista(req), idBig.parse(req.params.id)))
);
router.put("/conceptos/:id", requirePermiso("conceptos.editar"), async (req, res) => {
  const body = z.strictObject({ nmconcepto: texto, activo: z.boolean().optional() }).parse(req.body);
  res.json(await conceptos.editarConcepto(req.usuario!, await vista(req), idBig.parse(req.params.id), body));
});
router.delete("/conceptos/:id", requirePermiso("conceptos.eliminar"), async (req, res) => {
  await conceptos.eliminarConcepto(req.usuario!, await vista(req), idBig.parse(req.params.id));
  res.status(204).end();
});

router.post("/conceptos/:id/versiones", requirePermiso("conceptos.editar"), async (req, res) => {
  const body = z.strictObject({ vigenteDesde: fecha, ...versionCampos }).parse(req.body);
  res.status(201).json(await conceptos.crearVersion(req.usuario!, await vista(req), idBig.parse(req.params.id), body));
});
router.put("/conceptos/:id/versiones/:idv", requirePermiso("conceptos.editar"), async (req, res) =>
  res.json(await conceptos.editarVersion(req.usuario!, await vista(req), idBig.parse(req.params.id), idBig.parse(req.params.idv), z.strictObject(versionCampos).parse(req.body)))
);
router.delete("/conceptos/:id/versiones/:idv", requirePermiso("conceptos.eliminar"), async (req, res) => {
  await conceptos.eliminarVersion(req.usuario!, await vista(req), idBig.parse(req.params.id), idBig.parse(req.params.idv));
  res.status(204).end();
});

router.post("/conceptos/:id/sobrescrituras", requirePermiso("conceptos.editar"), async (req, res) => {
  const body = z.strictObject({ vigenteDesde: fecha, ...sobrescrituraCampos }).parse(req.body);
  res.status(201).json(await conceptos.crearSobrescritura(req.usuario!, await vista(req), idBig.parse(req.params.id), body));
});
router.put("/conceptos/:id/sobrescrituras/:ids", requirePermiso("conceptos.editar"), async (req, res) =>
  res.json(await conceptos.editarSobrescritura(req.usuario!, await vista(req), idBig.parse(req.params.id), idBig.parse(req.params.ids), z.strictObject(sobrescrituraCampos).parse(req.body)))
);
router.delete("/conceptos/:id/sobrescrituras/:ids", requirePermiso("conceptos.editar"), async (req, res) => {
  await conceptos.eliminarSobrescritura(req.usuario!, await vista(req), idBig.parse(req.params.id), idBig.parse(req.params.ids));
  res.status(204).end();
});

export default router;
