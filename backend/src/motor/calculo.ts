// calcularLegajo: función pura. Sin base de datos, sin reloj, sin azar.
import { Decimal, MODOS_REDONDEO, aDecimal, aTexto, redondear } from "./decimal";
import { ordenTopologico } from "./dependencias";
import { ErrorMotor } from "./errores";
import { evaluar } from "./formula/evaluador";
import { parsearFormula, variablesDe, type Nodo } from "./formula/parser";
import { TIPOS_CONCEPTO } from "./tipos";
import type { ConceptoOmitido, ConceptoRegla, EntradasLegajo, ItemCalculado, ReglasCalculo, ResultadoLegajo } from "./tipos";
import { BASES_CATALOGO, VARIABLES_ENTRADA, clasificarVariable } from "./variables";

const RE_CODIGO = /^[0-9][A-Za-z0-9_]*$/;
const CERO = new Decimal(0);

type Campo = "condicion" | "formulaCantidad" | "formula";

interface Compilado {
  regla: ConceptoRegla;
  condicion: Nodo | null;
  cantidad: Nodo | null;
  formula: Nodo;
  params: Map<string, Decimal>;
  /** Primera base.* que aparece en la fórmula (para el campo `base` del ítem). */
  baseVisible: string | null;
}

interface ReglasNumericas {
  legales: Map<string, Decimal>;
  escalaBasico: Decimal | null;
  escalaValores: Map<string, Decimal>;
}

export function calcularLegajo(entradas: EntradasLegajo, reglas: ReglasCalculo): ResultadoLegajo {
  const entradasDec = normalizarEntradas(entradas);
  const num = numericas(reglas);
  const compilados = compilar(reglas, num);
  const porCodigo = new Map(compilados.map((c) => [c.regla.codigo, c]));

  // --- Dependencias: declaradas + c<codigo> + base.X (todos los que integran X) ---
  const contribuyentes = new Map<string, string[]>();
  for (const c of compilados) for (const b of c.regla.bases) {
    const l = contribuyentes.get(b.base) ?? [];
    l.push(c.regla.codigo);
    contribuyentes.set(b.base, l);
  }
  const nodos = compilados.map((c) => {
    const deps = new Set<string>();
    for (const d of c.regla.dependencias) if (porCodigo.has(d)) deps.add(d); // declarada hacia un concepto ausente: solo era una pista de orden
    for (const nombre of variablesDeConcepto(c)) {
      const cl = clasificarVariable(nombre)!;
      if (cl.tipo === "concepto") deps.add(cl.codigo);
      else if (cl.tipo === "base") for (const o of contribuyentes.get(cl.clave) ?? []) deps.add(o);
    }
    return { codigo: c.regla.codigo, ordenCalculo: c.regla.ordenCalculo, dependencias: deps };
  });
  const orden = ordenTopologico(nodos);

  // --- Cálculo ---
  const importes = new Map<string, Decimal>(); // importe redondeado de cada concepto ya calculado (0 si se omitió)
  const basesAcum = new Map<string, Decimal>();
  const basesDeclaradas = new Set<string>();
  for (const c of compilados) for (const b of c.regla.bases) basesDeclaradas.add(b.base);
  for (const b of basesDeclaradas) basesAcum.set(b, CERO);

  const items: ItemCalculado[] = [];
  const omitidos: ConceptoOmitido[] = [];

  for (const codigo of orden) {
    const c = porCodigo.get(codigo)!;
    const leidas: Record<string, string> = {};
    let baseVista: Decimal | null = null;
    let cantidad: Decimal | null = null;

    const leer = (campo: Campo) => (nombre: string): Decimal => {
      const cl = clasificarVariable(nombre)!;
      let v: Decimal;
      switch (cl.tipo) {
        case "concepto": v = importes.get(cl.codigo) ?? CERO; break;
        case "param": v = c.params.get(cl.clave)!; break;
        case "legal": v = num.legales.get(cl.clave)!; break;
        case "escala": v = cl.clave === "basico" ? num.escalaBasico! : num.escalaValores.get(cl.clave)!; break;
        case "basico_escala": v = num.escalaBasico!; break;
        case "base":
          v = basesAcum.get(cl.clave) ?? CERO;
          if (baseVista === null && campo === "formula") baseVista = v;
          break;
        case "cantidad": v = cantidad!; break;
        case "entrada": {
          const dado = entradasDec.get(nombre);
          if (dado) v = dado;
          else if (VARIABLES_ENTRADA[nombre].tipo === "novedad") v = CERO;
          else throw new ErrorMotor("ENTRADA_FALTANTE", `la variable de entrada "${nombre}" no se informó para este legajo`, { variable: nombre });
          break;
        }
      }
      leidas[nombre] = aTexto(v);
      return v;
    };
    const ctx = (campo: Campo) => ({ variable: leer(campo) });
    const correr = (nodo: Nodo, campo: Campo) => {
      try { return evaluar(nodo, ctx(campo)); } catch (e) { throw e instanceof ErrorMotor ? e.conContexto(codigo, campo) : e; }
    };

    if (c.condicion) {
      const ok = correr(c.condicion, "condicion");
      if (typeof ok !== "boolean") throw new ErrorMotor("TIPO_INVALIDO", "la condición debe ser una comparación o expresión lógica", { concepto: codigo }).conContexto(codigo, "condicion");
      if (!ok) {
        omitidos.push({ codigo, motivo: "CONDICION_FALSA" });
        importes.set(codigo, CERO);
        continue;
      }
    }
    if (c.cantidad) {
      const q = correr(c.cantidad, "formulaCantidad");
      if (typeof q === "boolean") throw new ErrorMotor("TIPO_INVALIDO", "la cantidad debe ser un número").conContexto(codigo, "formulaCantidad");
      cantidad = q.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    }
    const bruto = correr(c.formula, "formula");
    if (typeof bruto === "boolean") throw new ErrorMotor("TIPO_INVALIDO", "la fórmula debe dar un número, no un booleano").conContexto(codigo, "formula");

    const importe = redondear(bruto, c.regla.decimalesRedondeo, c.regla.modoRedondeo);
    importes.set(codigo, importe);
    if (importe.isZero() && (cantidad === null || cantidad.isZero())) {
      omitidos.push({ codigo, motivo: "IMPORTE_CERO" });
      continue;
    }
    for (const b of c.regla.bases) basesAcum.set(b.base, (basesAcum.get(b.base) ?? CERO).plus(importe.times(b.signo)));

    items.push({
      codigo,
      idconcepto: c.regla.idconcepto ?? null,
      idconceptoversion: c.regla.idconceptoversion ?? null,
      descripcion: c.regla.descripcion,
      tipo: c.regla.tipo,
      imprimeRecibo: c.regla.imprimeRecibo,
      orden: items.length + 1,
      cantidad,
      base: baseVista,
      importe,
      importeSinRedondeo: bruto.toDecimalPlaces(6, Decimal.ROUND_HALF_UP),
      modoRedondeo: c.regla.modoRedondeo,
      decimalesRedondeo: c.regla.decimalesRedondeo,
      formula: c.regla.formula!,
      formulaCantidad: c.regla.formulaCantidad ?? null,
      condicion: c.regla.condicion ?? null,
      entradas: leidas,
      bases: c.regla.bases.map((b) => ({ base: b.base, signo: b.signo })),
    });
  }

  const suma = (...tipos: string[]) => items.filter((i) => tipos.includes(i.tipo)).reduce((a, i) => a.plus(i.importe), CERO);
  const remunerativo = suma("REMUNERATIVO");
  const noRemunerativo = suma("NO_REMUNERATIVO");
  const descuentos = suma("DESCUENTO", "APORTE");
  return {
    items,
    bases: [...basesAcum.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([codigo, importe]) => ({ codigo, importe })),
    totales: { remunerativo, noRemunerativo, descuentos, contribuciones: suma("CONTRIBUCION"), neto: remunerativo.plus(noRemunerativo).minus(descuentos) },
    omitidos,
    ordenCalculo: orden,
  };
}

// ---------------------------------------------------------------------------

function normalizarEntradas(entradas: EntradasLegajo): Map<string, Decimal> {
  const m = new Map<string, Decimal>();
  for (const [k, v] of Object.entries(entradas)) {
    if (!Object.prototype.hasOwnProperty.call(VARIABLES_ENTRADA, k)) {
      throw new ErrorMotor("ENTRADA_DESCONOCIDA", `"${k}" no es una variable de entrada del motor (válidas: ${Object.keys(VARIABLES_ENTRADA).join(", ")})`, { variable: k });
    }
    m.set(k, aDecimal(v, `entrada ${k}`));
  }
  return m;
}

function numericas(reglas: ReglasCalculo): ReglasNumericas {
  const mapa = (o: Record<string, string>, que: string) => new Map(Object.entries(o).map(([k, v]) => [k, aDecimal(v, `${que}.${k}`)]));
  return {
    legales: mapa(reglas.parametrosLegales ?? {}, "legal"),
    escalaBasico: reglas.escala ? aDecimal(reglas.escala.basico, "escala.basico") : null,
    escalaValores: mapa(reglas.escala?.valores ?? {}, "escala"),
  };
}

function variablesDeConcepto(c: Compilado): string[] {
  const s = new Set<string>();
  for (const n of [c.condicion, c.cantidad, c.formula]) if (n) for (const v of variablesDe(n)) s.add(v);
  return [...s];
}

function compilar(reglas: ReglasCalculo, num: ReglasNumericas): Compilado[] {
  const codigos = new Set<string>();
  const basesValidas = new Set<string>(BASES_CATALOGO);
  for (const c of reglas.conceptos) {
    if (!RE_CODIGO.test(c.codigo)) throw new ErrorMotor("REGLAS_INVALIDAS", `código de concepto inválido "${c.codigo}": tiene que empezar con un dígito y usar solo letras, números o _`, { codigo: c.codigo });
    if (codigos.has(c.codigo)) throw new ErrorMotor("REGLAS_INVALIDAS", `el código de concepto ${c.codigo} está repetido en las reglas del legajo`, { codigo: c.codigo });
    codigos.add(c.codigo);
    for (const b of c.bases) {
      if (b.signo !== 1 && b.signo !== -1) throw new ErrorMotor("REGLAS_INVALIDAS", `concepto ${c.codigo}: el signo de la base ${b.base} debe ser 1 o -1`, { codigo: c.codigo });
      basesValidas.add(b.base);
    }
  }

  return reglas.conceptos.map((c): Compilado => {
    if (!TIPOS_CONCEPTO.includes(c.tipo)) throw new ErrorMotor("REGLAS_INVALIDAS", `concepto ${c.codigo}: tipo "${c.tipo}" inválido`, { codigo: c.codigo });
    if (!MODOS_REDONDEO.includes(c.modoRedondeo)) throw new ErrorMotor("REGLAS_INVALIDAS", `concepto ${c.codigo}: modo de redondeo "${c.modoRedondeo}" inválido`, { codigo: c.codigo });
    if (!Number.isInteger(c.decimalesRedondeo) || c.decimalesRedondeo < 0 || c.decimalesRedondeo > 6) throw new ErrorMotor("REGLAS_INVALIDAS", `concepto ${c.codigo}: decimalesRedondeo debe ser un entero de 0 a 6`, { codigo: c.codigo });
    if (!c.formula || c.formula.trim() === "") throw new ErrorMotor("REGLAS_INVALIDAS", `concepto ${c.codigo}: no tiene fórmula`, { codigo: c.codigo });

    const parse = (src: string | null | undefined, campo: Campo): Nodo | null => {
      if (src === null || src === undefined || src.trim() === "") return null;
      try { return parsearFormula(src); } catch (e) { throw e instanceof ErrorMotor ? e.conContexto(c.codigo, campo) : e; }
    };
    const params = new Map(Object.entries(c.parametros ?? {}).map(([k, v]) => [k, aDecimal(v, `param.${k} del concepto ${c.codigo}`)]));
    const compilado: Compilado = {
      regla: c,
      condicion: parse(c.condicion, "condicion"),
      cantidad: parse(c.formulaCantidad, "formulaCantidad"),
      formula: parse(c.formula, "formula")!,
      params,
      baseVisible: null,
    };

    const campos: [Campo, Nodo | null][] = [["condicion", compilado.condicion], ["formulaCantidad", compilado.cantidad], ["formula", compilado.formula]];
    for (const [campo, nodo] of campos) {
      if (!nodo) continue;
      for (const nombre of variablesDe(nodo)) {
        const falla = (msg: string) => new ErrorMotor("VARIABLE_INEXISTENTE", msg, { variable: nombre }).conContexto(c.codigo, campo);
        const cl = clasificarVariable(nombre);
        if (!cl) throw falla(`la variable "${nombre}" no existe. Las válidas son c<codigo>, param.*, legal.*, escala.*, base.* y las de entrada (${Object.keys(VARIABLES_ENTRADA).join(", ")}, basico_escala)`);
        switch (cl.tipo) {
          case "concepto":
            if (!codigos.has(cl.codigo)) throw falla(`"${nombre}" usa el concepto ${cl.codigo}, que no está entre las reglas de este legajo (¿desactivado, sin versión vigente o de otro convenio?)`);
            break;
          case "param":
            if (!params.has(cl.clave)) throw falla(`el concepto no tiene el parámetro "${cl.clave}" (param.${cl.clave})`);
            break;
          case "legal":
            if (!num.legales.has(cl.clave)) throw falla(`no hay parámetro legal "${cl.clave}" vigente al ${reglas.fechaReglas}`);
            break;
          case "escala":
            if (!reglas.escala) throw falla(`"${nombre}" necesita una escala y el legajo no tiene una vigente al ${reglas.fechaReglas}`);
            if (cl.clave !== "basico" && !num.escalaValores.has(cl.clave)) throw falla(`la escala no tiene el valor "${cl.clave}"`);
            break;
          case "basico_escala":
            if (!reglas.escala) throw falla(`"basico_escala" necesita una escala y el legajo no tiene una vigente al ${reglas.fechaReglas}`);
            break;
          case "base":
            if (!basesValidas.has(cl.clave)) throw falla(`la base "${cl.clave}" no existe`);
            if (campo === "formula" && compilado.baseVisible === null) compilado.baseVisible = cl.clave;
            break;
          case "cantidad":
            if (campo !== "formula" || !compilado.cantidad) throw falla('"cantidad" solo se puede usar en la fórmula de un concepto que tenga fórmula de cantidad');
            break;
          case "entrada":
            break;
        }
      }
    }
    return compilado;
  });
}
