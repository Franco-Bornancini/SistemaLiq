import { Checkbox } from "@/components/ui/checkbox";
import type { Modulo } from "./api";

// Lista de módulos con casillas. `bloqueados` se muestran apagados con su motivo (p. ej. módulos que
// quien da el alta no tiene). Los módulos reservados del catálogo (portal, beneficios, documentos) se
// pueden marcar, pero todavía no tienen pantallas.
export function SelectorModulos({
  modulos,
  valor,
  onCambiar,
  bloqueados = {},
  disabled,
}: {
  modulos: Modulo[];
  valor: string[];
  onCambiar: (codigos: string[]) => void;
  /** código → motivo por el que no se puede elegir. */
  bloqueados?: Record<string, string>;
  disabled?: boolean;
}) {
  const marcados = new Set(valor);
  const alternar = (codigo: string, si: boolean) => onCambiar(si ? [...valor, codigo] : valor.filter((c) => c !== codigo));
  return (
    <div className="grid gap-x-4 rounded-xl border border-border-soft px-3 py-1 sm:grid-cols-2">
      {modulos.map((m) => {
        const motivo = bloqueados[m.codigo];
        return (
          <label key={m.codigo} className="flex min-h-11 items-start gap-3 py-2.5 text-sm text-text-primary" title={motivo}>
            <Checkbox className="mt-0.5" disabled={disabled || (motivo !== undefined && !marcados.has(m.codigo))} checked={marcados.has(m.codigo)} onCheckedChange={(v) => alternar(m.codigo, v === true)} />
            <span className="flex flex-col">
              <span className="font-semibold">{m.nmmodulo}</span>
              {(motivo || m.descripcion) && <span className="text-xs text-text-secondary">{motivo ?? m.descripcion}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}
