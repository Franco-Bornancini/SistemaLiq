// Parser del lenguaje de fórmulas (descenso recursivo). Sin eval ni Function.
import { Decimal } from "../decimal";
import { ErrorMotor } from "../errores";
import { FUNCIONES } from "../variables";

export type OpBinario = "+" | "-" | "*" | "/" | "==" | "!=" | "<" | "<=" | ">" | ">=" | "y" | "o";

export type Nodo =
  | { t: "num"; v: Decimal }
  | { t: "bool"; v: boolean }
  | { t: "var"; nombre: string }
  | { t: "neg"; e: Nodo }
  | { t: "no"; e: Nodo }
  | { t: "bin"; op: OpBinario; l: Nodo; r: Nodo }
  | { t: "call"; fn: string; args: Nodo[] };

type Token = { tipo: "num" | "id" | "op" | "(" | ")" | "," | "fin"; texto: string; pos: number };

const PALABRAS_OP = new Set(["y", "o", "no"]);

function error(msg: string, fuente: string, pos: number): ErrorMotor {
  return new ErrorMotor("FORMULA_SINTAXIS", `${msg} (posición ${pos + 1} de "${fuente}")`, { fuente, pos });
}

function tokenizar(fuente: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const n = fuente.length;
  const esDigito = (c: string) => c >= "0" && c <= "9";
  const esLetra = (c: string) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
  while (i < n) {
    const c = fuente[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
    if (esDigito(c)) {
      const ini = i;
      while (i < n && esDigito(fuente[i])) i++;
      if (fuente[i] === ".") {
        i++;
        if (!(i < n && esDigito(fuente[i]))) throw error("número decimal incompleto", fuente, ini);
        while (i < n && esDigito(fuente[i])) i++;
      }
      if (i < n && (esLetra(fuente[i]) || fuente[i] === ".")) throw error("número seguido de letras o de un segundo punto", fuente, ini);
      out.push({ tipo: "num", texto: fuente.slice(ini, i), pos: ini });
      continue;
    }
    if (esLetra(c)) {
      const ini = i;
      const seg = () => { while (i < n && (esLetra(fuente[i]) || esDigito(fuente[i]))) i++; };
      seg();
      while (fuente[i] === "." && i + 1 < n && (esLetra(fuente[i + 1]) || esDigito(fuente[i + 1]))) { i++; seg(); }
      out.push({ tipo: "id", texto: fuente.slice(ini, i), pos: ini });
      continue;
    }
    const dos = fuente.slice(i, i + 2);
    if (["==", "!=", "<=", ">="].includes(dos)) { out.push({ tipo: "op", texto: dos, pos: i }); i += 2; continue; }
    if (dos === "&&") { out.push({ tipo: "op", texto: "y", pos: i }); i += 2; continue; }
    if (dos === "||") { out.push({ tipo: "op", texto: "o", pos: i }); i += 2; continue; }
    if ("+-*/<>".includes(c)) { out.push({ tipo: "op", texto: c, pos: i }); i++; continue; }
    if (c === "!") { out.push({ tipo: "op", texto: "no", pos: i }); i++; continue; }
    if (c === "(") { out.push({ tipo: "(", texto: c, pos: i }); i++; continue; }
    if (c === ")") { out.push({ tipo: ")", texto: c, pos: i }); i++; continue; }
    if (c === ",") { out.push({ tipo: ",", texto: c, pos: i }); i++; continue; }
    if (c === "=") throw error('"=" no es un operador; para comparar se usa "=="', fuente, i);
    throw error(`carácter no permitido "${c}"`, fuente, i);
  }
  out.push({ tipo: "fin", texto: "", pos: n });
  return out;
}

class Parser {
  private p = 0;
  constructor(private readonly toks: Token[], private readonly fuente: string) {}

  private get tok(): Token { return this.toks[this.p]; }
  private avanzar(): Token { return this.toks[this.p++]; }
  /** Operador lógico: el símbolo (&&, ||, !) ya viene tokenizado como "y", "o", "no". */
  private esLogico(op: "y" | "o" | "no"): boolean {
    return (this.tok.tipo === "op" || this.tok.tipo === "id") && this.tok.texto === op;
  }
  private esOp(...ops: string[]): boolean { return this.tok.tipo === "op" && ops.includes(this.tok.texto); }

  parsear(): Nodo {
    const e = this.o();
    if (this.tok.tipo !== "fin") throw error(`sobra "${this.tok.texto}"`, this.fuente, this.tok.pos);
    return e;
  }

  private o(): Nodo {
    let l = this.y();
    while (this.esLogico("o")) { this.avanzar(); l = { t: "bin", op: "o", l, r: this.y() }; }
    return l;
  }
  private y(): Nodo {
    let l = this.no();
    while (this.esLogico("y")) { this.avanzar(); l = { t: "bin", op: "y", l, r: this.no() }; }
    return l;
  }
  private no(): Nodo {
    if (this.esLogico("no")) { this.avanzar(); return { t: "no", e: this.no() }; }
    return this.cmp();
  }
  private cmp(): Nodo {
    const l = this.suma();
    if (this.esOp("==", "!=", "<", "<=", ">", ">=")) {
      const op = this.avanzar().texto as OpBinario;
      const r = this.suma();
      if (this.esOp("==", "!=", "<", "<=", ">", ">=")) throw error("no se pueden encadenar comparaciones; usar y/o", this.fuente, this.tok.pos);
      return { t: "bin", op, l, r };
    }
    return l;
  }
  private suma(): Nodo {
    let l = this.mul();
    while (this.esOp("+", "-")) { const op = this.avanzar().texto as OpBinario; l = { t: "bin", op, l, r: this.mul() }; }
    return l;
  }
  private mul(): Nodo {
    let l = this.unario();
    while (this.esOp("*", "/")) { const op = this.avanzar().texto as OpBinario; l = { t: "bin", op, l, r: this.unario() }; }
    return l;
  }
  private unario(): Nodo {
    if (this.esOp("-")) { this.avanzar(); return { t: "neg", e: this.unario() }; }
    if (this.esOp("+")) { this.avanzar(); return this.unario(); }
    return this.primario();
  }
  private primario(): Nodo {
    const t = this.tok;
    if (t.tipo === "num") { this.avanzar(); return { t: "num", v: new Decimal(t.texto) }; }
    if (t.tipo === "(") {
      this.avanzar();
      const e = this.o();
      if (this.tok.tipo !== ")") throw error('falta ")"', this.fuente, this.tok.pos);
      this.avanzar();
      return e;
    }
    if (t.tipo === "id") {
      if (PALABRAS_OP.has(t.texto)) throw error(`"${t.texto}" es una palabra reservada (operador lógico)`, this.fuente, t.pos);
      this.avanzar();
      if (t.texto === "verdadero") return { t: "bool", v: true };
      if (t.texto === "falso") return { t: "bool", v: false };
      if (this.tok.tipo === "(") return this.llamada(t);
      return { t: "var", nombre: t.texto };
    }
    if (t.tipo === "fin") throw error("la expresión termina antes de tiempo", this.fuente, t.pos);
    throw error(`no se esperaba "${t.texto}"`, this.fuente, t.pos);
  }
  private llamada(id: Token): Nodo {
    const def = Object.prototype.hasOwnProperty.call(FUNCIONES, id.texto) ? FUNCIONES[id.texto] : undefined;
    if (!def) {
      throw new ErrorMotor("FUNCION_INEXISTENTE", `la función "${id.texto}" no existe (disponibles: ${Object.keys(FUNCIONES).join(", ")})`, { funcion: id.texto });
    }
    this.avanzar(); // (
    const args: Nodo[] = [];
    if (this.tok.tipo !== ")") {
      args.push(this.o());
      while (this.tok.tipo === ",") { this.avanzar(); args.push(this.o()); }
    }
    if (this.tok.tipo !== ")") throw error('falta ")" al cerrar la llamada', this.fuente, this.tok.pos);
    this.avanzar();
    if (args.length < def.min || args.length > def.max) {
      throw new ErrorMotor("ARIDAD_INVALIDA", `${id.texto}() recibe ${def.min === def.max ? def.min : `${def.min} a ${def.max}`} argumentos y se le pasaron ${args.length}`, { funcion: id.texto });
    }
    return { t: "call", fn: id.texto, args };
  }
}

export function parsearFormula(fuente: string): Nodo {
  if (typeof fuente !== "string" || fuente.trim() === "") throw error("la fórmula está vacía", String(fuente), 0);
  return new Parser(tokenizar(fuente), fuente).parsear();
}

/** Nombres de variables que usa la expresión, sin repetir y ordenados. */
export function variablesDe(nodo: Nodo): string[] {
  const s = new Set<string>();
  const rec = (n: Nodo): void => {
    switch (n.t) {
      case "var": s.add(n.nombre); break;
      case "neg": case "no": rec(n.e); break;
      case "bin": rec(n.l); rec(n.r); break;
      case "call": n.args.forEach(rec); break;
      default: break;
    }
  };
  rec(nodo);
  return [...s].sort();
}
