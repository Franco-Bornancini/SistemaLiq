import * as React from "react";
import { Circle, CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { TONO_CLASES, tonoDesdeEstilo, type TonoEstado } from "@/components/ui/tonos";

export type { TonoEstado };

export const ICONO_TONO: Record<TonoEstado, LucideIcon> = {
  ok: CircleCheck,
  aviso: TriangleAlert,
  mal: CircleX,
  info: Info,
  neutro: Circle,
};

// Etiqueta de estado: tono + ícono + texto (nunca solo color). Compacta
// (28 px de alto) para que no se confunda con un botón, que es sólido y de 44.
export function EstadoBadge({
  tono,
  children,
  icono,
  className,
}: {
  tono: TonoEstado;
  children: React.ReactNode;
  icono?: LucideIcon;
  className?: string;
}) {
  const t = TONO_CLASES[tono];
  const Icono = icono ?? ICONO_TONO[tono];
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold whitespace-nowrap",
        t.fondo,
        t.texto,
        t.borde,
        className
      )}
    >
      <Icono className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

// Para los Estado*Badge de cada módulo: toma la cadena de clases que ya
// definen (ESTADO_*_ESTILO) y la convierte en un EstadoBadge.
export function EstadoBadgeEstilo({
  estilo,
  children,
  className,
}: {
  estilo: string | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <EstadoBadge tono={tonoDesdeEstilo(estilo)} className={className}>
      {children}
    </EstadoBadge>
  );
}
