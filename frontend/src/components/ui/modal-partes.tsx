import * as React from "react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

// Partes de los modales, con el mismo armado que la ficha de artículo
// (ArticuloModal): encabezado fijo, cuerpo con scroll y pie con los botones.
// Así el detalle, el alta y las acciones comparten estética. (Antes vivían en
// features/vales/ModalPartes, que ahora solo las re-exporta.)

export function ModalEncabezado({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 flex-col gap-1 border-b border-divider px-5 pt-6 pb-5 pr-14 sm:px-8 sm:pt-8 sm:pb-6 sm:pr-16", className)} {...props} />;
}

export function ModalTitulo({ className, ...props }: React.ComponentProps<typeof DialogTitle>) {
  return <DialogTitle className={cn("text-xl font-bold text-brand-navy", className)} {...props} />;
}

export function ModalDescripcion({ className, ...props }: React.ComponentProps<typeof DialogDescription>) {
  return <DialogDescription className={cn("text-sm text-text-secondary", className)} {...props} />;
}

export function ModalCuerpo({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex max-h-[65vh] min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7", className)} {...props} />;
}

export function ModalPie({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 justify-end gap-3 border-t border-divider px-5 py-4 sm:px-8 sm:py-5", className)} {...props} />;
}

// Barra de pestañas, igual a la de la ficha de artículo (y navegable con
// flechas: usa el componente Tabs).
export function ModalPestanias<T extends string>({
  pestanias,
  activa,
  onCambiar,
}: {
  pestanias: { id: T; label: string }[];
  activa: T;
  onCambiar: (id: T) => void;
}) {
  return (
    <div className="shrink-0 px-5 sm:px-8">
      <Tabs pestanias={pestanias} activa={activa} onCambiar={onCambiar} />
    </div>
  );
}
