import { CircleCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { descripcionDeRol, modulosFaltantes, ROL_COLABORADOR, type Rol } from "@/features/roles/api";

interface Props {
  roles: Rol[];
  /** idrol elegido, como texto ("" = ninguno). */
  valor: string;
  onCambiar: (idrol: string) => void;
  /** idrol que la persona ya tiene: siempre se puede dejar. */
  actual?: number;
  disabled?: boolean;
  /** Para el lector de pantalla. */
  etiqueta: string;
}

// Lista de roles para elegir uno, cada uno con lo que puede hacer en palabras simples.
// Explica por qué un rol no se puede elegir (permisos que uno no tiene) y avisa si lleva
// cosas de módulos que la empresa no tiene habilitados.
export function ElegirRol({ roles, valor, onCambiar, actual, disabled, etiqueta }: Props) {
  const { puede, tieneModulo } = useAuth();
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-col gap-2">
      {roles.map((r) => {
        const asignable = r.idrol === actual || r.permisos.every(puede);
        const elegido = valor === String(r.idrol);
        const sinModulo = modulosFaltantes(r.permisos, tieneModulo);
        const inactivo = disabled || !asignable;
        return (
          <button
            key={r.idrol}
            type="button"
            role="radio"
            aria-checked={elegido}
            disabled={inactivo && !elegido}
            onClick={() => !inactivo && onCambiar(String(r.idrol))}
            className={cn(
              "flex min-h-11 items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
              elegido ? "border-brand-primary bg-chip-bg" : "border-border-soft hover:bg-header-bg",
              inactivo && "cursor-not-allowed opacity-60 hover:bg-transparent"
            )}
          >
            <CircleCheck className={cn("mt-0.5 size-5 shrink-0", elegido ? "text-brand-primary" : "text-text-3")} aria-hidden="true" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold text-text-primary">{r.nmrol}</span>
              <span className="text-xs text-text-secondary">{descripcionDeRol(r.nmrol, r.permisos)}</span>
              {!asignable && <span className="text-xs text-text-secondary">No lo podés dar: incluye permisos que vos no tenés.</span>}
              {sinModulo.length > 0 && r.nmrol !== ROL_COLABORADOR && (
                <span className="text-xs text-text-secondary">Parte de lo que incluye necesita {sinModulo.join(" y ")}, que esta empresa no tiene: eso no va a funcionar hasta que Vetria lo habilite.</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
