import * as React from "react";
import { Aviso } from "@/components/ui/aviso";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { useCarga } from "@/lib/useCarga";
import { Button } from "@/components/ui/button";
import { ayudaFormulas, type AyudaFormulas as Ayuda } from "./api";
import { EJEMPLOS, explicarFormula, type Ejemplo } from "./lenguaje";

// Ayuda del editor de fórmulas: lo que se puede escribir (docs/motor.md). Cada elemento es un botón
// que lo inserta en el campo donde está el cursor.

type Seccion = "ejemplos" | "funciones" | "variables" | "bases" | "conceptos" | "operadores";

const DESCRIPCION_FUNCION: Record<string, { firma: string; texto: string }> = {
  redondear: { firma: "redondear(x, n)", texto: "Redondea x a n decimales (n entero de 0 a 10)." },
  tope: { firma: "tope(valor, techo)", texto: "El menor de los dos: limita el valor a un techo." },
  minimo: { firma: "minimo(a, b, …)", texto: "El menor de los valores." },
  maximo: { firma: "maximo(a, b, …)", texto: "El mayor de los valores." },
  si: { firma: "si(condición, entonces, sino)", texto: "Elige una rama; solo evalúa la que corresponde, así si(dias == 0, 0, total / dias) no divide por cero." },
  abs: { firma: "abs(x)", texto: "Valor absoluto." },
};

const DESCRIPCION_PREFIJO: Record<string, string> = {
  "c<codigo>": "Importe de otro concepto, por ejemplo c0010. Vale 0 si ese concepto no aplicó.",
  "param.<clave>": "Parámetro del propio concepto (lo fija el convenio o la empresa).",
  "legal.<clave>": "Parámetro legal vigente, por ejemplo legal.smvm.",
  "escala.basico": "Básico de la escala vigente de la categoría del legajo.",
  "escala.<clave>": "Adicional de la escala de la categoría.",
  basico_escala: "Igual que escala.basico.",
  "base.<CODIGO>": "Total acumulado de una base imponible (JUBILACION, INSSJP…).",
  cantidad: "Resultado de la fórmula de cantidad del mismo concepto (solo se usa en la fórmula).",
};

const OPERADORES: Record<string, string> = {
  "+": "suma",
  "-": "resta",
  "*": "multiplicación",
  "/": "división (por cero es un error)",
  "==": "igual (se compara con dos signos =)",
  "!=": "distinto",
  "<": "menor",
  "<=": "menor o igual",
  ">": "mayor",
  ">=": "mayor o igual",
  y: "ambas condiciones (también &&)",
  o: "alguna de las dos (también ||)",
  no: "niega una condición (también !)",
};

function Item({ texto, detalle, onInsertar, insertar }: { texto: string; detalle?: string; onInsertar: (t: string) => void; insertar?: string }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onInsertar(insertar ?? texto)}
        className="flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-tint focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none"
      >
        <code className="text-xs font-semibold break-all text-brand-navy">{texto}</code>
        {detalle && <span className="text-xs text-text-secondary">{detalle}</span>}
      </button>
    </li>
  );
}

export function AyudaFormulas({ onInsertar, onEjemplo }: { onInsertar: (texto: string) => void; onEjemplo?: (e: Ejemplo) => void }) {
  const carga = useCarga(ayudaFormulas);
  const [seccion, setSeccion] = React.useState<Seccion>(onEjemplo ? "ejemplos" : "funciones");
  const [q, setQ] = React.useState("");
  const t = q.trim().toLowerCase();
  const coincide = (...campos: (string | null | undefined)[]) => !t || campos.some((c) => c?.toLowerCase().includes(t));

  if (carga.error) return <Aviso tono="aviso">No pudimos cargar la ayuda de fórmulas: {carga.error}</Aviso>;
  const a: Ayuda | undefined = carga.datos;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border-soft p-3">
      <Tabs
        ariaLabel="Qué se puede usar en una fórmula"
        activa={seccion}
        onCambiar={setSeccion}
        pestanias={[
          ...(onEjemplo ? [{ id: "ejemplos" as const, label: "Ejemplos" }] : []),
          { id: "funciones", label: "Funciones" },
          { id: "variables", label: "Variables" },
          { id: "bases", label: "Bases" },
          { id: "conceptos", label: "Conceptos" },
          { id: "operadores", label: "Operadores" },
        ]}
      />
      {(seccion === "variables" || seccion === "conceptos" || seccion === "bases") && (
        <Input aria-label="Filtrar la ayuda" placeholder="Filtrar…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {!a ? (
        <p className="text-sm text-text-secondary">Cargando la ayuda…</p>
      ) : (
        <ul className="max-h-60 overflow-y-auto" role="tabpanel" aria-labelledby={`tab-${seccion}`}>
          {seccion === "ejemplos" &&
            onEjemplo &&
            EJEMPLOS.map((e) => (
              <li key={e.titulo} className="flex flex-col gap-1 border-b border-border-soft px-2 py-2 last:border-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary">{e.titulo}</p>
                    <p className="text-xs text-text-secondary">{e.texto}</p>
                  </div>
                  <Button type="button" variant="secondary" size="sm" onClick={() => onEjemplo(e)}>
                    Usar
                  </Button>
                </div>
                <code className="text-xs break-all text-brand-navy">{e.formula}</code>
                <p className="text-xs text-text-3">Se lee: {explicarFormula(e.formula, new Map())}</p>
                {e.nota && <p className="text-xs text-warn">{e.nota}</p>}
              </li>
            ))}
          {seccion === "funciones" &&
            a.funciones.map((f) => {
              const d = DESCRIPCION_FUNCION[f.nombre];
              return <Item key={f.nombre} texto={d?.firma ?? f.nombre} detalle={d?.texto} insertar={`${f.nombre}(`} onInsertar={onInsertar} />;
            })}
          {seccion === "variables" && (
            <>
              {a.prefijos
                .filter((p) => coincide(p, DESCRIPCION_PREFIJO[p]))
                .map((p) => (
                  <Item
                    key={p}
                    texto={p}
                    detalle={DESCRIPCION_PREFIJO[p]}
                    insertar={p.includes("<") ? p.slice(0, p.indexOf("<")) : p}
                    onInsertar={onInsertar}
                  />
                ))}
              {a.variables
                .filter((v) => coincide(v.nombre, v.descripcion))
                .map((v) => (
                  <Item key={v.nombre} texto={v.nombre} detalle={v.descripcion} onInsertar={onInsertar} />
                ))}
            </>
          )}
          {seccion === "bases" &&
            a.bases
              .filter((b) => coincide(b.codigo, b.nmbase))
              .map((b) => <Item key={b.codigo} texto={`base.${b.codigo}`} detalle={b.nmbase} onInsertar={onInsertar} />)}
          {seccion === "conceptos" &&
            a.conceptos
              .filter((c) => coincide(c.codigo, c.nmconcepto))
              .map((c) => <Item key={c.idconcepto} texto={`c${c.codigo}`} detalle={c.nmconcepto} onInsertar={onInsertar} />)}
          {seccion === "operadores" && a.operadores.map((o) => <Item key={o} texto={o} detalle={OPERADORES[o]} insertar={` ${o} `} onInsertar={onInsertar} />)}
        </ul>
      )}
      <p className="text-xs text-text-3">
        Números con punto decimal (0.06), <code>verdadero</code> y <code>falso</code>. La condición tiene que dar verdadero o falso; la fórmula y la cantidad, un número.
      </p>
    </div>
  );
}
