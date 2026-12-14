import * as React from "react";

// Pestaña activa de la pantalla, para que la ayuda hable de lo que se está
// viendo. Las pestañas (componente Tabs) la avisan solas; el Layout la lee.

interface Valor {
  pestana: string | null;
  setPestana: (id: string | null) => void;
}

const AyudaContexto = React.createContext<Valor>({ pestana: null, setPestana: () => {} });

export function ProveedorAyuda({ children }: { children: React.ReactNode }) {
  const [pestana, setPestana] = React.useState<string | null>(null);
  const valor = React.useMemo(() => ({ pestana, setPestana }), [pestana]);
  return <AyudaContexto.Provider value={valor}>{children}</AyudaContexto.Provider>;
}

export function usePestanaAyuda() {
  return React.useContext(AyudaContexto).pestana;
}

/** Lo usan las pestañas: informa cuál está activa y se borra al desmontarse. */
export function useRegistrarPestana(id: string) {
  const { setPestana } = React.useContext(AyudaContexto);
  React.useEffect(() => {
    setPestana(id);
    return () => setPestana(null);
  }, [id, setPestana]);
}
