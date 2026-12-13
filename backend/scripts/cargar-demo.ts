// Datos DEMO de VETRIA. Todo lo que se carga acá es ficticio y va marcado
// es_demo (o cuelga de una empresa/grupo es_demo). Ningún importe, alícuota
// ni escala es real: son números redondos inventados para probar el modelo.
//
// Arma dos cuentas para probar el aislamiento:
//   Grupo A "Estudio Demo" (modelo B): dos empresas de transporte.
//   Grupo B "Comercio Directo Demo" (modelo A): una sola empresa.
// En cada empresa los legajos se numeran desde 1 (mismo número en empresas
// distintas, a propósito).
//
// La carga base no es reentrante (la liquidación demo queda CERRADA y por diseño
// no se puede borrar): si los grupos demo ya existen, solo se completa lo que
// falte (completar-demo.ts). Para empezar de cero: npm run db:reset (migraciones +
// seed) y volver a correr esto.
//
// Uso: npm run demo:cargar

import "dotenv/config";
import { Prisma } from "@prisma/client";
import { crearCliente } from "./cliente-prisma";
import { completarDemo, cuentaDemo, snapshotReciboDemo } from "./completar-demo";
import { createHash } from "node:crypto";

const prisma = crearCliente();
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const dec = (v: string | number) => new Prisma.Decimal(v);

const GRUPO_A = "Estudio Demo (modelo B)";
const GRUPO_B = "Comercio Directo Demo (modelo A)";

async function clonarRolesPlantilla(idempresa: number) {
  const plantillas = await prisma.rol.findMany({
    where: { idempresa: null, deletedAt: null, ambito: "EMPRESA" },
    include: { rolPermisos: { where: { deletedAt: null } } },
  });
  const porNombre = new Map<string, number>();
  for (const p of plantillas) {
    const rol = await prisma.rol.create({
      data: {
        nmrol: p.nmrol,
        idempresa,
        rolPermisos: { create: p.rolPermisos.map((rp) => ({ idpermiso: rp.idpermiso })) },
      },
    });
    porNombre.set(p.nmrol, rol.idrol);
  }
  return porNombre;
}

async function main() {
  const existente = await prisma.empresaGrupo.findFirst({ where: { nmgrupo: { in: [GRUPO_A, GRUPO_B] } } });
  if (existente) {
    console.log("Los datos demo ya están cargados: solo se completa lo que falte.");
    await completarDemo(prisma);
    return;
  }

  const modulos = new Map((await prisma.modulo.findMany()).map((m) => [m.codigo, m.idmodulo]));
  const bases = new Map((await prisma.baseImponible.findMany()).map((b) => [b.codigo, b.idbase]));
  const tipos = new Map((await prisma.tipoNovedad.findMany({ where: { idempresa: null } })).map((t) => [t.codigo, t.idtiponovedad]));
  const plantillas = new Map((await prisma.rol.findMany({ where: { idempresa: null } })).map((r) => [r.nmrol, r.idrol]));
  if (modulos.size === 0 || bases.size === 0) throw new Error("Falta el seed de arranque: correr npm run prisma:seed primero.");

  // -------------------------------------------------------------------------
  // Catálogos demo (ficticios)
  // -------------------------------------------------------------------------
  const osDemo = await prisma.obraSocial.create({ data: { nmobrasocial: "Obra Social DEMO", codigo: "DEMO01", esDemo: true } });
  const sindDemo = await prisma.sindicato.create({ data: { nmsindicato: "Sindicato DEMO de Transporte", sigla: "SDT", esDemo: true } });
  const sindComDemo = await prisma.sindicato.create({ data: { nmsindicato: "Sindicato DEMO de Comercio", sigla: "SDC", esDemo: true } });
  const bancoDemo = await prisma.banco.create({ data: { nmbanco: "Banco DEMO", codigo: "999", esDemo: true } });

  // -------------------------------------------------------------------------
  // Parámetros legales demo (claves con prefijo demo., valores inventados)
  // -------------------------------------------------------------------------
  await prisma.parametroLegal.createMany({
    data: [
      { clave: "demo.alicuota_aporte_a", descripcion: "Aporte personal ficticio A (DEMO)", tipoValor: "PORCENTAJE", valorNumerico: dec("0.050000"), vigenteDesde: D("2026-01-01"), vigenteHasta: D("2026-06-30"), esDemo: true },
      { clave: "demo.alicuota_aporte_a", descripcion: "Aporte personal ficticio A (DEMO)", tipoValor: "PORCENTAJE", valorNumerico: dec("0.060000"), vigenteDesde: D("2026-07-01"), esDemo: true },
      { clave: "demo.alicuota_contribucion_a", descripcion: "Contribución patronal ficticia A (DEMO)", tipoValor: "PORCENTAJE", valorNumerico: dec("0.100000"), vigenteDesde: D("2026-01-01"), esDemo: true },
      { clave: "demo.tope_base_a", descripcion: "Tope de base ficticio (DEMO)", tipoValor: "IMPORTE", valorNumerico: dec("5000000"), vigenteDesde: D("2026-01-01"), esDemo: true },
    ],
  });

  // -------------------------------------------------------------------------
  // Convenios demo con categorías y escalas (dos tramos de vigencia)
  // -------------------------------------------------------------------------
  const convTransporte = await prisma.convenio.create({
    data: { codigo: "DEMO-UTA", nmconvenio: "Convenio DEMO transporte urbano (valores ficticios)", rubro: "Transporte", idsindicato: sindDemo.idsindicato, esDemo: true },
  });
  const convComercio = await prisma.convenio.create({
    data: { codigo: "DEMO-COM", nmconvenio: "Convenio DEMO comercio (valores ficticios)", rubro: "Comercio", idsindicato: sindComDemo.idsindicato, esDemo: true },
  });

  const categorias: Record<string, number> = {};
  for (const [conv, codigo, nombre, basico1, basico2] of [
    [convTransporte.idconvenio, "CHOFER", "Conductor DEMO", "1000000", "1100000"],
    [convTransporte.idconvenio, "MECANICO", "Mecánico DEMO", "900000", "990000"],
    [convComercio.idconvenio, "VENDEDOR_A", "Vendedor A DEMO", "800000", "880000"],
  ] as const) {
    const cat = await prisma.convenioCategoria.create({ data: { idconvenio: conv, codigo, nmcategoria: nombre } });
    categorias[codigo] = cat.idcategoria;
    await prisma.convenioEscala.create({
      data: {
        idcategoria: cat.idcategoria, vigenteDesde: D("2026-01-01"), vigenteHasta: D("2026-08-31"), basico: dec(basico1), origen: "Acuerdo DEMO 1", esDemo: true,
        valores: { create: [{ clave: "valor_viatico", descripcion: "Viático diario DEMO", tipoValor: "IMPORTE", valor: dec("5000") }] },
      },
    });
    await prisma.convenioEscala.create({
      data: {
        idcategoria: cat.idcategoria, vigenteDesde: D("2026-09-01"), basico: dec(basico2), origen: "Acuerdo DEMO 2", esDemo: true,
        valores: { create: [{ clave: "valor_viatico", descripcion: "Viático diario DEMO", tipoValor: "IMPORTE", valor: dec("5500") }] },
      },
    });
  }

  // -------------------------------------------------------------------------
  // Conceptos demo (las fórmulas son ilustrativas: la sintaxis real la define S3)
  // -------------------------------------------------------------------------
  type Def = { alcance: "SISTEMA" | "CONVENIO"; idconvenio?: number; codigo: string; nombre: string; tipo: "REMUNERATIVO" | "NO_REMUNERATIVO" | "APORTE" | "CONTRIBUCION" | "DESCUENTO"; formula: string; condicion?: string; orden: number; bases: string[]; imprime?: boolean; depende?: string[] };
  const defs: Def[] = [
    { alcance: "CONVENIO", idconvenio: convTransporte.idconvenio, codigo: "0010", nombre: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala", orden: 10, bases: ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"] },
    { alcance: "CONVENIO", idconvenio: convTransporte.idconvenio, codigo: "0020", nombre: "Antigüedad", tipo: "REMUNERATIVO", formula: "c0010 * param.porcentaje_antiguedad * anios_antiguedad", orden: 20, bases: ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"], depende: ["0010"] },
    { alcance: "CONVENIO", idconvenio: convTransporte.idconvenio, codigo: "0030", nombre: "Presentismo", tipo: "REMUNERATIVO", formula: "(c0010 + c0020) * param.porcentaje_presentismo", condicion: "ausencias_injustificadas == 0", orden: 30, bases: ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"], depende: ["0010", "0020"] },
    { alcance: "CONVENIO", idconvenio: convTransporte.idconvenio, codigo: "0100", nombre: "Viáticos (no remunerativo)", tipo: "NO_REMUNERATIVO", formula: "escala.valor_viatico * dias_trabajados", orden: 100, bases: [] },
    { alcance: "SISTEMA", codigo: "5010", nombre: "Aporte DEMO A", tipo: "APORTE", formula: "tope(base.JUBILACION, legal.demo.tope_base_a) * legal.demo.alicuota_aporte_a", orden: 500, bases: [] },
    { alcance: "SISTEMA", codigo: "5900", nombre: "Adelantos", tipo: "DESCUENTO", formula: "adelantos", orden: 590, bases: [] },
    { alcance: "SISTEMA", codigo: "9010", nombre: "Contribución DEMO A", tipo: "CONTRIBUCION", formula: "base.CONTRIBUCIONES * legal.demo.alicuota_contribucion_a", orden: 900, bases: [], imprime: false },
  ];
  const conceptos: Record<string, { idconcepto: bigint; idconceptoversion: bigint; def: Def }> = {};
  for (const d of defs) {
    const c = await prisma.concepto.create({
      data: { alcance: d.alcance, idconvenio: d.idconvenio ?? null, codigo: d.codigo, nmconcepto: d.nombre, esDemo: true },
    });
    const v = await prisma.conceptoVersion.create({
      data: {
        idconcepto: c.idconcepto, vigenteDesde: D("2026-01-01"), descripcion: d.nombre, tipo: d.tipo, formula: d.formula,
        condicion: d.condicion ?? null, ordenCalculo: d.orden, imprimeRecibo: d.imprime ?? true,
        bases: { create: d.bases.map((b) => ({ idbase: bases.get(b)! })) },
      },
    });
    conceptos[d.codigo] = { idconcepto: c.idconcepto, idconceptoversion: v.idconceptoversion, def: d };
  }
  for (const d of defs) {
    for (const dep of d.depende ?? []) {
      await prisma.conceptoVersionDependencia.create({
        data: { idconceptoversion: conceptos[d.codigo].idconceptoversion, idconceptodepende: conceptos[dep].idconcepto },
      });
    }
  }
  // Conceptos de sistema que aplica el convenio de transporte, con parámetros del convenio.
  for (const codigo of ["0020", "0030"]) {
    await prisma.convenioConcepto.create({
      data: {
        idconvenio: convTransporte.idconvenio, idconcepto: conceptos[codigo].idconcepto, vigenteDesde: D("2026-01-01"), esDemo: true,
        parametros: {
          create: codigo === "0020"
            ? [{ clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: dec("0.010000") }]
            : [{ clave: "porcentaje_presentismo", tipoValor: "PORCENTAJE", valorNumerico: dec("0.080000") }],
        },
      },
    });
  }
  for (const codigo of ["5010", "5900", "9010"]) {
    await prisma.convenioConcepto.create({
      data: { idconvenio: convTransporte.idconvenio, idconcepto: conceptos[codigo].idconcepto, vigenteDesde: D("2026-01-01"), esDemo: true },
    });
  }

  // -------------------------------------------------------------------------
  // Grupos, empresas, roles clonados, módulos y usuarios demo
  // -------------------------------------------------------------------------
  const grupoA = await prisma.empresaGrupo.create({ data: { nmgrupo: GRUPO_A, esDemo: true } });
  const grupoB = await prisma.empresaGrupo.create({ data: { nmgrupo: GRUPO_B, esDemo: true } });

  const empNorte = await prisma.empresa.create({ data: { idgrupo: grupoA.idgrupo, nmempresa: "Transporte Norte DEMO", razonSocial: "Transporte Norte DEMO S.A.", cuit: "30000000017", idcondicioniva: 1, idpais: 1n, idprovincia: 6n, esDemo: true } });
  const empSur = await prisma.empresa.create({ data: { idgrupo: grupoA.idgrupo, nmempresa: "Transporte Sur DEMO", razonSocial: "Transporte Sur DEMO S.R.L.", cuit: "30000000025", idcondicioniva: 1, idpais: 1n, idprovincia: 6n, esDemo: true } });
  const empCom = await prisma.empresa.create({ data: { idgrupo: grupoB.idgrupo, nmempresa: "Comercio DEMO", razonSocial: "Comercio DEMO S.A.", cuit: "30000000033", idcondicioniva: 1, idpais: 1n, idprovincia: 21n, esDemo: true } });

  const rolesNorte = await clonarRolesPlantilla(empNorte.idempresa);
  await clonarRolesPlantilla(empSur.idempresa);
  const rolesCom = await clonarRolesPlantilla(empCom.idempresa);

  await prisma.moduloActivo.createMany({
    data: [
      ...["LIQUIDACION", "IMPORTACION", "PRESENTISMO", "REPORTES"].map((c) => ({ idmodulo: modulos.get(c)!, idgrupo: grupoA.idgrupo })),
      // Override por empresa: Transporte Sur no usa importación.
      { idmodulo: modulos.get("IMPORTACION")!, idempresa: empSur.idempresa, activo: false },
      ...["LIQUIDACION", "LEGAJOS", "PRESENTISMO"].map((c) => ({ idmodulo: modulos.get(c)!, idgrupo: grupoB.idgrupo })),
    ],
  });

  const uAdminVetria = await prisma.usuario.create({ data: { nmusuario: "admin.estudio", nombreCompleto: "Admin Estudio DEMO", email: "admin.estudio@vetria-demo.invalid", esDemo: true } });
  const uLiqNorte = await prisma.usuario.create({ data: { nmusuario: "liquidador.norte", nombreCompleto: "Liquidador Norte DEMO", email: "liquidador.norte@vetria-demo.invalid", esDemo: true } });
  const uAdminCom = await prisma.usuario.create({ data: { nmusuario: "admin.comercio", nombreCompleto: "Admin Comercio DEMO", email: "admin.comercio@vetria-demo.invalid", esDemo: true } });
  // Admin de holding: todas las empresas del grupo A (rol plantilla).
  await prisma.usuarioGrupo.create({ data: { idusuario: uAdminVetria.idusuario, idgrupo: grupoA.idgrupo, idrol: plantillas.get("Administrador de empresa")! } });
  // Liquidador solo de Norte, con un DENY puntual (no ve datos bancarios).
  await prisma.usuarioEmpresa.create({ data: { idusuario: uLiqNorte.idusuario, idempresa: empNorte.idempresa, idrol: rolesNorte.get("Liquidador")! } });
  await prisma.usuarioEmpresaPermiso.create({ data: { idusuario: uLiqNorte.idusuario, idempresa: empNorte.idempresa, idpermiso: 44, tipo: "DENY" } });
  await prisma.usuarioEmpresa.create({ data: { idusuario: uAdminCom.idusuario, idempresa: empCom.idempresa, idrol: rolesCom.get("Administrador de empresa")! } });

  // -------------------------------------------------------------------------
  // Estructura y legajos por empresa (nrolegajo 1..3 en cada una)
  // -------------------------------------------------------------------------
  const nombres = [
    ["Pérez", "Juan"], ["Gómez", "Ana"], ["Díaz", "Luis"],
  ];
  const legajosPorEmpresa = new Map<number, bigint[]>();
  for (const [emp, convenio, catCodigo, prefCuil] of [
    [empNorte, convTransporte, "CHOFER", "2000000001"],
    [empSur, convTransporte, "MECANICO", "2000000002"],
    [empCom, convComercio, "VENDEDOR_A", "2000000003"],
  ] as const) {
    const est = await prisma.establecimiento.create({ data: { idempresa: emp.idempresa, nmestablecimiento: `Casa central ${emp.nmempresa}`, codigo: "01" } });
    const cc = await prisma.centroCosto.create({ data: { idempresa: emp.idempresa, codigo: "ADM", nmcentrocosto: "Administración" } });
    const cc2 = await prisma.centroCosto.create({ data: { idempresa: emp.idempresa, codigo: "OPE", nmcentrocosto: "Operaciones" } });
    const puesto = await prisma.puesto.create({ data: { idempresa: emp.idempresa, nmpuesto: catCodigo === "VENDEDOR_A" ? "Vendedor" : "Operario" } });
    const ids: bigint[] = [];
    for (let i = 0; i < nombres.length; i++) {
      const [apellido, nombre] = nombres[i];
      const persona = await prisma.persona.create({
        data: {
          idempresa: emp.idempresa, apellido: `${apellido} DEMO`, nombre, nroDocumento: `9${prefCuil.slice(-1)}00000${i}`,
          cuil: `${prefCuil}${i}`, fechaNacimiento: D(`198${i}-05-10`), idestadocivil: 1, idnacionalidad: 1n, idpais: 1n,
        },
      });
      const legajo = await prisma.legajo.create({
        data: { idempresa: emp.idempresa, idpersona: persona.idpersona, nrolegajo: i + 1, fechaIngreso: D(`201${i + 5}-03-01`) },
      });
      ids.push(legajo.idlegajo);
      // Historial: el primer legajo cambia de centro de costo en septiembre.
      if (i === 0) {
        await prisma.legajoCondicion.create({
          data: { idlegajo: legajo.idlegajo, idempresa: emp.idempresa, vigenteDesde: D("2026-01-01"), vigenteHasta: D("2026-08-31"), idconvenio: convenio.idconvenio, idcategoria: categorias[catCodigo], idpuesto: puesto.idpuesto, idestablecimiento: est.idestablecimiento, idcentrocosto: cc.idcentrocosto, idobrasocial: osDemo.idobrasocial, idsindicato: convenio.idsindicato, afiliadoSindical: true, horasSemanales: dec("48") },
        });
        await prisma.legajoCondicion.create({
          data: { idlegajo: legajo.idlegajo, idempresa: emp.idempresa, vigenteDesde: D("2026-09-01"), idconvenio: convenio.idconvenio, idcategoria: categorias[catCodigo], idpuesto: puesto.idpuesto, idestablecimiento: est.idestablecimiento, idcentrocosto: cc2.idcentrocosto, idobrasocial: osDemo.idobrasocial, idsindicato: convenio.idsindicato, afiliadoSindical: true, horasSemanales: dec("48"), motivoCambio: "Pase a Operaciones (DEMO)" },
        });
      } else {
        await prisma.legajoCondicion.create({
          data: { idlegajo: legajo.idlegajo, idempresa: emp.idempresa, vigenteDesde: D("2026-01-01"), idconvenio: convenio.idconvenio, idcategoria: categorias[catCodigo], idpuesto: puesto.idpuesto, idestablecimiento: est.idestablecimiento, idcentrocosto: cc2.idcentrocosto, idobrasocial: osDemo.idobrasocial, horasSemanales: dec("48") },
        });
      }
      await prisma.legajoCuentaBancaria.create({
        data: { idlegajo: legajo.idlegajo, idbanco: bancoDemo.idbanco, ...cuentaDemo(legajo.idlegajo), vigenteDesde: D("2026-01-01") },
      });
    }
    await prisma.legajoFamiliar.create({
      data: { idlegajo: ids[0], parentesco: "HIJO", apellido: `${nombres[0][0]} DEMO`, nombre: "Hijo", fechaNacimiento: D("2018-01-01"), aCargo: true, aCargoDesde: D("2018-01-01") },
    });
    legajosPorEmpresa.set(emp.idempresa, ids);
  }

  // -------------------------------------------------------------------------
  // Períodos, mapeo de importación y novedades (octubre 2026)
  // -------------------------------------------------------------------------
  const periodos = new Map<number, bigint>();
  for (const emp of [empNorte, empSur, empCom]) {
    const p = await prisma.periodo.create({ data: { idempresa: emp.idempresa, anio: 2026, mes: 10, fechaDesde: D("2026-10-01"), fechaHasta: D("2026-10-31") } });
    periodos.set(emp.idempresa, p.idperiodo);
  }
  const mapeo = await prisma.importacionMapeo.create({
    data: {
      idempresa: empNorte.idempresa, nmmapeo: "Planilla mensual Norte (DEMO)", formato: "XLSX", hoja: "Novedades", filaEncabezado: 1,
      mapeo: { Legajo: "nrolegajo", "Días trab.": { tipo: "DIAS_TRABAJADOS", campo: "cantidad" }, "Hs 50%": { tipo: "HS_EXTRA_50", campo: "cantidad" }, Faltas: { tipo: "AUSENCIA_INJUSTIFICADA", campo: "cantidad" }, Adelanto: { tipo: "ADELANTO", campo: "importe" } },
    },
  });
  const imp = await prisma.importacion.create({
    data: { idempresa: empNorte.idempresa, idperiodo: periodos.get(empNorte.idempresa)!, idimportacionmapeo: mapeo.idimportacionmapeo, nmarchivo: "novedades-oct-2026-DEMO.xlsx", estado: "CONFIRMADA", filasTotal: 4, filasOk: 3, filasError: 1, idusuario: uLiqNorte.idusuario, confirmadaAt: new Date() },
  });
  await prisma.importacionError.create({
    data: { idimportacion: imp.idimportacion, fila: 5, columna: "Legajo", codigo: "LEGAJO_INEXISTENTE", mensaje: "El legajo 99 no existe en la empresa", valor: "99" },
  });

  const [l1, l2, l3] = legajosPorEmpresa.get(empNorte.idempresa)!;
  const pNorte = periodos.get(empNorte.idempresa)!;
  const nov = (idlegajo: bigint, tipo: string, valor: { cantidad?: string; importe?: string }) => ({
    idempresa: empNorte.idempresa, idperiodo: pNorte, idlegajo, idtiponovedad: tipos.get(tipo)!,
    cantidad: valor.cantidad ? dec(valor.cantidad) : null, importe: valor.importe ? dec(valor.importe) : null,
    estado: "APROBADA" as const, aprobadaAt: new Date(), idusuarioCarga: uLiqNorte.idusuario, idusuarioAprueba: uLiqNorte.idusuario, idimportacion: imp.idimportacion,
  });
  await prisma.novedad.createMany({
    data: [
      nov(l1, "DIAS_TRABAJADOS", { cantidad: "22" }),
      nov(l2, "DIAS_TRABAJADOS", { cantidad: "20" }),
      nov(l2, "AUSENCIA_INJUSTIFICADA", { cantidad: "1" }),
      nov(l3, "DIAS_TRABAJADOS", { cantidad: "22" }),
      nov(l3, "ADELANTO", { importe: "50000" }),
    ],
  });
  // Novedad observada en Sur (pendiente de revisión).
  const [s1] = legajosPorEmpresa.get(empSur.idempresa)!;
  await prisma.novedad.create({
    data: { idempresa: empSur.idempresa, idperiodo: periodos.get(empSur.idempresa)!, idlegajo: s1, idtiponovedad: tipos.get("HS_EXTRA_50")!, cantidad: dec("30"), estado: "OBSERVADA", observacion: "Cantidad fuera de rango habitual (DEMO)", idusuarioCarga: uAdminVetria.idusuario },
  });

  // -------------------------------------------------------------------------
  // Liquidación ORDINARIA demo de Norte, cerrada, con trazabilidad completa.
  // Los importes se calculan acá a mano solo para tener datos coherentes; el
  // motor real es S3.
  // -------------------------------------------------------------------------
  const fechaReglas = D("2026-10-31");
  const basicoChofer = dec("1100000"); // escala DEMO vigente desde 2026-09-01
  const viatico = dec("5500");
  const pctAnt = dec("0.01");
  const pctPres = dec("0.08");
  const alicAporte = dec("0.06"); // demo.alicuota_aporte_a vigente desde 2026-07-01
  const alicContrib = dec("0.10");
  const tope = dec("5000000");
  const r2 = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const reglasSnapshot = {
    fechaReglas: "2026-10-31",
    conceptos: Object.values(conceptos).map((c) => ({ codigo: c.def.codigo, idconceptoversion: c.idconceptoversion.toString(), tipo: c.def.tipo, formula: c.def.formula, condicion: c.def.condicion ?? null, bases: c.def.bases })),
    parametrosLegales: { "demo.alicuota_aporte_a": "0.060000", "demo.alicuota_contribucion_a": "0.100000", "demo.tope_base_a": "5000000.000000" },
    parametrosConvenio: { porcentaje_antiguedad: "0.010000", porcentaje_presentismo: "0.080000" },
    escalas: { CHOFER: { basico: "1100000.00", valor_viatico: "5500.0000" } },
  };
  const hashReglas = createHash("sha256").update(JSON.stringify(reglasSnapshot)).digest("hex");

  const liq = await prisma.liquidacion.create({
    data: {
      idempresa: empNorte.idempresa, idperiodo: pNorte, tipo: "ORDINARIA", nro: 1, descripcion: "Mensual octubre 2026 (DEMO)",
      fechaPago: D("2026-11-05"), fechaReglas, versionMotor: "demo-manual", hashReglas, reglasSnapshot, idusuarioCrea: uLiqNorte.idusuario, calculadaAt: new Date(),
    },
  });

  const novedadesNorte = await prisma.novedad.findMany({ where: { idperiodo: pNorte, estado: "APROBADA" }, include: { tipoNovedad: true } });
  let numeroRecibo = 1;
  const llIds: bigint[] = [];
  for (const idlegajo of [l1, l2, l3]) {
    const legajo = await prisma.legajo.findUniqueOrThrow({ where: { idlegajo }, include: { persona: true } });
    const condicion = await prisma.legajoCondicion.findFirstOrThrow({
      where: { idlegajo, deletedAt: null, vigenteDesde: { lte: fechaReglas }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fechaReglas } }] },
      include: { categoria: true, convenio: true, centroCosto: true },
    });
    const mias = novedadesNorte.filter((n) => n.idlegajo === idlegajo);
    const valor = (clave: string) => mias.filter((n) => n.tipoNovedad.claveRegla === clave).reduce((a, n) => a.plus(n.cantidad ?? n.importe ?? 0), dec(0));
    const anios = 2026 - legajo.fechaIngreso.getUTCFullYear() - (legajo.fechaIngreso.getUTCMonth() > 9 ? 1 : 0);
    const dias = valor("dias_trabajados");
    const faltas = valor("ausencias_injustificadas");
    const adelantos = valor("adelantos");

    const c0010 = basicoChofer;
    const c0020 = r2(c0010.times(pctAnt).times(anios));
    const c0030 = faltas.isZero() ? r2(c0010.plus(c0020).times(pctPres)) : dec(0);
    const c0100 = r2(viatico.times(dias));
    const baseRem = c0010.plus(c0020).plus(c0030);
    const c5010 = r2(Prisma.Decimal.min(baseRem, tope).times(alicAporte));
    const c9010 = r2(baseRem.times(alicContrib));
    const totalRem = baseRem;
    const totalNoRem = c0100;
    const totalDesc = c5010.plus(adelantos);
    const neto = totalRem.plus(totalNoRem).minus(totalDesc);

    const items = [
      { cod: "0010", importe: c0010, cantidad: null, entradas: { basico_escala: c0010.toFixed(2) } },
      { cod: "0020", importe: c0020, cantidad: dec(anios), entradas: { c0010: c0010.toFixed(2), "param.porcentaje_antiguedad": "0.010000", anios_antiguedad: String(anios) } },
      ...(c0030.isZero() ? [] : [{ cod: "0030", importe: c0030, cantidad: null, entradas: { c0010: c0010.toFixed(2), c0020: c0020.toFixed(2), "param.porcentaje_presentismo": "0.080000", ausencias_injustificadas: faltas.toString() } }]),
      { cod: "0100", importe: c0100, cantidad: dias, entradas: { "escala.valor_viatico": "5500.0000", dias_trabajados: dias.toString() } },
      { cod: "5010", importe: c5010, cantidad: null, entradas: { "base.JUBILACION": baseRem.toFixed(2), "legal.demo.tope_base_a": "5000000", "legal.demo.alicuota_aporte_a": "0.060000" } },
      ...(adelantos.isZero() ? [] : [{ cod: "5900", importe: adelantos, cantidad: null, entradas: { adelantos: adelantos.toFixed(2) } }]),
      { cod: "9010", importe: c9010, cantidad: null, entradas: { "base.CONTRIBUCIONES": baseRem.toFixed(2), "legal.demo.alicuota_contribucion_a": "0.100000" } },
    ];

    const ll = await prisma.liquidacionLegajo.create({
      data: {
        idliquidacion: liq.idliquidacion, idempresa: empNorte.idempresa, idlegajo,
        nrolegajo: legajo.nrolegajo, apellidoNombre: `${legajo.persona.apellido}, ${legajo.persona.nombre}`, cuil: legajo.persona.cuil,
        idlegajocondicion: condicion.idlegajocondicion,
        condicionesSnapshot: JSON.parse(JSON.stringify(condicion, (_k, v) => (typeof v === "bigint" ? v.toString() : v))),
        datosReciboSnapshot: await snapshotReciboDemo(prisma, idlegajo, pNorte, liq.fechaPago, fechaReglas),
        entradas: { anios_antiguedad: anios, dias_trabajados: dias.toString(), ausencias_injustificadas: faltas.toString(), adelantos: adelantos.toFixed(2) },
        totalRemunerativo: totalRem, totalNoRemunerativo: totalNoRem, totalDescuentos: totalDesc, neto, totalContribuciones: c9010,
        items: {
          create: items.map((it, idx) => {
            const c = conceptos[it.cod];
            return {
              idconcepto: c.idconcepto, idconceptoversion: c.idconceptoversion, codigo: c.def.codigo, descripcion: c.def.nombre, tipo: c.def.tipo,
              imprimeRecibo: c.def.imprime ?? true, orden: idx + 1, cantidad: it.cantidad, importe: it.importe, importeSinRedondeo: it.importe,
              formula: c.def.formula, entradas: it.entradas, bases: c.def.bases.map((b) => ({ base: b, signo: 1 })),
            };
          }),
        },
        bases: {
          create: ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"].map((b) => ({ idbase: bases.get(b)!, codigoBase: b, importe: baseRem })),
        },
      },
    });
    llIds.push(ll.idliquidacionlegajo);

    if (idlegajo === l1) {
      await prisma.casoReferencia.create({
        data: {
          idconvenio: convTransporte.idconvenio, nmcaso: "DEMO: conductor sin ausencias, octubre 2026", origen: "DEMO", esDemo: true,
          periodoAnio: 2026, periodoMes: 10, fechaReglas,
          entrada: { legajo: { fechaIngreso: legajo.fechaIngreso.toISOString().slice(0, 10), categoria: "CHOFER" }, novedades: [{ tipo: "DIAS_TRABAJADOS", cantidad: dias.toString() }] },
          reglas: reglasSnapshot, netoEsperado: neto,
          itemsEsperados: items.map((it) => ({ codigo: it.cod, importe: it.importe.toFixed(2) })),
        },
      });
    }
  }

  // Cierre: como en el flujo real, primero se cierra el período (las novedades ya están todas aprobadas)
  // y recién después la liquidación, con la versión de reglas ya congelada. Luego recibos.
  await prisma.periodo.update({ where: { idperiodo: pNorte }, data: { estado: "CERRADO", cerradoAt: new Date(), idusuarioCierra: uLiqNorte.idusuario } });
  await prisma.registroActividad.create({
    data: { idempresa: empNorte.idempresa, idusuarioActor: uLiqNorte.idusuario, actorNombre: uLiqNorte.nombreCompleto, actorEmail: uLiqNorte.email, accion: "CIERRE", modulo: "Periodos", idRegistro: pNorte, entidadNombre: "Octubre 2026" },
  });
  await prisma.liquidacion.update({
    where: { idliquidacion: liq.idliquidacion },
    data: { estado: "CERRADA", cerradaAt: new Date(), idusuarioCierra: uLiqNorte.idusuario },
  });
  for (const idll of llIds) {
    await prisma.recibo.create({
      data: { idliquidacionlegajo: idll, idempresa: empNorte.idempresa, numero: numeroRecibo++, storageBucket: "recibos", storagePath: `demo/${empNorte.idempresa}/2026-10/${idll}.pdf` },
    });
  }

  // Un par de registros de auditoría de ejemplo (incluye una consulta sensible).
  await prisma.registroActividad.createMany({
    data: [
      { idempresa: empNorte.idempresa, idusuarioActor: uLiqNorte.idusuario, actorNombre: uLiqNorte.nombreCompleto, actorEmail: uLiqNorte.email, accion: "CIERRE", modulo: "Liquidaciones", idRegistro: liq.idliquidacion, entidadNombre: "Mensual octubre 2026 (DEMO)" },
      { idempresa: empNorte.idempresa, idusuarioActor: uAdminVetria.idusuario, actorNombre: uAdminVetria.nombreCompleto, actorEmail: uAdminVetria.email, accion: "CONSULTA_SENSIBLE", modulo: "DatosBancarios", idRegistro: l1, entidadNombre: "Legajo 1", cambios: { que: "ver_cbu" } },
    ],
  });

  await completarDemo(prisma);

  console.log("Datos demo cargados:");
  console.log(`  Grupo A (modelo B) #${grupoA.idgrupo}: ${empNorte.nmempresa} #${empNorte.idempresa}, ${empSur.nmempresa} #${empSur.idempresa}`);
  console.log(`  Grupo B (modelo A) #${grupoB.idgrupo}: ${empCom.nmempresa} #${empCom.idempresa}`);
  console.log(`  Convenios DEMO-UTA y DEMO-COM, ${defs.length} conceptos, liquidación cerrada #${liq.idliquidacion} con ${llIds.length} recibos`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
