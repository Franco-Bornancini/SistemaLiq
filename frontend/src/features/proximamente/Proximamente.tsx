import type { Pantalla } from "@/app/pantallas";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";

export function Proximamente({ pantalla }: { pantalla: Pantalla }) {
  return (
    <div className="card">
      <EstadoPantalla estado="vacio" icono={pantalla.icono} titulo="Próximamente" descripcion={`La pantalla de ${pantalla.titulo.toLowerCase()} todavía está en construcción.`} />
    </div>
  );
}
