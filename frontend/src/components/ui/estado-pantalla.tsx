import * as React from "react";
import { CircleX, Inbox, RotateCw, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Los tres estados que toda lista o formulario tiene que resolver:
// cargando (esqueleto, no un spinner suelto), vacío (qué es + qué hacer) y
// error (qué pasó + Reintentar).
export function EstadoPantalla({
  estado,
  titulo,
  descripcion,
  icono,
  accion,
  onReintentar,
  filas = 3,
  className,
}: {
  estado: "cargando" | "vacio" | "error";
  titulo?: string;
  descripcion?: React.ReactNode;
  icono?: LucideIcon;
  // Botón de la acción principal del estado vacío («Nuevo artículo»).
  accion?: React.ReactNode;
  onReintentar?: () => void;
  filas?: number;
  className?: string;
}) {
  if (estado === "cargando") {
    return (
      <div role="status" aria-live="polite" className={cn("flex flex-col gap-3 p-4", className)}>
        <span className="sr-only">Cargando…</span>
        {Array.from({ length: filas }, (_, i) => (
          <div key={i} className="flex animate-pulse items-center gap-3">
            <div className="size-10 shrink-0 rounded-lg bg-pill-bg" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3.5 w-1/3 rounded bg-pill-bg" />
              <div className="h-3 w-2/3 rounded bg-pill-bg" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  const esError = estado === "error";
  const Icono = icono ?? (esError ? CircleX : Inbox);
  return (
    <div role={esError ? "alert" : "status"} className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center", className)}>
      <Icono className={cn("size-6", esError ? "text-bad" : "text-text-tenue")} aria-hidden="true" />
      <div className="flex max-w-md flex-col gap-1">
        <p className="text-sm font-semibold text-text-primary">
          {titulo ?? (esError ? "No pudimos cargar los datos" : "Todavía no hay nada para mostrar")}
        </p>
        {(descripcion || esError) && (
          <p className="text-sm text-text-secondary">{descripcion ?? "Revisá tu conexión e intentá de nuevo."}</p>
        )}
      </div>
      {esError && onReintentar && (
        <Button type="button" variant="secondary" onClick={onReintentar}>
          <RotateCw className="size-4" aria-hidden="true" /> Reintentar
        </Button>
      )}
      {!esError && accion}
    </div>
  );
}

// Estado vacío de una tabla: una fila que ocupa todo el ancho y explica qué es
// esto y cuál es el primer paso (con su botón). `texto` puede traer dos
// frases: la primera es el título y el resto, la explicación.
export function FilaVacia({
  colSpan,
  texto,
  accion,
  icono,
}: {
  colSpan: number;
  texto: string;
  accion?: React.ReactNode;
  icono?: LucideIcon;
}) {
  const corte = texto.indexOf(". ");
  const titulo = corte > 0 ? texto.slice(0, corte + 1) : texto;
  const resto = corte > 0 ? texto.slice(corte + 2) : undefined;
  return (
    <tr>
      <td colSpan={colSpan}>
        <EstadoPantalla estado="vacio" titulo={titulo} descripcion={resto} icono={icono} accion={accion} />
      </td>
    </tr>
  );
}
