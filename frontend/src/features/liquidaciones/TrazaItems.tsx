import * as React from "react";
import { ChevronDown } from "lucide-react";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { formatearDecimal, formatearImporte } from "@/lib/format";
import { TIPOS_ITEM, type ItemLiquidado, type TipoItem } from "./api";

// Trazabilidad por concepto: la usan el legajo liquidado y el simulador.

export const GRUPOS: { titulo: string; tipos: TipoItem[] }[] = [
  { titulo: "Remunerativo", tipos: ["REMUNERATIVO"] },
  { titulo: "No remunerativo", tipos: ["NO_REMUNERATIVO"] },
  { titulo: "Descuentos y aportes", tipos: ["DESCUENTO", "APORTE"] },
  { titulo: "Contribuciones del empleador", tipos: ["CONTRIBUCION"] },
  { titulo: "Informativos", tipos: ["INFORMATIVO"] },
];

export const valorEntrada = (v: unknown) => (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? formatearDecimal(v) : String(v));

export function Item({ item, abierto }: { item: ItemLiquidado; abierto: boolean }) {
  const [open, setOpen] = React.useState(abierto);
  const entradas = Object.entries(item.entradas ?? {});
  return (
    <li className="border-b border-divider last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <ChevronDown className={`size-4 shrink-0 text-text-secondary transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words">{item.descripcion}</span>
          <span className="block text-xs text-text-secondary">
            {item.codigo} · {TIPOS_ITEM[item.tipo]}
            {item.cantidad && ` · cantidad ${formatearDecimal(item.cantidad)}`}
            {item.base && ` · base ${formatearImporte(item.base)}`}
            {!item.imprimeRecibo && " · no se imprime"}
          </span>
        </span>
        <span className="font-tabular text-sm font-semibold whitespace-nowrap">{formatearImporte(item.importe)}</span>
      </button>
      {open && (
        <div className="grid gap-4 bg-header-bg px-4 py-4 pl-11 text-sm sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs text-text-secondary">Fórmula</p>
            <code className="block overflow-x-auto rounded-md bg-white p-2 font-mono text-xs break-words whitespace-pre-wrap">{item.formula || "Sin fórmula (valor directo)"}</code>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-text-secondary">Valores de entrada</p>
            {entradas.length === 0 ? (
              <p>—</p>
            ) : (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {entradas.map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt className="font-mono text-xs break-all">{k}</dt>
                    <dd className="font-tabular text-right">{valorEntrada(v)}</dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-text-secondary">Bases que integra</p>
            {!item.bases?.length ? (
              <p>—</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-2">
                {item.bases.map((b) => (
                  <li key={b.base}>
                    <EstadoBadge tono={b.signo < 0 ? "aviso" : "info"}>
                      {b.signo < 0 ? "resta de" : "suma a"} {b.base}
                    </EstadoBadge>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs text-text-secondary">Importe sin redondear</p>
            <p className="font-tabular font-semibold">$ {formatearDecimal(item.importeSinRedondeo, 2)}</p>
            <p className="text-xs text-text-secondary">Importe liquidado (redondeado): {formatearImporte(item.importe)}</p>
          </div>
        </div>
      )}
    </li>
  );
}
