import * as React from "react";
import { cn } from "@/lib/utils";
import { useRegistrarPestana } from "@/ayuda/contexto";

// Pestañas accesibles: role tablist/tab, flechas izquierda/derecha (y Inicio/
// Fin) para moverse y un solo tab en el orden de tabulación. El contenido de
// cada pestaña lo dibuja quien lo usa (conviene role="tabpanel" con
// aria-labelledby={`tab-${id}`}).
export function Tabs<T extends string>({
  pestanias,
  activa,
  onCambiar,
  ariaLabel,
  className,
}: {
  pestanias: { id: T; label: React.ReactNode }[];
  activa: T;
  onCambiar: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  useRegistrarPestana(activa); // la ayuda de la pantalla se adapta a la pestaña activa

  function irA(destino: number) {
    const p = pestanias[destino];
    if (!p) return;
    onCambiar(p.id);
    refs.current[p.id]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const n = pestanias.length;
    let destino: number | null = null;
    if (e.key === "ArrowRight") destino = (i + 1) % n;
    else if (e.key === "ArrowLeft") destino = (i - 1 + n) % n;
    else if (e.key === "Home") destino = 0;
    else if (e.key === "End") destino = n - 1;
    if (destino === null) return;
    e.preventDefault();
    irA(destino);
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className={cn("flex shrink-0 gap-6 overflow-x-auto overflow-y-hidden border-b border-divider", className)}>
      {pestanias.map((p, i) => {
        const esActiva = activa === p.id;
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[p.id] = el;
            }}
            id={`tab-${p.id}`}
            data-ayuda={`pestana-${p.id}`}
            type="button"
            role="tab"
            aria-selected={esActiva}
            tabIndex={esActiva ? 0 : -1}
            onClick={() => onCambiar(p.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "relative min-h-12 shrink-0 px-1 text-sm font-semibold whitespace-nowrap transition-colors",
              esActiva ? "text-brand-primary" : "text-text-secondary hover:text-text-primary"
            )}
          >
            {p.label}
            {esActiva && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-brand-primary" />}
          </button>
        );
      })}
    </div>
  );
}
