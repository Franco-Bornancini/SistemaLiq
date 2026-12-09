import { ErrorMotor, parsearFormula, variablesDe } from "../motor";
import type { Nodo } from "../motor/formula/parser";
import { BASES_CATALOGO, clasificarVariable } from "../motor/variables";

// Validación ESTÁTICA de las fórmulas al guardarlas, con el parser del motor: lo que acá pasa
// no puede romper el cálculo por sintaxis, variable inexistente o tipos mezclados. Lo que
// depende de cada legajo (parámetros cargados, escala, ciclos entre conceptos) lo sigue
// informando el motor al calcular.

export interface Expresiones {
  formula?: string | null;
  formulaCantidad?: string | null;
  condicion?: string | null;
}

export interface ContextoFormula {
  /** Código del concepto dueño de la fórmula (no puede usarse a sí mismo). */
  codigoPropio?: string;
  /** Códigos que `c<codigo>` puede nombrar desde este alcance. */
  codigosVisibles: ReadonlySet<string>;
  /** true si la fórmula de cantidad existe aunque no venga en `exps` (sobrescritura de empresa). */
  tieneCantidad?: boolean;
}

export interface ResultadoValidacion {
  errores: { campo: keyof Expresiones; mensaje: string }[];
  /** Variables usadas, sin repetir y ordenadas. */
  variables: string[];
}

type Tipo = "numero" | "booleano";

function exigir(n: Nodo, tipo: Tipo, donde: string) {
  const t = tipoDe(n);
  if (t !== tipo) throw new ErrorMotor("TIPO_INVALIDO", `${donde} espera un ${tipo} y recibió un ${t}`);
}

/** Mismas reglas de tipos que aplica el evaluador, pero sin valores. */
function tipoDe(n: Nodo): Tipo {
  switch (n.t) {
    case "num":
    case "var":
      return "numero";
    case "bool":
      return "booleano";
    case "neg":
      exigir(n.e, "numero", "el signo -");
      return "numero";
    case "no":
      exigir(n.e, "booleano", "no");
      return "booleano";
    case "bin": {
      if (n.op === "y" || n.op === "o") {
        exigir(n.l, "booleano", n.op);
        exigir(n.r, "booleano", n.op);
        return "booleano";
      }
      if (n.op === "==" || n.op === "!=") {
        if (tipoDe(n.l) !== tipoDe(n.r)) throw new ErrorMotor("TIPO_INVALIDO", `no se puede comparar un número con un booleano (${n.op})`);
        return "booleano";
      }
      exigir(n.l, "numero", n.op);
      exigir(n.r, "numero", n.op);
      return n.op === "+" || n.op === "-" || n.op === "*" || n.op === "/" ? "numero" : "booleano";
    }
    case "call": {
      if (n.fn === "si") {
        exigir(n.args[0], "booleano", "si()");
        const t = tipoDe(n.args[1]);
        exigir(n.args[2], t, "si() (las dos ramas tienen que ser del mismo tipo)");
        return t;
      }
      for (const a of n.args) exigir(a, "numero", `${n.fn}()`);
      return "numero";
    }
  }
}

export function validarFormulas(exps: Expresiones, ctx: ContextoFormula): ResultadoValidacion {
  const errores: ResultadoValidacion["errores"] = [];
  const variables = new Set<string>();
  const tieneCantidad = ctx.tieneCantidad || !!exps.formulaCantidad?.trim();

  for (const campo of ["condicion", "formulaCantidad", "formula"] as const) {
    const fuente = exps[campo];
    if (fuente === null || fuente === undefined || fuente.trim() === "") continue;
    try {
      const nodo = parsearFormula(fuente);
      for (const nombre of variablesDe(nodo)) {
        variables.add(nombre);
        const falla = (mensaje: string) => errores.push({ campo, mensaje });
        const cl = clasificarVariable(nombre);
        if (!cl) falla(`la variable "${nombre}" no existe`);
        else if (cl.tipo === "concepto" && cl.codigo === ctx.codigoPropio) falla(`el concepto no puede usarse a sí mismo (${nombre})`);
        else if (cl.tipo === "concepto" && !ctx.codigosVisibles.has(cl.codigo)) falla(`no existe un concepto con código ${cl.codigo} disponible desde este alcance (${nombre})`);
        else if (cl.tipo === "base" && !BASES_CATALOGO.includes(cl.clave)) falla(`la base "${cl.clave}" no existe`);
        else if (cl.tipo === "cantidad" && (campo !== "formula" || !tieneCantidad)) falla('"cantidad" solo se puede usar en la fórmula de un concepto que tenga fórmula de cantidad');
      }
      const esperado: Tipo = campo === "condicion" ? "booleano" : "numero";
      const t = tipoDe(nodo);
      if (t !== esperado) errores.push({ campo, mensaje: campo === "condicion" ? "la condición tiene que ser una comparación o expresión lógica" : "tiene que dar un número, no un booleano" });
    } catch (e) {
      if (!(e instanceof ErrorMotor)) throw e;
      errores.push({ campo, mensaje: e.message });
    }
  }
  return { errores, variables: [...variables].sort() };
}

/** Códigos de conceptos (`c<codigo>`) que usan las expresiones; ignora las que no se pueden parsear. */
export function conceptosUsados(...fuentes: (string | null | undefined)[]): Set<string> {
  const usados = new Set<string>();
  for (const fuente of fuentes) {
    if (!fuente?.trim()) continue;
    try {
      for (const nombre of variablesDe(parsearFormula(fuente))) {
        const cl = clasificarVariable(nombre);
        if (cl?.tipo === "concepto") usados.add(cl.codigo);
      }
    } catch {
      /* una fórmula vieja cargada a mano no tiene que impedir revisar las demás */
    }
  }
  return usados;
}
