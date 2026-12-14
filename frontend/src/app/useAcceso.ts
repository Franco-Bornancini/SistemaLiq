import * as React from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { Acceso } from "@/app/pantallas";

/** ¿Se puede entrar a una pantalla en la empresa activa? Lo usan el menú y las rutas. */
export function useAcceso() {
  const { usuario, puede, tieneModulo, gruposCon, esEquipo, puedeVerCatalogo } = useAuth();
  return React.useCallback(
    (a: Acceso) => {
      if (a.soloCatalogo) return puedeVerCatalogo;
      if (a.catalogo && puedeVerCatalogo) return true;
      if (a.soloSuperadmin && !usuario?.esSuperadmin) return false;
      if (a.soloEquipo && !esEquipo) return false;
      if (a.gestionaGrupos && !usuario?.esSuperadmin && !usuario?.equipo?.puedeGestionarGrupos) return false;
      if (a.algunPermisoGrupo && !a.algunPermisoGrupo.some((c) => gruposCon(c)?.length !== 0)) return false;
      if (a.permiso && !puede(a.permiso)) return false;
      if (a.modulos && !a.modulos.every(tieneModulo)) return false;
      if (a.algunModulo && !a.algunModulo.some(tieneModulo)) return false;
      return true;
    },
    [usuario, puede, tieneModulo, gruposCon, esEquipo, puedeVerCatalogo]
  );
}
