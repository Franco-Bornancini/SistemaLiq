import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { PropsControl } from "@/components/ui/campo";

export interface Opcion {
  valor: string;
  texto: string;
  deshabilitada?: boolean;
}

// Lista desplegable de una sola elección, sobre el Select de Radix. Los valores
// son string (Radix no admite ""): para "todos" usar un valor como "todos".
export function Selector({
  valor,
  onCambiar,
  opciones,
  placeholder = "Elegí una opción",
  disabled,
  className,
  ...control
}: Partial<PropsControl> & {
  valor: string;
  onCambiar: (valor: string) => void;
  opciones: Opcion[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Select value={valor} onValueChange={onCambiar} disabled={disabled}>
      <SelectTrigger className={cn("w-full", className)} {...control}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper">
        {opciones.map((o) => (
          <SelectItem key={o.valor} value={o.valor} disabled={o.deshabilitada} className="min-h-10">
            {o.texto}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
