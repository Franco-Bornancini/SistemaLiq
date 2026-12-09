import * as React from "react";
import { CircleX } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface PropsControl {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
}

// Error de un campo que no usa <Campo> (ícono + texto, nunca solo el borde rojo).
export function ErrorCampo({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs font-medium text-bad">
      <CircleX className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

// Campo de formulario: etiqueta + «*» si es obligatorio + ayuda + ejemplo +
// error con ícono (nunca solo el borde rojo). El «*» va pegado al final de la
// etiqueta: la ayuda guiada lo descuenta al buscar el campo por su nombre; para
// lectores de pantalla el control lleva aria-required. `children` puede ser el control
// o una función que recibe los atributos de accesibilidad a poner en él.
export function Campo({
  label,
  requerido,
  ayuda,
  ejemplo,
  error,
  htmlFor,
  children,
  className,
}: {
  label: React.ReactNode;
  requerido?: boolean;
  ayuda?: React.ReactNode;
  ejemplo?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode | ((props: PropsControl) => React.ReactNode);
  className?: string;
}) {
  const generado = React.useId();
  const id = htmlFor ?? generado;
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const describedBy = [ayuda || ejemplo ? idAyuda : null, error ? idError : null].filter(Boolean).join(" ") || undefined;
  const props: PropsControl = {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : undefined,
    "aria-required": requerido ? true : undefined,
  };
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id} className={cn("text-sm leading-5 font-semibold", error ? "text-bad" : "text-text-primary")}>
        {label}
        {requerido && (
          <span aria-hidden="true" className="text-bad">
            *
          </span>
        )}
      </Label>
      {typeof children === "function" ? children(props) : children}
      {(ayuda || ejemplo) && (
        <p id={idAyuda} className="text-xs text-text-3">
          {ayuda}
          {ayuda && ejemplo ? " " : null}
          {ejemplo}
        </p>
      )}
      {error && (
        <p id={idError} className="flex items-start gap-1.5 text-xs font-medium text-bad">
          <CircleX className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
