import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { cn } from "@/lib/utils";
import { listarUsuarios } from "@/features/usuarios/api";
import { Aviso } from "@/components/ui/aviso";
import { descripcionDeRol, eliminarRol, listarPermisos, listarRoles, ROL_COLABORADOR, type Rol } from "./api";
import { RolEditor } from "./RolEditor";

// Primera oración de la descripción: en la lista alcanza para distinguir un rol de otro.
const descripcionCorta = (r: Rol) => descripcionDeRol(r.nmrol, r.permisos).split(". ")[0]!.replace(/\.$/, "") + ".";

type Seleccion = number | "nuevo" | null;

export default function RolesPage() {
  const { puede, recargarSesion } = useAuth();
  const carga = useCarga(async () => {
    const [roles, permisos, usuarios] = await Promise.all([
      listarRoles(),
      listarPermisos(),
      puede("usuarios.ver") ? listarUsuarios() : Promise.resolve(undefined),
    ]);
    return { roles, permisos, usuarios };
  });
  const [seleccion, setSeleccion] = React.useState<Seleccion>(null);
  const [irA, setIrA] = React.useState<{ a: Seleccion } | null>(null);
  const [aEliminar, setAEliminar] = React.useState<Rol | null>(null);
  const [version, setVersion] = React.useState(0);
  const pendiente = React.useRef(false);
  const marcarPendiente = React.useCallback((hay: boolean) => {
    pendiente.current = hay;
  }, []);

  // Cambiar de rol con cambios sin guardar los perdería: se confirma antes.
  function elegir(a: Seleccion) {
    if (a === seleccion) return;
    if (pendiente.current) setIrA({ a });
    else setSeleccion(a);
  }

  return (
    <EstadoCarga carga={carga}>
      {({ roles, permisos, usuarios }) => {
        const actual = seleccion === "nuevo" ? null : (roles.find((r) => r.idrol === seleccion) ?? roles[0] ?? null);
        const activo = seleccion === "nuevo" ? "nuevo" : actual?.idrol;
        return (
          <>
            {puede("roles.crear") && (
              <AccionPagina>
                <Button type="button" onClick={() => elegir("nuevo")}>
                  <Plus className="size-4" aria-hidden="true" /> Nuevo rol
                </Button>
              </AccionPagina>
            )}
            <Aviso tono="info">
              Un rol es un conjunto de permisos: define qué puede hacer cada persona. Elegí uno de la lista para ver qué incluye. Si cambiás un rol, podés elegir si el cambio le llega también a quienes ya lo tienen.
            </Aviso>
            <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
              <nav aria-label="Roles" className="card flex flex-col gap-1 p-2">
                {roles.map((r) => (
                  <button
                    key={r.idrol}
                    type="button"
                    onClick={() => elegir(r.idrol)}
                    aria-current={activo === r.idrol}
                    className={cn("flex min-h-11 flex-col items-start justify-center rounded-lg px-3 py-2 text-left", activo === r.idrol ? "bg-chip-bg" : "hover:bg-header-bg")}
                  >
                    <span className="text-sm font-semibold text-text-primary">{r.nmrol}</span>
                    <span className="text-xs text-text-secondary">{descripcionCorta(r)}</span>
                    <span className="text-xs text-text-3">
                      {r.permisos.length === 1 ? "1 permiso" : `${r.permisos.length} permisos`}
                      {r.nmrol === ROL_COLABORADOR && " · para el portal (próximamente)"}
                    </span>
                  </button>
                ))}
                {seleccion === "nuevo" && <span className="flex min-h-11 items-center rounded-lg bg-chip-bg px-3 text-sm font-semibold">Rol nuevo</span>}
                {roles.length === 0 && seleccion !== "nuevo" && <EstadoPantalla estado="vacio" titulo="No hay roles" />}
              </nav>
              {activo !== undefined && (
                <RolEditor
                  key={`${activo}:${version}`}
                  rol={actual}
                  permisos={permisos}
                  usuarios={actual && usuarios ? usuarios.filter((u) => u.idrol === actual.idrol).length : undefined}
                  onCambioPendiente={marcarPendiente}
                  onGuardado={async (idrol) => {
                    pendiente.current = false;
                    setSeleccion(idrol);
                    carga.recargar();
                    await recargarSesion();
                  }}
                  onEliminar={() => setAEliminar(actual)}
                />
              )}
            </div>

            {irA && (
              <ConfirmarModal
                titulo="¿Descartar los cambios?"
                descripcion="Hay cambios sin guardar en este rol."
                textoConfirmar="Descartar"
                onCerrar={() => setIrA(null)}
                onConfirmar={async () => {
                  pendiente.current = false;
                  setSeleccion(irA.a);
                  setVersion((v) => v + 1);
                }}
              />
            )}
            {aEliminar && (
              <ConfirmarModal
                titulo={`¿Eliminar el rol «${aEliminar.nmrol}»?`}
                descripcion="Solo se puede eliminar un rol que no tenga nadie asignado."
                textoConfirmar="Eliminar"
                onCerrar={() => setAEliminar(null)}
                onConfirmar={async () => {
                  await eliminarRol(aEliminar.idrol);
                  pendiente.current = false;
                  setSeleccion(null);
                  carga.recargar();
                }}
              />
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}
