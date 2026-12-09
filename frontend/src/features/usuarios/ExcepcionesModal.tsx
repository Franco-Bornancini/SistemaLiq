import * as React from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Aviso } from "@/components/ui/aviso";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";
import { useCarga } from "@/lib/useCarga";
import { cn } from "@/lib/utils";
import { agruparPorModulo, listarPermisos, type Rol } from "@/features/roles/api";
import { fijarExcepcion, listarExcepciones, type TipoExcepcion, type Usuario } from "./api";

const OPCIONES: { tipo: TipoExcepcion | null; texto: string }[] = [
  { tipo: null, texto: "Según rol" },
  { tipo: "ALLOW", texto: "Permitir" },
  { tipo: "DENY", texto: "Denegar" },
];

interface Props {
  usuario: Usuario;
  rol: Rol | undefined;
  onCerrar: () => void;
}

// Excepciones puntuales sobre el rol. Cada cambio se guarda al instante.
export function ExcepcionesModal({ usuario, rol, onCerrar }: Props) {
  const { usuario: yo, puede, recargarSesion } = useAuth();
  const carga = useCarga(async () => {
    const [permisos, excepciones] = await Promise.all([listarPermisos(), listarExcepciones(usuario.idusuario)]);
    return { permisos, excepciones };
  });
  const [buscar, setBuscar] = React.useState("");
  const [guardando, setGuardando] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const editable = puede("usuarios.editar");

  async function fijar(clave: string, tipo: TipoExcepcion | null) {
    setError(null);
    setGuardando(clave);
    try {
      await fijarExcepcion(usuario.idusuario, clave, tipo);
      carga.recargar();
      if (usuario.idusuario === yo?.idusuario) await recargarSesion();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(null);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[680px]">
        <ModalEncabezado>
          <ModalTitulo>Excepciones de permisos</ModalTitulo>
          <ModalDescripcion>
            {usuario.nombreCompleto || usuario.nmusuario}, rol {usuario.nmrol}. «Denegar» siempre gana sobre el rol.
          </ModalDescripcion>
        </ModalEncabezado>
        <ModalCuerpo className="gap-4 max-sm:max-h-none">
          <Input type="search" placeholder="Buscar un permiso" aria-label="Buscar un permiso" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {error && <Aviso tono="mal">{error}</Aviso>}
          <EstadoCarga carga={carga}>
            {({ permisos, excepciones }) => {
              const porClave = new Map(excepciones.map((e) => [e.clave, e.tipo]));
              const texto = buscar.trim().toLowerCase();
              const visibles = permisos.filter((p) => `${p.modulo} ${p.nmpermiso} ${p.clave}`.toLowerCase().includes(texto));
              return (
                <>
                  <p className="text-xs text-text-3">
                    {excepciones.length === 0 ? "Sin excepciones: usa solo los permisos del rol." : `Excepciones cargadas: ${excepciones.length}.`}
                  </p>
                  {visibles.length === 0 && <p className="text-sm text-text-secondary">Ningún permiso coincide con la búsqueda.</p>}
                  {agruparPorModulo(visibles).map(([modulo, lista]) => (
                    <section key={modulo} className="flex flex-col">
                      <h3 className="text-xs font-semibold text-text-secondary uppercase">{modulo}</h3>
                      {lista.map((p) => {
                        const excepcion = porClave.get(p.clave) ?? null;
                        const porRol = rol?.permisos.includes(p.clave) ?? false;
                        const efectivo = excepcion ? excepcion === "ALLOW" : porRol;
                        return (
                          <div key={p.clave} className="flex flex-col gap-2 border-b border-divider py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="text-sm text-text-primary">{p.nmpermiso}</span>
                              <EstadoBadge tono={efectivo ? "ok" : "neutro"}>{efectivo ? "Puede" : "No puede"}</EstadoBadge>
                            </div>
                            <div role="group" aria-label={p.nmpermiso} className="flex shrink-0 rounded-lg border border-ctl p-0.5">
                              {OPCIONES.map((o) => (
                                <button
                                  key={o.texto}
                                  type="button"
                                  aria-pressed={excepcion === o.tipo}
                                  // "Permitir" exige que quien lo da tenga ese permiso.
                                  disabled={!editable || guardando !== null || (o.tipo === "ALLOW" && !puede(p.clave))}
                                  onClick={() => excepcion !== o.tipo && fijar(p.clave, o.tipo)}
                                  className={cn(
                                    "min-h-9 flex-1 rounded-md px-3 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
                                    excepcion === o.tipo ? "bg-brand-primary text-white" : "text-text-secondary hover:bg-header-bg"
                                  )}
                                >
                                  {o.texto}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  ))}
                </>
              );
            }}
          </EstadoCarga>
        </ModalCuerpo>
        <ModalPie>
          <Button type="button" variant="secondary" onClick={onCerrar}>
            Cerrar
          </Button>
        </ModalPie>
      </DialogContent>
    </Dialog>
  );
}
