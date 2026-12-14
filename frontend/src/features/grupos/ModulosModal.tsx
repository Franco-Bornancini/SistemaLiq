import * as React from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { INFO_MODULOS } from "@/app/modulos";
import { mensajeDeError } from "@/lib/api";
import { formatearFecha } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { fijarActivacion, listarActivaciones, listarModulos, vigenteHoy, type Activacion, type Modulo } from "./api";

interface Props {
  idgrupo: number;
  /** Con idempresa se administra la empresa; sin él, el grupo. */
  idempresa?: number;
  nombre: string;
  onCerrar: () => void;
  onCambio: () => void;
}

export function ModulosModal({ idgrupo, idempresa, nombre, onCerrar, onCambio }: Props) {
  const carga = useCarga(async () => {
    const [modulos, activaciones] = await Promise.all([listarModulos(), listarActivaciones(idgrupo)]);
    return { modulos, activaciones };
  });
  const [guardando, setGuardando] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function cambiar(modulo: Modulo, activo: boolean, previa: Activacion | undefined) {
    setError(null);
    setGuardando(modulo.codigo);
    // Se conserva la vigencia cargada, salvo que impida que quede activo.
    const hoy = new Date().toISOString().slice(0, 10);
    const desde = activo && previa?.desde && previa.desde.slice(0, 10) > hoy ? null : (previa?.desde ?? null);
    const hasta = activo && previa?.hasta && previa.hasta.slice(0, 10) < hoy ? null : (previa?.hasta ?? null);
    try {
      await fijarActivacion({ codigoModulo: modulo.codigo, ...(idempresa ? { idempresa } : { idgrupo }), activo, desde, hasta });
      carga.recargar();
      onCambio();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(null);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
        <ModalEncabezado>
          <ModalTitulo>Módulos de {nombre}</ModalTitulo>
          <ModalDescripcion>
            Un módulo es una parte del sistema que Vetria habilita para el cliente: si no está activo, nadie de esa empresa lo ve. {idempresa
              ? "Lo que definas acá pisa al grupo: ese módulo deja de seguir lo que diga el grupo."
              : "Vale para todas las empresas del grupo que no tengan una definición propia."}
          </ModalDescripcion>
        </ModalEncabezado>
        <ModalCuerpo className="gap-2 max-sm:max-h-none">
          {error && <Aviso tono="mal">{error}</Aviso>}
          <EstadoCarga carga={carga}>
            {({ modulos, activaciones }) => (
              <ul className="flex flex-col">
                {modulos.map((m) => {
                  const delGrupo = activaciones.find((a) => a.modulo.codigo === m.codigo && a.idgrupo === idgrupo);
                  const propia = idempresa ? activaciones.find((a) => a.modulo.codigo === m.codigo && a.idempresa === idempresa) : delGrupo;
                  const aplicable = propia ?? delGrupo;
                  const origen = !idempresa ? null : propia ? "Definido en la empresa" : delGrupo ? "Heredado del grupo" : "Sin definir";
                  return (
                    <li key={m.codigo} className="flex items-center justify-between gap-4 border-b border-divider py-3 last:border-b-0">
                      <div className="flex min-w-0 flex-col">
                        <span id={`modulo-${m.codigo}`} className="text-sm font-semibold text-text-primary">
                          {m.nmmodulo}
                        </span>
                        <span className="text-xs text-text-secondary">{INFO_MODULOS[m.codigo]?.queSirve ?? m.descripcion}</span>
                        {INFO_MODULOS[m.codigo] && (
                          <span className="text-xs text-text-3">
                            <strong className="font-semibold">Lo usa:</strong> {INFO_MODULOS[m.codigo].quienUsa} <strong className="font-semibold">Cómo:</strong> {INFO_MODULOS[m.codigo].comoSeUsa}
                          </span>
                        )}
                        <span className="text-xs text-text-3">
                          {[origen, aplicable?.desde && `desde ${formatearFecha(aplicable.desde)}`, aplicable?.hasta && `hasta ${formatearFecha(aplicable.hasta)}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <Switch
                        size="lg"
                        aria-labelledby={`modulo-${m.codigo}`}
                        checked={vigenteHoy(aplicable)}
                        disabled={guardando !== null}
                        onCheckedChange={(activo) => cambiar(m, activo, aplicable)}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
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
