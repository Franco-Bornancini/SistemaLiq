import { ShieldAlert } from "lucide-react";

// Estado que se muestra cuando el backend devuelve 403 al cargar una
// sección — cubre tanto al que navega directo a la URL sin tener el ítem
// en el sidebar, como a cualquier otro caso donde el permiso cambie entre
// que se cargó la sesión y que se pidió la data.
export function SinPermiso({ mensaje = "No tenés permiso para ver esta sección." }: { mensaje?: string }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 py-16 text-center">
      <ShieldAlert className="size-6 text-text-secondary" />
      <p className="text-sm text-text-secondary">{mensaje}</p>
    </div>
  );
}
