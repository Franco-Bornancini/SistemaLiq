import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

// Encabezado de pantalla (E6): título grande y firme, una línea de apoyo en
// gris y, a la derecha, la acción principal de la pantalla. El Layout lo
// dibuja solo para todas las pantallas; la acción principal la declara cada
// pantalla con <AccionPagina> (por ejemplo «Nueva persona»), así queda siempre
// en el mismo lugar. En celular el botón pasa debajo del título, a todo el ancho.

const SlotAccionContexto = React.createContext<HTMLElement | null>(null);

export function ProveedorAccionPagina({ slot, children }: { slot: HTMLElement | null; children: React.ReactNode }) {
  return <SlotAccionContexto.Provider value={slot}>{children}</SlotAccionContexto.Provider>;
}

// Lo que se pone adentro sube al encabezado (a la derecha del título). Si por
// algún motivo el encabezado no está, se dibuja en el lugar donde se la puso.
export function AccionPagina({ children }: { children: React.ReactNode }) {
  const slot = React.useContext(SlotAccionContexto);
  if (!slot) return <>{children}</>;
  return createPortal(children, slot);
}

export function EncabezadoPagina({
  titulo,
  apoyo,
  slotRef,
  ayuda,
  className,
}: {
  titulo: string;
  apoyo?: string | null;
  slotRef?: React.Ref<HTMLDivElement>;
  /** Botón de ayuda (AyudaModulo), a la derecha del título. */
  ayuda?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6", className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-heading text-xl font-bold text-brand-navy sm:text-titulo">{titulo}</h1>
          {ayuda}
        </div>
        {apoyo && <p className="mt-1 max-w-3xl text-base text-text-3">{apoyo}</p>}
      </div>
      {/* Vacío = no ocupa lugar: solo se ve cuando una pantalla declara su acción. */}
      <div ref={slotRef} className="flex shrink-0 flex-wrap items-center gap-3 empty:hidden max-sm:[&>*]:w-full" />
    </div>
  );
}
