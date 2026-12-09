import type * as React from "react";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { SinPermiso } from "@/components/layout/SinPermiso";
import type { Carga } from "@/lib/useCarga";

// Resuelve cargando / sin permiso / error de un useCarga y, con los datos, dibuja.
export function EstadoCarga<T>({ carga, children }: { carga: Carga<T>; children: (datos: T) => React.ReactNode }) {
  if (carga.sinPermiso) return <SinPermiso mensaje={carga.error ?? undefined} />;
  if (carga.error) {
    return (
      <div className="card">
        <EstadoPantalla estado="error" descripcion={carga.error} onReintentar={carga.recargar} />
      </div>
    );
  }
  if (carga.datos === undefined) {
    return (
      <div className="card">
        <EstadoPantalla estado="cargando" filas={5} />
      </div>
    );
  }
  return <>{children(carga.datos)}</>;
}
