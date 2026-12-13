import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { TIPOS_VALOR } from "./valores";
import { TIPOS, type FilaParametro, type TipoParametro } from "./parametros";

// Lista editable de parámetros param.<clave> de un concepto: clave, tipo y valor.

export function ParametrosEditor({ filas, onCambiar, sugeridas = [] }: { filas: FilaParametro[]; onCambiar: (f: FilaParametro[]) => void; sugeridas?: string[] }) {
  const faltan = sugeridas.filter((c) => !filas.some((f) => f.clave.trim() === c));
  const set = (i: number, parte: Partial<FilaParametro>) => onCambiar(filas.map((f, j) => (j === i ? { ...f, ...parte } : f)));
  return (
    <div className="flex flex-col gap-3">
      {faltan.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-text-secondary">La fórmula usa parámetros sin valor:</span>
          {faltan.map((c) => (
            <Button key={c} type="button" variant="secondary" size="sm" onClick={() => onCambiar([...filas, { clave: c, tipo: "IMPORTE", valor: "" }])}>
              <Plus className="size-4" aria-hidden="true" /> {c}
            </Button>
          ))}
        </div>
      )}
      {filas.length === 0 && <p className="text-sm text-text-secondary">Sin parámetros.</p>}
      {filas.map((f, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_9rem_1fr_auto] sm:items-center">
          <Input aria-label="Nombre del parámetro" placeholder="nombre (ej. monto)" autoComplete="off" value={f.clave} onChange={(e) => set(i, { clave: e.target.value })} />
          <Selector
            aria-label="Tipo de valor"
            valor={f.tipo}
            onCambiar={(v) => set(i, { tipo: v as TipoParametro, valor: v === "BOOLEANO" ? "0" : f.tipo === "BOOLEANO" ? "" : f.valor })}
            opciones={TIPOS.map((t) => ({ valor: t, texto: TIPOS_VALOR[t] }))}
          />
          {f.tipo === "BOOLEANO" ? (
            <Selector aria-label="Valor" valor={f.valor === "1" ? "1" : "0"} onCambiar={(v) => set(i, { valor: v })} opciones={[{ valor: "1", texto: "Sí" }, { valor: "0", texto: "No" }]} />
          ) : (
            <Input
              aria-label="Valor"
              inputMode="decimal"
              placeholder={f.tipo === "PORCENTAJE" ? "ej. 1,5 (es 1,5 %)" : "valor"}
              autoComplete="off"
              value={f.valor}
              onChange={(e) => set(i, { valor: e.target.value })}
            />
          )}
          <Button type="button" variant="ghost" size="sm" aria-label={`Quitar el parámetro ${f.clave || "sin nombre"}`} onClick={() => onCambiar(filas.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="secondary" size="sm" onClick={() => onCambiar([...filas, { clave: "", tipo: "IMPORTE", valor: "" }])}>
          <Plus className="size-4" aria-hidden="true" /> Agregar parámetro
        </Button>
      </div>
    </div>
  );
}
