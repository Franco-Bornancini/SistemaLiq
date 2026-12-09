import * as React from "react";
import { ApiError, mensajeDeError } from "@/lib/api";

export interface Carga<T> {
  datos: T | undefined;
  cargando: boolean;
  error: string | null;
  /** El backend respondió 403. */
  sinPermiso: boolean;
  recargar: () => void;
}

// Carga de datos de una pantalla. `deps` funciona como en useEffect. Al recargar
// se conservan los datos anteriores (no parpadea la tabla). El cambio de empresa
// activa no hace falta ponerlo: el Layout vuelve a montar la pantalla.
export function useCarga<T>(pedir: () => Promise<T>, deps: React.DependencyList = []): Carga<T> {
  const [estado, setEstado] = React.useState<Omit<Carga<T>, "recargar">>({ datos: undefined, cargando: true, error: null, sinPermiso: false });
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    let vigente = true;
    setEstado((e) => ({ ...e, cargando: true, error: null, sinPermiso: false }));
    pedir().then(
      (datos) => {
        if (vigente) setEstado({ datos, cargando: false, error: null, sinPermiso: false });
      },
      (err) => {
        if (!vigente) return;
        setEstado({
          datos: undefined,
          cargando: false,
          error: mensajeDeError(err, "No pudimos cargar los datos"),
          sinPermiso: err instanceof ApiError && err.status === 403,
        });
      }
    );
    return () => {
      vigente = false;
    };
    // `pedir` cambia en cada render: manda `deps`.
  }, [...deps, version]);

  const recargar = React.useCallback(() => setVersion((v) => v + 1), []);
  return { ...estado, recargar };
}
