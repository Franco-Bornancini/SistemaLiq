import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { Decimal } from "decimal.js";
import { BASES_CATALOGO } from "../motor/variables";
import { CODIGOS_SISTEMA_EJEMPLO, modeloEjemploComercio } from "../convenios-excel/ejemploComercio";
import { CONCEPTOS as CONCEPTOS_COMERCIO, TOPES_245 } from "../../scripts/cargar-convenio-comercio";
import { CONCEPTOS as CONCEPTOS_SISTEMA, PARAMETROS_LEGALES } from "../../scripts/cargar-sistema-legal";
import { canonizar, escribirPlanilla } from "../convenios-excel/escribir";
import { HOJAS, type ModeloConvenio, type TipoValorLegal } from "../convenios-excel/formato";
import { leerPlanillaConvenio } from "../convenios-excel/leer";
import {
  huellaDelPlan, modeloDesdeEstado, planificarImportacion, resumirPlan,
  type EstadoCatalogo, type EstadoConvenio, type Operacion,
} from "../convenios-excel/planificar";
import { validarModelo } from "../convenios-excel/validar";

// Las pruebas no usan la base: el catálogo es un estado en memoria y `aplicar` reproduce lo que hacen los servicios
// (incluido cerrar el tramo anterior al crear uno nuevo).

// Los conceptos de sistema (6xxx) los carga cargar-sistema-legal.ts: el ejemplo los aplica al convenio, así que tienen que existir.
const contexto = { codigosSistema: new Set<string>(CODIGOS_SISTEMA_EJEMPLO), basesExistentes: new Set(BASES_CATALOGO), clavesLegalesExistentes: new Set<string>() };
const vacio = (): EstadoCatalogo => ({ sindicatos: new Map(), sistema: new Set(CODIGOS_SISTEMA_EJEMPLO), parametrosLegales: new Map(), convenio: null });
const clon = <T>(x: T): T => structuredClone(x);

const diaAntes = (s: string) => new Date(new Date(`${s}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
function cerrarPrevios<T extends { desde: string; hasta: string | null }>(tramos: T[], desde: string) {
  for (const t of tramos) if (t.desde < desde && (t.hasta === null || t.hasta >= desde)) t.hasta = diaAntes(desde);
}

function aplicar(e: EstadoCatalogo, ops: Operacion[]) {
  for (const op of ops) {
    const c = e.convenio!;
    switch (op.tipo) {
      case "sindicato.crear": e.sindicatos.set(op.datos.codigo.toLowerCase(), clon(op.datos)); break;
      case "convenio.crear": e.convenio = { id: 1, datos: clon(op.datos), categorias: [], escalas: [], conceptos: [], aplicaciones: [] }; break;
      case "convenio.asignarSindicato": c.datos.sindicato = op.sindicato; break;
      case "categoria.crear": c.categorias.push(clon(op.datos)); break;
      case "escala.crear": cerrarPrevios(c.escalas.filter((x) => x.categoria === op.datos.categoria), op.datos.desde); c.escalas.push(clon(op.datos)); break;
      case "concepto.crear": c.conceptos.push({ codigo: op.codigo, nombre: op.nombre, activo: op.activo, versiones: [clon(op.version)] }); break;
      case "concepto.editar": { const x = c.conceptos.find((k) => k.codigo === op.codigo)!; x.nombre = op.nombre; x.activo = op.activo; break; }
      case "version.crear": { const x = c.conceptos.find((k) => k.codigo === op.concepto)!; cerrarPrevios(x.versiones, op.version.desde); x.versiones.push(clon(op.version)); break; }
      case "version.editar": { const x = c.conceptos.find((k) => k.codigo === op.concepto)!; x.versiones = x.versiones.map((v) => (v.desde === op.version.desde ? clon(op.version) : v)); break; }
      case "aplicacion.crear": cerrarPrevios(c.aplicaciones.filter((x) => x.concepto === op.datos.concepto), op.datos.desde); c.aplicaciones.push(clon(op.datos)); break;
      case "aplicacion.editar": c.aplicaciones = c.aplicaciones.map((a) => (a.concepto === op.datos.concepto && a.desde === op.datos.desde ? clon(op.datos) : a)); break;
      case "legal.crear": {
        const lista = e.parametrosLegales.get(op.datos.clave) ?? [];
        cerrarPrevios(lista, op.datos.desde);
        lista.push(clon(op.datos));
        e.parametrosLegales.set(op.datos.clave, lista);
        break;
      }
    }
  }
}

const sinOrigenPlan = (m: ModeloConvenio) => canonizar(m);
const leerOk = async (buf: Buffer, nombre = "convenio.xlsx") => {
  const r = await leerPlanillaConvenio(buf, nombre);
  return r;
};

/** Reescribe una planilla ya generada: `cambio` recibe el libro para tocar celdas. */
async function editarLibro(buf: Buffer, cambio: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  cambio(wb);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
const columnaDe = (ws: ExcelJS.Worksheet, nombre: string) => {
  for (let i = 1; i <= ws.columnCount; i++) if (String(ws.getRow(1).getCell(i).value) === nombre) return i;
  throw new Error(`sin columna ${nombre}`);
};
const celda = (wb: ExcelJS.Workbook, hoja: string, fila: number, columna: string) => {
  const ws = wb.getWorksheet(hoja)!;
  return ws.getRow(fila).getCell(columnaDe(ws, columna));
};

async function planDe(buf: Buffer, estado: EstadoCatalogo) {
  const l = await leerOk(buf);
  expect(l.errores).toEqual([]);
  const v = validarModelo(l.modelo!, contexto);
  expect(v.errores).toEqual([]);
  return planificarImportacion(l.modelo!, estado);
}

describe("plantilla", () => {
  it("la plantilla vacía trae todas las hojas, el formato en el Léame y desplegables", async () => {
    const buf = await escribirPlanilla(null);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Léame", ...Object.values(HOJAS).map((h) => h.nombre)]);
    expect(wb.getWorksheet("Léame")!.getCell("B3").value).toBe("VETRIA-CONVENIO");
    expect(wb.getWorksheet("Léame")!.getCell("B4").value).toBe(1);
    const tipo = celda(wb, "Conceptos", 2, "tipo");
    expect(tipo.dataValidation?.type).toBe("list");
    expect(tipo.dataValidation?.formulae?.[0]).toContain("NO_REMUNERATIVO");
    expect(celda(wb, "Escalas", 2, "categoria").dataValidation?.formulae?.[0]).toContain("Categorias!");
    expect(celda(wb, "Escalas", 2, "vigente_desde").dataValidation?.type).toBe("date");
    // Los encabezados de cada hoja son exactamente los del formato.
    for (const h of Object.values(HOJAS)) {
      const fila = wb.getWorksheet(h.nombre)!.getRow(1);
      expect(h.columnas.map((c, i) => String(fila.getCell(i + 1).value))).toEqual(h.columnas.map((c) => c.nombre));
    }
  });

  it("una plantilla vacía se lee sin romper y pide los datos del convenio", async () => {
    const r = await leerOk(await escribirPlanilla(null));
    expect(r.modelo).toBeNull();
    expect(r.errores.map((e) => e.codigo)).toEqual(["CAMPO_OBLIGATORIO"]);
    expect(r.errores[0].hoja).toBe("Convenio");
  });
});

describe("ida y vuelta", () => {
  it("el ejemplo de Comercio escrito y leído da el mismo modelo, sin errores ni pérdida", async () => {
    const original = modeloEjemploComercio();
    const l = await leerOk(await escribirPlanilla(original));
    expect(l.errores).toEqual([]);
    expect(sinOrigenPlan(l.modelo!)).toEqual(sinOrigenPlan(original));
    expect(validarModelo(l.modelo!, contexto).errores).toEqual([]);
  });

  it("reconstruye el catálogo de Comercio desde su planilla y exportarlo devuelve lo mismo", async () => {
    const original = modeloEjemploComercio();
    const buf = await escribirPlanilla(original);
    const estado = vacio();

    const plan = await planDe(buf, estado);
    const r = resumirPlan(plan.items);
    // 1 sindicato + 1 convenio + 21 categorías + 21 escalas + conceptos del convenio + aplicaciones (del convenio y de sistema) + parámetros legales
    const esperados = 2 + 21 + 21 + CONCEPTOS_COMERCIO.length + (CONCEPTOS_COMERCIO.length + CONCEPTOS_SISTEMA.length) + PARAMETROS_LEGALES.length + TOPES_245.length;
    expect(r).toEqual({ crear: esperados, corregir: 0, igual: 0, difiere: 0 });
    aplicar(estado, plan.items.flatMap((i) => (i.operacion ? [i.operacion] : [])));

    // El catálogo reconstruido es el de la planilla...
    expect(sinOrigenPlan(modeloDesdeEstado(estado, { legales: "todos" })!)).toEqual(sinOrigenPlan(original));
    // Por omisión solo se exportan los parámetros legales que usan las fórmulas del convenio (ninguna de Comercio usa los topes del Art. 245).
    expect(modeloDesdeEstado(estado)!.parametrosLegales).toEqual([]);
    // ...y exportarlo y volver a leerlo no pierde nada.
    const exportada = await escribirPlanilla(modeloDesdeEstado(estado, { legales: "todos" }), { origen: "Exportada" });
    const releida = await leerOk(exportada);
    expect(releida.errores).toEqual([]);
    expect(sinOrigenPlan(releida.modelo!)).toEqual(sinOrigenPlan(original));
  });

  it("el ejemplo sale de las mismas definiciones que los scripts de carga de T2 (no son una copia)", async () => {
    const m = (await leerOk(await escribirPlanilla(modeloEjemploComercio()))).modelo!;
    // Cada concepto del convenio del script está en la planilla con la misma fórmula, condición, bases, orden y parámetros.
    for (const d of CONCEPTOS_COMERCIO) {
      const c = m.conceptos.find((x) => x.codigo === d.codigo)!;
      expect(c, d.codigo).toBeDefined();
      expect([c.nombre, c.activo]).toEqual([d.nombre, d.activo]);
      const v = c.versiones[0];
      expect([v.tipo, v.formula, v.cantidad, v.condicion, v.orden, v.observaciones]).toEqual([d.tipo, d.formula, d.formulaCantidad ?? null, d.condicion ?? null, d.orden, d.observaciones]);
      expect(v.bases.map((b) => b.base).sort()).toEqual([...d.bases].sort());
      const ap = m.aplicaciones.find((a) => a.concepto === d.codigo)!;
      const num = (v: string) => new Decimal(v).toString();
      expect(ap.parametros.map((p) => [p.clave, p.tipo, num(p.valor)]).sort()).toEqual(d.parametros.map((p) => [p.clave, p.tipoValor, num(p.valorNumerico)]).sort());
    }
    // Los de sistema se aplican al convenio con sus parámetros, sin definirse en la planilla.
    for (const d of CONCEPTOS_SISTEMA) {
      expect(m.conceptos.some((c) => c.codigo === d.codigo)).toBe(false);
      expect(m.aplicaciones.some((a) => a.concepto === d.codigo)).toBe(true);
    }
    const claves = m.parametrosLegales.map((p) => p.clave).sort();
    expect(claves).toEqual([...PARAMETROS_LEGALES.map((p) => p.clave), ...TOPES_245.map((t) => t[0])].sort());
  });

  it("detalles de Comercio: sumas no remunerativas con sus bases, adicionales inactivos, presentismo y prorrateo", async () => {
    const m = (await leerOk(await escribirPlanilla(modeloEjemploComercio()))).modelo!;
    for (const cod of ["1002", "1003"]) {
      const nr = m.conceptos.find((c) => c.codigo === cod)!;
      expect(nr.versiones[0].tipo).toBe("NO_REMUNERATIVO");
      expect(nr.versiones[0].bases.map((b) => b.base).sort()).toEqual(["ART", "OBRA_SOCIAL", "SINDICAL"]);
    }
    expect(m.conceptos.find((c) => c.codigo === "1002")!.nombre).toBe("Incremento Acuerdo Abril 2026");
    expect(m.conceptos.filter((c) => !c.activo).map((c) => c.codigo).sort()).toEqual(["1100", "1110", "1111", "1120", "1121", "1130", "1131"]);
    expect(m.conceptos.find((c) => c.codigo === "1020")!.versiones[0].formula).toBe("(c1001 + c1010) / param.divisor_presentismo");
    expect(m.conceptos.find((c) => c.codigo === "1001")!.versiones[0].formula).toContain("dias_liquidados");
    expect(m.categorias.find((c) => c.codigo === "ADM-A")!.nombre).toBe("Administrativo · Categoría A");
    expect(m.aplicaciones.find((a) => a.concepto === "1120")!.parametros).toEqual([expect.objectContaining({ clave: "valor_km", valor: "106.29" })]);
  });

  it("importes con más de 15 dígitos significativos viajan como texto sin perder precisión", async () => {
    const m = modeloEjemploComercio();
    m.parametrosLegales[0].valor = "123456789012.123456";
    const clave = m.parametrosLegales[0].clave;
    const l = await leerOk(await escribirPlanilla(m));
    expect(l.modelo!.parametrosLegales.find((p) => p.clave === clave)!.valor).toBe("123456789012.123456");
  });
});

describe("idempotencia y lo ya cargado", () => {
  async function cargado() {
    const buf = await escribirPlanilla(modeloEjemploComercio());
    const estado = vacio();
    aplicar(estado, (await planDe(buf, estado)).items.flatMap((i) => (i.operacion ? [i.operacion] : [])));
    return { buf, estado };
  }

  it("subir dos veces la misma planilla: la segunda da todo IGUAL, 0 por crear y 0 por corregir", async () => {
    const { buf, estado } = await cargado();
    const plan = await planDe(buf, estado);
    expect(resumirPlan(plan.items)).toMatchObject({ crear: 0, corregir: 0, difiere: 0 });
    expect(plan.items.length).toBe(plan.items.filter((i) => i.accion === "IGUAL").length);
    expect(plan.items.some((i) => i.operacion)).toBe(false);
  });

  it("lo que difiere en convenio, categoría, escala, sindicato y parámetros legales NO se pisa: se informa", async () => {
    const { buf, estado } = await cargado();
    const c = estado.convenio!;
    c.datos.nombre = "Otro nombre";
    c.categorias.find((x) => x.codigo === "ADM-A")!.orden = 999;
    c.escalas.find((x) => x.categoria === "ADM-A")!.basico = "1000000";
    estado.sindicatos.get("faecys")!.sigla = "OTRA";
    estado.parametrosLegales.get("indemnizacion.art245.general.tope")![0].valor = "1";
    const plan = await planDe(buf, estado);
    const difieren = plan.items.filter((i) => i.accion === "DIFIERE").map((i) => i.elemento);
    expect(difieren).toEqual(expect.arrayContaining(["Sindicato FAECYS", "Convenio 130-75", "Categoría ADM-A", "Escala ADM-A desde 2026-12-01", "Parámetro legal indemnizacion.art245.general.tope desde 2026-12-01"]));
    expect(plan.items.filter((i) => i.operacion)).toEqual([]);
    expect(plan.items.find((i) => i.elemento === "Escala ADM-A desde 2026-12-01")!.cambios).toEqual([{ campo: "basico", anterior: "1000000", nuevo: "1291680" }]);
  });

  it("la definición de un concepto que difiere se CORRIGE (con antes y después) y la corrección se puede omitir", async () => {
    const { buf, estado } = await cargado();
    const c = estado.convenio!;
    c.conceptos.find((x) => x.codigo === "1020")!.versiones[0].formula = "c1001 * 0.1";
    c.conceptos.find((x) => x.codigo === "1100")!.activo = true;
    c.aplicaciones.find((x) => x.concepto === "1010")!.parametros[0].valor = "0.02";
    const plan = await planDe(buf, estado);
    expect(resumirPlan(plan.items)).toMatchObject({ crear: 0, corregir: 3, difiere: 0 });
    const v = plan.items.find((i) => i.elemento === "Concepto 1020 desde 2026-12-01")!;
    expect(v.accion).toBe("CORREGIR");
    expect(v.cambios).toEqual([{ campo: "formula", anterior: "c1001 * 0.1", nuevo: "(c1001 + c1010) / param.divisor_presentismo" }]);
    // aplicando, queda igual
    aplicar(estado, plan.items.flatMap((i) => (i.operacion ? [i.operacion] : [])));
    expect(resumirPlan((await planDe(buf, estado)).items)).toMatchObject({ crear: 0, corregir: 0 });
  });

  it("un tramo nuevo cierra el anterior el día previo y lo dice; uno que parte un tramo cerrado no se crea", async () => {
    const { estado } = await cargado();
    const m = modeloEjemploComercio();
    m.escalas = m.escalas.filter((e) => e.categoria === "ADM-A");
    m.escalas.push({ ...m.escalas[0], desde: "2027-01-01", basico: "1400000" });
    const l = await leerOk(await escribirPlanilla(m));
    const plan = planificarImportacion(l.modelo!, estado);
    const nuevo = plan.items.find((i) => i.elemento === "Escala ADM-A desde 2027-01-01")!;
    expect(nuevo.accion).toBe("CREAR");
    expect(nuevo.detalle).toContain("cierra el tramo que empieza el 2026-12-01 al 2026-12-31");
    aplicar(estado, plan.items.flatMap((i) => (i.operacion ? [i.operacion] : [])));
    expect(estado.convenio!.escalas.filter((e) => e.categoria === "ADM-A").map((e) => [e.desde, e.hasta])).toEqual([["2026-12-01", "2026-12-31"], ["2027-01-01", null]]);

    // Un tramo anterior a uno ya cargado que lo pisaría: no se crea, se informa.
    const m2 = modeloEjemploComercio();
    m2.escalas = [{ ...m2.escalas[0], desde: "2026-06-01", hasta: null }];
    m2.categorias = m2.categorias.slice(0, 1);
    const plan2 = planificarImportacion((await leerOk(await escribirPlanilla(m2))).modelo!, estado);
    expect(plan2.items.find((i) => i.elemento.startsWith("Escala MAE-A desde 2026-06-01"))!.accion).toBe("DIFIERE");
  });

  it("la huella cambia si cambia el archivo o el catálogo", async () => {
    const { buf, estado } = await cargado();
    const plan = await planDe(buf, estado);
    const h1 = huellaDelPlan("aaa", plan.items);
    expect(huellaDelPlan("aaa", plan.items)).toBe(h1);
    expect(huellaDelPlan("bbb", plan.items)).not.toBe(h1);
    estado.convenio!.datos.nombre = "cambió";
    expect(huellaDelPlan("aaa", (await planDe(buf, estado)).items)).not.toBe(h1);
  });

  it("un convenio existente se completa con su sindicato si no tenía", async () => {
    const { buf, estado } = await cargado();
    estado.convenio!.datos.sindicato = null;
    const plan = await planDe(buf, estado);
    const i = plan.items.find((x) => x.elemento === "Convenio 130-75")!;
    expect(i.accion).toBe("CORREGIR");
    expect(i.operacion).toEqual({ tipo: "convenio.asignarSindicato", sindicato: "FAECYS" });
  });
});

describe("errores comunes de la planilla", () => {
  const base = async () => escribirPlanilla(modeloEjemploComercio());
  const errores = async (buf: Buffer, ctx = contexto) => {
    const l = await leerOk(buf);
    const e = [...l.errores];
    if (l.modelo) e.push(...validarModelo(l.modelo, ctx).errores);
    return e;
  };

  it("fórmula de Excel en una celda: se rechaza y no se evalúa", async () => {
    const buf = await editarLibro(await base(), (wb) => {
      celda(wb, "Escalas", 2, "basico").value = { formula: "1+1", result: 2 };
    });
    const e = await errores(buf);
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Escalas", fila: 2, columna: "basico", codigo: "CELDA_CON_FORMULA_EXCEL" }));
  });

  it("fórmula de Vetria inválida: variable inexistente, sintaxis y tipos, con hoja, fila y columna", async () => {
    const buf = await editarLibro(await base(), (wb) => {
      celda(wb, "Conceptos", 5, "formula").value = "c9999 * 2"; // fila 5 = 1010
      celda(wb, "Conceptos", 6, "formula").value = "basico_escala *"; // 1011
      celda(wb, "Conceptos", 7, "condicion").value = "c1001 + 1"; // 1020: condición no booleana
    });
    const e = (await errores(buf)).filter((x) => x.codigo === "FORMULA_INVALIDA");
    expect(e.map((x) => [x.hoja, x.fila, x.columna])).toEqual([["Conceptos", 5, "formula"], ["Conceptos", 6, "formula"], ["Conceptos", 7, "condicion"]]);
    expect(e[0].mensaje).toContain("9999");
  });

  it("base inexistente, código de sistema repetido y concepto referenciado que no existe", async () => {
    const buf = await editarLibro(await base(), (wb) => {
      celda(wb, "Conceptos", 2, "bases").value = "JUBILACION;INVENTADA";
      celda(wb, "Aplicacion", 3, "concepto").value = "7777";
    });
    const e = await errores(buf, { ...contexto, codigosSistema: new Set(["1002"]) });
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Conceptos", fila: 2, columna: "bases", codigo: "BASE_INEXISTENTE" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Conceptos", columna: "codigo", codigo: "CODIGO_DE_SISTEMA" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Aplicacion", fila: 3, columna: "concepto", codigo: "REFERENCIA_INEXISTENTE" }));
  });

  it("códigos repetidos y categoría inexistente en una escala", async () => {
    const buf = await editarLibro(await base(), (wb) => {
      celda(wb, "Categorias", 3, "codigo").value = "MAE-A"; // repetido con la fila 2
      celda(wb, "Escalas", 4, "categoria").value = "ZZZ";
    });
    const e = await errores(buf);
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Categorias", fila: 3, codigo: "DUPLICADO" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Escalas", fila: 4, columna: "categoria", codigo: "REFERENCIA_INEXISTENTE" }));
  });

  it("vigencias superpuestas e invertidas", async () => {
    const m = modeloEjemploComercio();
    m.escalas = [m.escalas[0], { ...m.escalas[0], desde: "2027-01-01" }]; // el primero queda sin fin: se superpone
    m.categorias = [m.categorias[0]];
    m.parametrosLegales = [m.parametrosLegales[0], { ...m.parametrosLegales[0], desde: "2027-03-01", hasta: "2027-02-01" }];
    const l = await leerOk(await escribirPlanilla(m));
    const e = validarModelo(l.modelo!, contexto).errores;
    expect(e.map((x) => x.codigo)).toEqual(expect.arrayContaining(["VIGENCIA_SOLAPADA", "VIGENCIA_INVERTIDA"]));
    expect(e.find((x) => x.codigo === "VIGENCIA_SOLAPADA")).toMatchObject({ hoja: "Escalas", fila: 3 });
  });

  it("valores fuera de lista, fechas y números mal escritos se informan por celda", async () => {
    const buf = await editarLibro(await base(), (wb) => {
      celda(wb, "Conceptos", 2, "tipo").value = "SUELDO";
      celda(wb, "Escalas", 2, "vigente_desde").value = "ayer";
      celda(wb, "Escalas", 3, "basico").value = "mucho";
      celda(wb, "Categorias", 2, "activa").value = "quizás";
    });
    const e = await errores(buf);
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Conceptos", fila: 2, columna: "tipo", codigo: "LISTA_INVALIDA" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Escalas", fila: 2, columna: "vigente_desde", codigo: "VALOR_INVALIDO" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Escalas", fila: 3, columna: "basico", codigo: "VALOR_INVALIDO" }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Categorias", fila: 2, columna: "activa", codigo: "LISTA_INVALIDA" }));
  });

  it("estructura: columna desconocida, columna obligatoria faltante, hoja faltante, otro formato y versión más nueva", async () => {
    let e = await errores(await editarLibro(await base(), (wb) => { wb.getWorksheet("Escalas")!.getRow(1).getCell(9).value = "inventada"; }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Escalas", codigo: "COLUMNA_DESCONOCIDA", columna: "inventada" }));

    e = await errores(await editarLibro(await base(), (wb) => { const ws = wb.getWorksheet("Escalas")!; ws.getRow(1).getCell(columnaDe(ws, "basico")).value = "importe"; }));
    expect(e.map((x) => x.codigo)).toEqual(expect.arrayContaining(["COLUMNA_FALTANTE", "COLUMNA_DESCONOCIDA"]));

    e = await errores(await editarLibro(await base(), (wb) => { wb.removeWorksheet(wb.getWorksheet("Aplicacion")!.id); }));
    expect(e).toContainEqual(expect.objectContaining({ hoja: "Aplicacion", codigo: "HOJA_FALTANTE" }));

    e = await errores(await editarLibro(await base(), (wb) => { wb.getWorksheet("Léame")!.getCell("B3").value = "OTRA-COSA"; }));
    expect(e[0]).toMatchObject({ codigo: "FORMATO_INVALIDO" });

    e = await errores(await editarLibro(await base(), (wb) => { wb.getWorksheet("Léame")!.getCell("B4").value = 2; }));
    expect(e[0]).toMatchObject({ codigo: "VERSION_NO_SOPORTADA" });
  }, 60000);

  it("un concepto con versiones que no coinciden en nombre se rechaza; un parámetro sin tramo de aplicación también", async () => {
    const m = modeloEjemploComercio();
    m.conceptos = [m.conceptos[0], { ...m.conceptos[0], nombre: "Otro", versiones: [{ ...m.conceptos[0].versiones[0], desde: "2027-01-01" }] }];
    m.aplicaciones = [{ ...m.aplicaciones[0], desde: "2026-12-01" }];
    let l = await leerOk(await escribirPlanilla(m));
    expect(l.errores).toContainEqual(expect.objectContaining({ hoja: "Conceptos", fila: 3, columna: "nombre", codigo: "VALOR_INVALIDO" }));
    const buf = await editarLibro(await escribirPlanilla(modeloEjemploComercio()), (wb) => {
      celda(wb, "Parametros concepto", 2, "aplica_desde").value = "2030-01-01";
    });
    l = await leerOk(buf);
    expect(l.errores).toContainEqual(expect.objectContaining({ hoja: "Parametros concepto", fila: 2, codigo: "REFERENCIA_INEXISTENTE" }));
  });

  it("advertencias: parámetro sin valor, parámetro legal inexistente y concepto sin aplicación", async () => {
    const m = modeloEjemploComercio();
    m.aplicaciones = m.aplicaciones.filter((a) => a.concepto !== "1020");
    m.aplicaciones.find((a) => a.concepto === "1010")!.parametros = [];
    m.conceptos[0].versiones[0].formula = "basico_escala * legal.no.existe";
    const l = await leerOk(await escribirPlanilla(m));
    const v = validarModelo(l.modelo!, contexto);
    expect(v.errores).toEqual([]);
    expect(v.advertencias.map((a) => a.codigo)).toEqual(expect.arrayContaining(["PARAMETRO_SIN_VALOR", "LEGAL_SIN_VALOR", "CONCEPTO_SIN_APLICACION"]));
  });
});

describe("límites y archivos que no son planillas", () => {
  it("rechaza un archivo vacío, uno que no es .xlsx, texto disfrazado y uno demasiado grande", async () => {
    await expect(leerPlanillaConvenio(Buffer.alloc(0), "a.xlsx")).rejects.toThrow(/vacío/);
    await expect(leerPlanillaConvenio(Buffer.from("a;b\n1;2"), "a.csv")).rejects.toThrow(/\.xlsx/);
    await expect(leerPlanillaConvenio(Buffer.from("no soy un zip"), "a.xlsx")).rejects.toThrow(/\.xlsx/);
    await expect(leerPlanillaConvenio(Buffer.alloc(6 * 1024 * 1024), "a.xlsx")).rejects.toMatchObject({ statusCode: 413 });
    await expect(leerPlanillaConvenio(await escribirPlanilla(null), "plantilla.xls")).rejects.toThrow(/\.xlsx/);
  });

  it("corta una hoja con más filas que el máximo", async () => {
    const buf = await editarLibro(await escribirPlanilla(modeloEjemploComercio()), (wb) => {
      const ws = wb.getWorksheet("Categorias")!;
      for (let r = 2; r <= 5003; r++) {
        ws.getRow(r).getCell(1).value = `C${r}`;
        ws.getRow(r).getCell(2).value = "x";
      }
    });
    const l = await leerOk(buf);
    expect(l.errores).toContainEqual(expect.objectContaining({ hoja: "Categorias", codigo: "LIMITE_EXCEDIDO" }));
  });

  it("los tipos de valor legal aceptan TEXTO sin tocar el contenido", async () => {
    const m = modeloEjemploComercio();
    m.parametrosLegales = [{ clave: "nota.texto", tipo: "TEXTO" as TipoValorLegal, valor: "  =1+1 (no se evalúa)", descripcion: null, fuente: null, desde: "2026-12-01", hasta: null }];
    m.parametrosLegales[0].valor = m.parametrosLegales[0].valor.trim();
    const l = await leerOk(await escribirPlanilla(m));
    expect(l.errores).toEqual([]);
    expect(l.modelo!.parametrosLegales[0].valor).toBe("=1+1 (no se evalúa)");
  });
});
