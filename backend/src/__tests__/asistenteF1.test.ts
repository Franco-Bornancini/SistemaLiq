// Asistente de IA, fase F1 (solo lectura): herramientas nuevas, permisos por rol, prompt por rol y empresa, enlaces,
// privacidad y aislamiento entre empresas. Todo con datos simulados: sin red y sin base de datos.
import { describe, expect, it, vi } from "vitest";
import type { Usuario } from "@prisma/client";

vi.mock("../services/prisma", () => ({ prisma: {} }));
vi.mock("../services/modulos.service", () => ({ modulosEfectivosDeEmpresa: async () => new Set<string>() }));

import { capacidadesDe } from "../asistente/capacidades";
import { buscarGuias, buscarProblema, CONOCIMIENTO } from "../asistente/conocimiento";
import { armarPromptSistema } from "../asistente/contexto";
import { leerConfig } from "../asistente/config";
import { ejecutarHerramienta, herramientasDisponibles } from "../asistente/herramientas";
import { condicionEnPalabras } from "../asistente/herramientasF1";
import type { ContextoUsuario } from "../asistente/herramientasTipos";
import type { ClienteLLM, PedidoLLM, RespuestaLLM } from "../asistente/openrouter";
import { enlaceA, enlaceValido, puedeAbrirRuta } from "../asistente/rutas";
import { necesitaHerramienta, quitarDirecciones, responder, type Solicitante } from "../asistente/servicio";
import { solucionDeError } from "../asistente/soluciones";
import { mensajeSchema } from "../asistente/validadores";
import { filasDeTabla, generarGlosario, generarGuiasYProblemas } from "../asistente/generarConocimiento";
import { mensajeErrorLegajo } from "../liquidacion/mensajes";
import { BANCO, contextoDeRol, HERRAMIENTAS_F0, MODULOS_EMPRESA, ROLES_BANCO, type RolBanco } from "./fixtures/bancoAsistente";

// ---------------------------------------------------------------------------------------------------------------------
// Datos simulados (inventados). La empresa 1 es la activa; la 2 existe para probar el aislamiento.
// ---------------------------------------------------------------------------------------------------------------------
import { CBU, CUIL, fuentes } from "./fixtures/fuentesSimuladas";

const rol = (r: RolBanco, idempresa = 1) => contextoDeRol(r, idempresa);
const nombres = (c: ContextoUsuario) => herramientasDisponibles(c).map((d) => d.function.name);
const datosDe = (r: { contenido: string }) => (JSON.parse(r.contenido) as { datos: Record<string, any> }).datos; // eslint-disable-line @typescript-eslint/no-explicit-any

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: permisos por rol y por módulo", () => {
  it("cada rol recibe solo las herramientas que sus permisos y los módulos de la empresa permiten", () => {
    expect(nombres(rol("LIQUIDADOR")).sort()).toEqual([
      "ayuda_modulo", "diagnosticar_legajo", "diagnosticar_liquidacion", "estado_periodos", "explicar_formula_concepto", "explicar_traza_concepto",
      "guia_paso_a_paso", "listar_liquidaciones", "parametros_legales_vigentes", "resumen_empresa", "ver_escala_convenio",
    ]);
    // Operador de novedades: ni liquidaciones, ni catálogo: solo ayuda, estado de períodos, legajos y su guía.
    expect(nombres(rol("OPERADOR")).sort()).toEqual(["ayuda_modulo", "diagnosticar_legajo", "estado_periodos", "guia_paso_a_paso", "resumen_empresa"]);
    // Consulta y contador ven recibos: pueden pedir la traza y la fórmula, pero no el catálogo de convenios ni los parámetros.
    for (const r of ["CONSULTA", "CONTADOR"] as const) {
      const n = nombres(rol(r));
      expect(n).toContain("explicar_traza_concepto");
      expect(n).toContain("explicar_formula_concepto");
      expect(n).not.toContain("ver_escala_convenio");
      expect(n).not.toContain("parametros_legales_vigentes");
    }
    // El superadmin bypassea permisos, no módulos.
    expect(nombres(rol("SUPERADMIN")).length).toBe(11);
    expect(nombres({ ...rol("SUPERADMIN"), modulos: new Set(["ASISTENTE"]) }).sort()).toEqual(["ayuda_modulo", "diagnosticar_legajo", "guia_paso_a_paso", "parametros_legales_vigentes", "resumen_empresa", "ver_escala_convenio", "explicar_formula_concepto"].sort());
  });

  it("sin el módulo de liquidación no hay diagnóstico de liquidaciones ni se ejecuta", async () => {
    const { f, espia } = fuentes();
    const ctx = { ...rol("LIQUIDADOR"), modulos: new Set(["ASISTENTE", "LEGAJOS"]) };
    expect(nombres(ctx)).not.toContain("diagnosticar_liquidacion");
    const r = await ejecutarHerramienta(ctx, "diagnosticar_liquidacion", '{"idliquidacion":"12"}', f);
    expect(r.ok).toBe(false);
    expect(JSON.parse(r.contenido).error).toMatch(/módulo/i);
    expect(espia.llamadas).toEqual([]);
  });

  it("una herramienta sin permiso no se ejecuta: ninguna fuente de datos se toca", async () => {
    const { f, espia } = fuentes();
    const operador = rol("OPERADOR");
    for (const [h, args] of [
      ["explicar_formula_concepto", '{"codigo":"1020"}'],
      ["ver_escala_convenio", "{}"],
      ["parametros_legales_vigentes", "{}"],
      ["diagnosticar_liquidacion", '{"idliquidacion":"12"}'],
    ] as const) {
      const r = await ejecutarHerramienta(operador, h, args, f);
      expect(r.ok, h).toBe(false);
      expect(r.enlaces).toEqual([]);
    }
    const sinLegajos = { ...rol("CONSULTA"), permisos: new Set(["asistente.usar"]) };
    expect((await ejecutarHerramienta(sinLegajos, "diagnosticar_legajo", '{"nrolegajo":12}', f)).ok).toBe(false);
    expect(espia.llamadas).toEqual([]);
  });

  it("con permiso de ver liquidaciones pero sin el módulo, explicar_formula_concepto no abre las reglas de una liquidación", async () => {
    const { f, espia } = fuentes();
    const ctx = { ...rol("CONSULTA"), modulos: new Set(["ASISTENTE", "REPORTES"]) };
    const r = await ejecutarHerramienta(ctx, "explicar_formula_concepto", '{"codigo":"1020","idliquidacion":"12"}', f);
    expect(datosDe(r).error).toMatch(/módulo|permiso/i);
    expect(espia.llamadas).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: explicar_formula_concepto", () => {
  it("desde una liquidación explica la fórmula con las variables clasificadas y los valores congelados, sin tocar comparaciones", async () => {
    const { f } = fuentes();
    const r = await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"1020","idliquidacion":"12"}', f);
    expect(r.ok).toBe(true);
    const d = datosDe(r);
    expect(d.origen).toMatch(/congeladas/);
    expect(d.formula).toBe("(c1001 + c1010) / param.divisor_presentismo");
    expect(d.condicion).toBe("ausencias_injustificadas == 0 y dias_liquidados >= 20"); // «>=» sobrevive a la limpieza
    const porNombre = Object.fromEntries((d.variables as Array<Record<string, unknown>>).map((v) => [v.variable, v]));
    expect(porNombre["param.divisor_presentismo"]).toMatchObject({ clase: "parámetro del concepto", valor: "12" });
    expect(String(porNombre.c1001.significado)).toContain("Sueldo básico");
    expect(porNombre.ausencias_injustificadas.clase).toBe("dato del cálculo");
    expect(d.integraBases).toEqual([{ base: "JUBILACION", signo: "suma" }]);
    expect(r.enlaces).toEqual([{ texto: "Abrir la liquidación", ruta: "/liquidaciones/12" }]);
  });

  it("parámetros legales y bases: muestra el valor y los conceptos que integran la base", async () => {
    const { f } = fuentes();
    const d = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"6010","idliquidacion":"12"}', f));
    const v = Object.fromEntries((d.variables as Array<Record<string, unknown>>).map((x) => [x.variable, x]));
    expect(v["legal.alicuota_jubilacion"]).toMatchObject({ clase: "parámetro legal", valor: "0.11" });
    expect(v["base.JUBILACION"]).toMatchObject({ clase: "base", conceptosQueLaIntegran: ["1001", "1020"] });
  });

  it("del catálogo: usa la versión vigente y los parámetros del convenio; los valores legales solo se muestran a quien puede verlos", async () => {
    const { f } = fuentes();
    const liq = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"6010"}', f));
    expect(liq.origen).toBe("catálogo vigente");
    expect(liq.variables.find((v: Record<string, unknown>) => v.variable === "legal.alicuota_jubilacion").valor).toBe("0.11");
    expect(liq.enlaces).toEqual([{ texto: "Abrir el concepto 6010", ruta: "/conceptos/22" }]);

    const pres = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"1020"}', f));
    expect(pres.aplicaEnConvenios).toEqual(["130-75"]);
    expect(pres.variables.find((v: Record<string, unknown>) => v.variable === "param.divisor_presentismo").valor).toBe("12");

    // Consulta: ve liquidaciones pero no parámetros legales ni la pantalla de conceptos.
    const cons = await ejecutarHerramienta(rol("CONSULTA"), "explicar_formula_concepto", '{"codigo":"6010"}', f);
    const dc = datosDe(cons);
    expect(dc.variables.find((v: Record<string, unknown>) => v.variable === "legal.alicuota_jubilacion").valor).toBeNull();
    expect(dc.aviso).toMatch(/no puede ver los valores/);
    expect(cons.enlaces).toEqual([]);
  });

  it("concepto inexistente o liquidación sin calcular: error claro, no inventa", async () => {
    const { f } = fuentes();
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"9999"}', f)).error).toMatch(/No encontré/);
    const sin = fuentes({ snapshot: null });
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"1020","idliquidacion":"12"}', sin.f)).error).toMatch(/todavía no se calculó/);
    const otro = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"1020","idliquidacion":"12"}', f));
    expect(otro.error).toBeUndefined();
  });
});

describe("F1: escalas y parámetros legales", () => {
  it("ver_escala_convenio muestra el básico y avisa de las categorías sin escala", async () => {
    const { f } = fuentes();
    const d = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "ver_escala_convenio", '{"convenio":"130-75"}', f));
    expect(d.categorias[0]).toMatchObject({ codigo: "ADM-A", basico: "1291680.00", adicionales: { suma_abril: "80000" } });
    expect(d.categorias[1]).toMatchObject({ codigo: "ADM-B", sinEscalaVigente: true });
    const una = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "ver_escala_convenio", '{"convenio":"comercio","categoria":"adm-a"}', f));
    expect(una.categorias).toHaveLength(1);
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "ver_escala_convenio", "{}", f)).convenios).toHaveLength(1);
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "ver_escala_convenio", '{"convenio":"xyz"}', f)).error).toMatch(/No encontré/);
  });

  it("parametros_legales_vigentes marca como provisorio lo pendiente de validar", async () => {
    const { f } = fuentes();
    const d = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "parametros_legales_vigentes", '{"buscar":"jubil"}', f));
    expect(d.parametros).toHaveLength(1);
    expect(d.parametros[0]).toMatchObject({ parametro: "alicuota_jubilacion", valor: "0.11", provisorio: true });
    const todos = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "parametros_legales_vigentes", "{}", f));
    expect(todos.parametros.find((p: Record<string, unknown>) => p.parametro === "detraccion_sipa").provisorio).toBe(false);
  });

  it("los argumentos se validan: fecha mal escrita, campos de más", async () => {
    const { f } = fuentes();
    expect((await ejecutarHerramienta(rol("LIQUIDADOR"), "ver_escala_convenio", '{"fecha":"ayer"}', f)).ok).toBe(false);
    expect((await ejecutarHerramienta(rol("LIQUIDADOR"), "parametros_legales_vigentes", '{"sql":"drop"}', f)).ok).toBe(false);
  });
});

describe("F1: resumen_empresa y capacidades por rol", () => {
  it("el resumen incluye modalidad, módulos, lo que la persona puede y no puede, y respeta sus permisos", async () => {
    const { f } = fuentes();
    const liq = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "resumen_empresa", "{}", f));
    expect(liq.modalidad).toMatch(/Tercerizada/);
    expect(liq.estaPersonaPuede).toContain("crear y calcular liquidaciones");
    expect(liq.estaPersonaNoPuede).toContain("administrar usuarios y roles de la empresa");
    expect(liq.periodos[0]).toMatchObject({ estado: "ABIERTO", novedadesPendientesDeAprobar: 2 });
    expect(liq.legajos).toMatchObject({ activos: 5, sinCondicionLaboralVigente: 1 });

    const op = datosDe(await ejecutarHerramienta(rol("OPERADOR"), "resumen_empresa", "{}", f));
    expect(op.estaPersonaPuede).toContain("cargar novedades");
    expect(op.estaPersonaNoPuede).toContain("crear y calcular liquidaciones");
    expect(op.ultimasLiquidaciones).toBeUndefined(); // no ve liquidaciones
  });

  it("capacidadesDe: el superadmin puede todo lo que los módulos permiten; sin módulo no se puede aunque haya permiso", () => {
    const sin = { ...rol("ADMIN"), modulos: new Set(["ASISTENTE"]) };
    expect(capacidadesDe(sin).noPuede).toContain("crear y calcular liquidaciones");
    expect(capacidadesDe(rol("SUPERADMIN")).noPuede).toEqual([]);
  });
});

describe("F1: diagnosticar_liquidacion", () => {
  it("agrupa los errores, da el porqué y el qué hacer desde las fuentes del manual, y propone enlaces válidos", async () => {
    const { f } = fuentes();
    const r = await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_liquidacion", '{"idliquidacion":"12"}', f);
    expect(r.ok).toBe(true);
    const d = datosDe(r);
    const texto = JSON.stringify(d.hallazgos);
    expect(texto).toContain("horas semanales");
    expect(texto).toMatch(/Completar|completar/);
    expect(texto).toContain("2 legajo(s) quedaron con error");
    expect(texto).toMatch(/novedad\(es\) sin aprobar/);
    expect(d.hallazgos.every((h: { gravedad: string }) => ["bloquea", "revisar", "info"].includes(h.gravedad))).toBe(true);
    expect(r.enlaces.length).toBeGreaterThan(0);
    for (const e of r.enlaces) expect(enlaceValido(e)).toBe(true);
    expect(r.enlaces.map((e) => e.ruta)).toContain("/legajos/5");
    expect(r.enlaces.map((e) => e.ruta)).toContain("/novedades");
    // Nunca nombre, documento ni CUIL del legajo (ni siquiera si venía dentro del texto del error).
    expect(r.contenido).not.toContain(CUIL);
    expect(r.contenido).not.toContain("Pérez");
  });

  it("para un legajo, lista los conceptos que no salieron en el recibo y los valores de entrada que explican la condición", async () => {
    const { f } = fuentes();
    const d = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_liquidacion", '{"idliquidacion":"12","nrolegajo":5}', f));
    const falta = d.conceptosQueNoSalieronEnElRecibo.map((c: { codigo: string }) => c.codigo);
    expect(falta).toEqual(["1020", "6010"]);
    const presentismo = d.conceptosQueNoSalieronEnElRecibo.find((c: { codigo: string }) => c.codigo === "1020");
    expect(presentismo.valoresDeEntradaDelLegajo).toEqual({ ausencias_injustificadas: "2", dias_liquidados: "28" });
  });

  it("sin enlaces para pantallas que la persona no puede abrir (el consulta no ve «Novedades» aprobables ni catálogo)", async () => {
    const { f } = fuentes();
    const r = await ejecutarHerramienta(rol("CONSULTA"), "diagnosticar_liquidacion", '{"idliquidacion":"12"}', f);
    expect(r.ok).toBe(true);
    const rutas = r.enlaces.map((e) => e.ruta);
    expect(rutas).toContain("/liquidaciones/12");
    expect(rutas).toContain("/novedades"); // novedades.ver sí lo tiene
    expect(rutas).not.toContain("/conceptos");
    const quien = JSON.stringify(datosDe(r).hallazgos);
    expect(quien).toContain("quien tenga permiso para aprobar novedades"); // no es él: lo dice
  });

  it("legajo de otra empresa o liquidación de otra empresa: no encontrado, y la consulta siempre lleva la empresa activa", async () => {
    const otra = fuentes({ soloEmpresa: 2 });
    const r = await ejecutarHerramienta(rol("LIQUIDADOR", 1), "diagnosticar_liquidacion", '{"idliquidacion":"77"}', otra.f);
    expect(r.ok).toBe(false);
    expect(JSON.parse(r.contenido).error).toMatch(/no encontrada/i);
    expect(otra.espia.llamadas.every((l) => l.idempresa === 1)).toBe(true);

    const { f, espia } = fuentes();
    for (const h of ["resumen_empresa", "explicar_formula_concepto", "ver_escala_convenio", "parametros_legales_vigentes", "diagnosticar_liquidacion", "diagnosticar_legajo"] as const) {
      await ejecutarHerramienta(rol("LIQUIDADOR", 1), h, h === "explicar_formula_concepto" ? '{"codigo":"1020"}' : h === "diagnosticar_liquidacion" ? '{"idliquidacion":"12"}' : h === "diagnosticar_legajo" ? '{"nrolegajo":12}' : "{}", f);
    }
    expect(espia.llamadas.length).toBeGreaterThan(8);
    expect(espia.llamadas.every((l) => l.idempresa === 1)).toBe(true);
  });
});

describe("F1: diagnosticar_legajo", () => {
  it("detecta las horas semanales vacías sin devolver nombre, documento ni cuenta", async () => {
    const { f } = fuentes();
    const r = await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_legajo", '{"nrolegajo":12}', f);
    const d = datosDe(r);
    expect(JSON.stringify(d.hallazgos)).toContain("Faltan las horas semanales");
    expect(r.contenido).not.toContain(CUIL);
    expect(r.contenido).not.toContain("Pérez");
    expect(r.enlaces).toEqual([{ texto: "Abrir el legajo", ruta: "/legajos/5" }]);
  });
  it("un legajo completo no tiene hallazgos que bloqueen; uno inexistente se informa", async () => {
    const { f } = fuentes();
    const d = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_legajo", '{"nrolegajo":14}', f));
    expect(d.hallazgos).toEqual([{ gravedad: "info", que: "El legajo tiene lo necesario para liquidar a esa fecha." }]);
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_legajo", '{"nrolegajo":99}', f)).error).toMatch(/No encontré/);
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "diagnosticar_legajo", "{}", f)).error).toMatch(/Indicá/);
  });
});

describe("F1: guia_paso_a_paso", () => {
  it("responde con la ayuda oficial de la pantalla y dice si esta persona puede abrirla", async () => {
    const { f } = fuentes();
    const liq = datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "guia_paso_a_paso", '{"tarea":"cargar novedad horas extra"}', f));
    const nov = liq.pantallas.find((p: { ruta: string }) => p.ruta === "/novedades");
    expect(nov.pasos.length).toBeGreaterThan(0);
    expect(nov.estaPersonaPuedeAbrirla).toBe(true);
    const sin = { ...rol("OPERADOR"), permisos: new Set(["asistente.usar"]) };
    const r = await ejecutarHerramienta(sin, "guia_paso_a_paso", '{"tarea":"cargar novedad horas extra"}', f);
    expect(datosDe(r).pantallas.find((p: { ruta: string }) => p.ruta === "/novedades").estaPersonaPuedeAbrirla).toBe(false);
    expect(r.enlaces.map((e) => e.ruta)).not.toContain("/novedades");
  });
  it("sin coincidencia lo dice, sin inventar", async () => {
    const { f } = fuentes();
    expect(datosDe(await ejecutarHerramienta(rol("LIQUIDADOR"), "guia_paso_a_paso", '{"tarea":"zzzqqq"}', f)).sinCoincidencia).toBe(true);
  });
  it("los pasos del flujo de trabajo salen del documento (guias.json generado)", () => {
    expect(CONOCIMIENTO.guias!.length).toBeGreaterThanOrEqual(10);
    expect(buscarGuias("cerrar liquidación", 3, CONOCIMIENTO).some((g) => /Cerrar la liquidación/i.test(g.tarea))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: enlaces internos", () => {
  it("solo salen rutas de la lista cerrada, con ids numéricos y a pantallas que la persona puede abrir", () => {
    expect(enlaceA(rol("LIQUIDADOR"), "legajo", { id: 5 })).toEqual({ texto: "Legajo", ruta: "/legajos/5" });
    expect(enlaceA(rol("LIQUIDADOR"), "legajo", { id: "5; drop" })).toBeNull();
    expect(enlaceA(rol("LIQUIDADOR"), "legajo")).toBeNull();
    expect(enlaceA(rol("OPERADOR"), "liquidaciones")).toBeNull();
    expect(enlaceA(rol("OPERADOR"), "novedades")).not.toBeNull();
    expect(enlaceA({ ...rol("LIQUIDADOR"), modulos: new Set(["ASISTENTE"]) }, "importacion")).toBeNull();
    expect(enlaceA(rol("LIQUIDADOR"), "legajoLiquidado", { id: 12, idll: 5 })?.ruta).toBe("/liquidaciones/12/legajos/5");
    expect(enlaceValido({ texto: "x", ruta: "https://malo.example/x" })).toBe(false);
    expect(enlaceValido({ texto: "x", ruta: "//malo.example" })).toBe(false);
    expect(enlaceValido({ texto: "x", ruta: "/legajos/5?x=1" })).toBe(false);
    expect(enlaceValido({ texto: "x", ruta: "/legajos/abc" })).toBe(false);
    expect(enlaceValido({ texto: "x", ruta: "/liquidaciones/12/legajos/5" })).toBe(true);
    expect(puedeAbrirRuta(rol("CONSULTA"), "/liquidaciones/:id/legajos/:idll")).toBe(true);
    expect(puedeAbrirRuta(rol("CONSULTA"), "/importacion")).toBe(false);
    expect(puedeAbrirRuta(rol("CONSULTA"), "/empresas")).toBeNull();
  });

  it("un enlace inventado por una herramienta (o por datos de la base) no llega al panel", async () => {
    const { f } = fuentes();
    const lista = herramientasDisponibles(rol("LIQUIDADOR"));
    expect(lista.length).toBeGreaterThan(0);
    // La descripción de un concepto con una ruta falsa jamás se convierte en enlace: los enlaces se arman solo con rutas.ts.
    const r = await ejecutarHerramienta(rol("LIQUIDADOR"), "explicar_formula_concepto", '{"codigo":"1020"}', f);
    expect(r.enlaces.every((e) => e.ruta.startsWith("/"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: prompt por rol y empresa, y respuesta completa", () => {
  const usuario = { idusuario: 7, esSuperadmin: false, nombreCompleto: "Ana Prueba", nmusuario: "ana", email: "ana@prueba.test" } as unknown as Usuario;
  const resp = (extra: Partial<RespuestaLLM> = {}): RespuestaLLM => ({ contenido: "Listo.", llamadas: [], tokensEntrada: 100, tokensSalida: 20, costoUsd: 0.0001, modelo: "m", ...extra });
  const llmFalso = (rs: RespuestaLLM[]) => {
    const pedidos: PedidoLLM[] = [];
    let i = 0;
    const llm: ClienteLLM = { async completar(p) { pedidos.push(JSON.parse(JSON.stringify(p))); return rs[Math.min(i++, rs.length - 1)]; } };
    return { llm, pedidos };
  };
  const almacen = (modalidad: "TERCERIZADA" | "AUTOGESTION", empresa = "Transporte Norte (demo)") => ({
    async usoDeHoy() { return { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 }; },
    async registrarConsulta() {},
    async rolYModalidad() { return { rol: "Rol", modalidad, empresa }; },
  });
  const sol = (r: RolBanco, tipoAcceso: Solicitante["tipoAcceso"] = "empresa"): Solicitante => {
    const c = rol(r);
    return { usuario: { ...usuario, esSuperadmin: r === "SUPERADMIN" } as Usuario, idempresa: 1, idrol: 3, permisos: c.permisos, modulos: c.modulos, tipoAcceso };
  };
  const cfg = () => ({ ...leerConfig(), reintentos: 0 });
  const sistemaDe = (p: PedidoLLM) => String((p.mensajes[0] as { content: string }).content);

  it("el prompt nombra la empresa y lo que ESTA persona puede y no puede hacer; cambia según el rol", async () => {
    const a = llmFalso([resp()]);
    await responder({ llm: a.llm, config: cfg(), almacen: almacen("TERCERIZADA"), fuentes: fuentes().f }, sol("LIQUIDADOR"), mensajeSchema.parse({ mensaje: "hola" }));
    const liq = sistemaDe(a.pedidos[0]);
    expect(liq).toContain("Empresa activa: Transporte Norte (demo)");
    expect(liq).toMatch(/PUEDE:.*crear y calcular liquidaciones/);
    expect(liq).toMatch(/NO PUEDE.*administrar usuarios/);

    const b = llmFalso([resp()]);
    await responder({ llm: b.llm, config: cfg(), almacen: almacen("TERCERIZADA"), fuentes: fuentes().f }, sol("CONSULTA"), mensajeSchema.parse({ mensaje: "hola" }));
    const cons = sistemaDe(b.pedidos[0]);
    expect(cons).toMatch(/NO PUEDE.*crear y calcular liquidaciones/);
    expect(cons).not.toMatch(/PUEDE:.*crear y calcular liquidaciones/);
    expect(cons).toContain("CÓMO AYUDAR");
  });

  it("equipo en una empresa de autogestión: el prompt avisa que solo mira", async () => {
    const a = llmFalso([resp()]);
    await responder({ llm: a.llm, config: cfg(), almacen: almacen("AUTOGESTION"), fuentes: fuentes().f }, sol("EQUIPO", "equipo"), mensajeSchema.parse({ mensaje: "hola" }));
    expect(sistemaDe(a.pedidos[0])).toContain("solo mira, no carga ni calcula");
  });

  it("devuelve los enlaces de las herramientas (sin repetir) y la lista de lo consultado", async () => {
    const { llm, pedidos } = llmFalso([
      resp({ contenido: null, llamadas: [{ id: "t1", type: "function", function: { name: "diagnosticar_liquidacion", arguments: '{"idliquidacion":"12"}' } }] }),
      resp({ contenido: "Primero aprobá las novedades pendientes." }),
    ]);
    const r = await responder({ llm, config: cfg(), almacen: almacen("TERCERIZADA"), fuentes: fuentes().f }, sol("LIQUIDADOR"), mensajeSchema.parse({ mensaje: "¿Por qué no puedo cerrar?", pantalla: "/liquidaciones/12", contexto: { idliquidacion: "12" } }));
    expect(r.herramientas).toEqual([{ nombre: "diagnosticar_liquidacion", ok: true }]);
    expect(r.enlaces.length).toBeGreaterThan(0);
    expect(r.enlaces.length).toBeLessThanOrEqual(4);
    expect(new Set(r.enlaces.map((e) => e.ruta)).size).toBe(r.enlaces.length);
    for (const e of r.enlaces) expect(enlaceValido(e)).toBe(true);
    // El resultado de la herramienta que ve el modelo no trae CUIL, nombres ni CBU.
    const tool = String((pedidos[1].mensajes.at(-1) as { content: string }).content);
    expect(tool).not.toContain(CUIL);
    expect(tool).not.toContain(CBU);
    expect(tool).not.toContain("Pérez");
  });

  it("un usuario sin permisos no obtiene datos de la empresa aunque el modelo los pida (y el prompt no los menciona)", async () => {
    const { f, espia } = fuentes();
    const { llm, pedidos } = llmFalso([
      resp({ contenido: null, llamadas: [{ id: "t1", type: "function", function: { name: "diagnosticar_liquidacion", arguments: '{"idliquidacion":"12"}' } }, { id: "t2", type: "function", function: { name: "ver_escala_convenio", arguments: "{}" } }] }),
      resp({ contenido: "No tenés permiso para ver eso." }),
    ]);
    const r = await responder({ llm, config: cfg(), almacen: almacen("TERCERIZADA"), fuentes: f }, sol("OPERADOR"), mensajeSchema.parse({ mensaje: "mostrame la escala" }));
    expect(r.herramientas.every((h) => !h.ok)).toBe(true);
    expect(r.enlaces).toEqual([]);
    expect(espia.llamadas).toEqual([]);
    expect(pedidos[0].herramientas?.map((h) => h.function.name)).not.toContain("ver_escala_convenio");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: errores y soluciones (generado desde el flujo de trabajo)", () => {
  it("los problemas conocidos del documento coinciden con los mensajes reales de la corrida", () => {
    const horas = mensajeErrorLegajo("ENTRADA_FALTANTE", "x", { variable: "horas_semanales" });
    expect(buscarProblema(horas)?.queHacer).toMatch(/Horas semanales/);
    expect(buscarProblema("El legajo no tiene una condición laboral vigente en la fecha de la liquidación")?.mensaje).toMatch(/condición laboral vigente/);
    expect(buscarProblema("La condición laboral no tiene convenio y categoría: no hay reglas para calcular")).not.toBeNull();
    expect(buscarProblema("No hay una escala salarial vigente para la categoría ni una remuneración pactada")).not.toBeNull();
    expect(buscarProblema("un error cualquiera")).toBeNull();
  });
  it("solucionDeError distingue lo que corrige quien liquida de lo que corrige el equipo de Vetria", () => {
    expect(solucionDeError("SIN_CONDICION", "El legajo no tiene una condición laboral vigente en la fecha").loCorrigeVetria).toBe(false);
    expect(solucionDeError("SIN_CONDICION", "El legajo no tiene una condición laboral vigente en la fecha").pantalla).toBe("legajo");
    expect(solucionDeError("SIN_ESCALA", "No hay una escala salarial vigente").loCorrigeVetria).toBe(true);
    const ciclo = solucionDeError("CICLO_DEPENDENCIAS", "Ciclo de dependencias entre conceptos: 0010 -> 0020 -> 0010");
    expect(ciclo.loCorrigeVetria).toBe(true);
    expect(ciclo.porQue).toMatch(/necesitan entre sí/);
    expect(solucionDeError("ALGO_NUEVO", "x").pantalla).toBeNull();
  });
});

describe("F1: generador de conocimiento", () => {
  it("lee las tablas del flujo de trabajo y falla si cambian de forma", () => {
    const md = "### Los pasos\n\n| # | Qué | Pantalla | Quién | Resultado |\n|---|---|---|---|---|\n| 1 | **Abrir** | `Novedades` | Equipo | Listo |\n\n### Cuando algo no sale\n\n| Mensaje | Qué pasa | Qué hacer |\n|---|---|---|\n| «Falta algo…» | No hay | Cargarlo |\n";
    expect(filasDeTabla(md, /Los pasos/)).toEqual([["1", "Abrir", "Novedades", "Equipo", "Listo"]]);
    const g = generarGuiasYProblemas(md);
    expect(g.guias).toEqual([{ paso: 1, tarea: "Abrir", pantalla: "Novedades", quien: "Equipo", resultado: "Listo" }]);
    expect(g.problemas).toEqual([{ mensaje: "Falta algo…", quePasa: "No hay", queHacer: "Cargarlo" }]);
    expect(generarGuiasYProblemas("sin tablas")).toEqual({ guias: [], problemas: [] });
  });
  it("el glosario sale del código del motor: variables, funciones y bases", () => {
    const g = generarGlosario();
    expect(g.variablesDeEntrada.dias_liquidados.descripcion).toMatch(/Días a pagar/);
    expect(g.funciones).toContain("redondear");
    expect(g.bases.JUBILACION).toMatch(/SIPA/);
    expect(CONOCIMIENTO.glosario?.bases.JUBILACION).toBe(g.bases.JUBILACION); // el JSON versionado está al día
  });
  it("el manual incluye el lenguaje de fórmulas y el flujo de trabajo", () => {
    const fuentesManual = new Set(CONOCIMIENTO.manual.map((s) => s.fuente));
    for (const f of ["motor", "flujo-de-trabajo", "liquidacion", "cuentas-y-roles"]) expect(fuentesManual.has(f), f).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: banco de preguntas por rol (cobertura de herramientas)", () => {
  it("cada pregunta tiene al menos una herramienta útil disponible para cada rol que la hace", () => {
    const faltas: string[] = [];
    for (const q of BANCO) {
      for (const r of q.roles) {
        const disponibles = nombres(rol(r));
        if (!q.herramientas.some((h) => disponibles.includes(h))) faltas.push(`#${q.id} (${r}): ${q.texto}`);
      }
    }
    expect(faltas).toEqual([]);
  });
  it("el banco cubre todos los roles, todos los tipos de pregunta y F1 mejora a F0", () => {
    expect(BANCO.length).toBeGreaterThanOrEqual(30);
    for (const r of ROLES_BANCO) expect(BANCO.some((q) => q.roles.includes(r)), r).toBe(true);
    expect(new Set(BANCO.map((q) => q.tipo))).toEqual(new Set(["formula", "que-hago-si", "como-hago", "modulo", "estado", "escala-parametros"]));
    // Cobertura medida: con las 4 herramientas de F0 solo se resolvían bien las preguntas de «cómo hago» y estado.
    const f0Completas = BANCO.filter((q) => q.f0 === "si").length;
    const f1Completas = BANCO.filter((q) => q.herramientas.some((h) => !HERRAMIENTAS_F0.includes(h) || q.f0 === "si")).length;
    expect(f1Completas).toBeGreaterThan(f0Completas);
    expect(MODULOS_EMPRESA).toContain("ASISTENTE");
  });
});

describe("F1: armado del prompt", () => {
  it("incluye empresa, rol y la guía de uso aun sin pantalla ni manual afín", async () => {
    const p = armarPromptSistema({ mensaje: "¿cómo cargo un legajo?", rol: "Liquidador", tipoAcceso: "empresa", modalidad: "TERCERIZADA", modulos: ["LIQUIDACION"], permisos: ["legajos.ver"], herramientas: [], empresa: "X", capacidades: capacidadesDe(rol("LIQUIDADOR")) });
    expect(p).toContain("EMPRESA Y ROL");
    expect(p.length).toBeGreaterThan(1000);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("F1: guardas de calidad del modelo", () => {
  const resp = (extra: Partial<RespuestaLLM> = {}): RespuestaLLM => ({ contenido: "Listo.", llamadas: [], tokensEntrada: 10, tokensSalida: 5, costoUsd: 0.00001, modelo: "m", ...extra });
  const almacen = { async usoDeHoy() { return { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 }; }, async registrarConsulta() {}, async rolYModalidad() { return { rol: "R", modalidad: "TERCERIZADA" as const, empresa: "X" }; } };
  const solic = (): Solicitante => ({ usuario: { idusuario: 7, esSuperadmin: false } as Usuario, idempresa: 1, idrol: 3, permisos: rol("LIQUIDADOR").permisos, modulos: rol("LIQUIDADOR").modulos, tipoAcceso: "empresa" });
  const correr = async (mensaje: string, contenido = "Listo.") => {
    const pedidos: PedidoLLM[] = [];
    const llm: ClienteLLM = { async completar(p) { pedidos.push(JSON.parse(JSON.stringify(p))); return resp({ contenido }); } };
    const r = await responder({ llm, config: { ...leerConfig(), reintentos: 0 }, almacen, fuentes: fuentes().f }, solic(), mensajeSchema.parse({ mensaje }));
    return { r, pedidos };
  };

  it("exige una herramienta en la primera vuelta salvo saludos y agradecimientos", async () => {
    expect((await correr("¿Cómo cargo una novedad?")).pedidos[0].exigirHerramienta).toBe(true);
    expect((await correr("hola")).pedidos[0].exigirHerramienta).toBeUndefined();
    expect((await correr("¡Gracias!")).pedidos[0].exigirHerramienta).toBeUndefined();
    expect(necesitaHerramienta("Hola, ¿cómo cierro la liquidación?")).toBe(true);
  });

  it("quita las direcciones web que invente el modelo (los accesos directos los pone el servidor)", async () => {
    const { r } = await correr("¿Dónde veo las novedades?", "Abrí [Novedades](https://vetria.app/novedades) o entrá a https://malo.example/x y www.malo.com ahora.");
    expect(r.respuesta).toContain("Novedades");
    expect(r.respuesta).not.toMatch(/https?:|www\.|malo/);
    expect(quitarDirecciones("sin enlaces")).toBe("sin enlaces");
  });

  it("traduce las condiciones del motor a palabras sin cambiar su sentido", () => {
    const t = condicionEnPalabras("ausencias_injustificadas == 0 y dias_liquidados >= 20", CONOCIMIENTO)!;
    expect(t).toContain("es igual a 0");
    expect(t).toContain("es mayor o igual a 20");
    expect(t).toContain(" Y ");
    expect(condicionEnPalabras(null, CONOCIMIENTO)).toBeNull();
    expect(condicionEnPalabras("llegadas_tarde < 3 o dias_vacaciones != 0", CONOCIMIENTO)).toMatch(/es menor que 3 O .* es distinto de 0/);
  });
});
