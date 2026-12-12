import * as React from "react";
import { listarConvenios } from "@/features/convenios/api";

/** Nombre de cada convenio por id, para mostrar a qué convenio pertenece un concepto. Si no se puede leer, queda vacío. */
export function useNombresConvenio() {
  const [nombres, setNombres] = React.useState<Map<number, string>>(new Map());
  React.useEffect(() => {
    let vigente = true;
    listarConvenios().then(
      (lista) => vigente && setNombres(new Map(lista.map((c) => [c.idconvenio, c.nmconvenio]))),
      () => undefined
    );
    return () => {
      vigente = false;
    };
  }, []);
  return nombres;
}
