import * as React from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila } from "@/components/ui/tabla";
import { formatearFecha } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { TIPOS_ESCALA, eliminarEscala, listarEscalas, type Categoria, type Escala } from "./api";
import { EscalaModal } from "./ModalesConvenio";
import { valorLegible } from "./valores";
import { VigenciaBadge } from "./vigencia";
import { textoRango } from "./vigencias";

function Adicionales({ valores }: { valores: Escala["valores"] }) {
  if (valores.length === 0) return <span className="text-xs text-text-secondary xl:text-sm">Sin adicionales</span>;
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {valores.map((v) => (
        <li key={v.idescalavalor}>
          <code className="text-xs break-all">escala.{v.clave}</code>
          <span className="max-xl:hidden">: </span>
          <span className="font-tabular whitespace-nowrap max-xl:block">{valorLegible({ tipoValor: v.tipoValor, valorNumerico: v.valor })}</span>
        </li>
      ))}
    </ul>
  );
}

/** Historial de escalas de una categoría: qué básico y adicionales rigen en cada tramo. */
export function EscalasHistorial({
  idconvenio,
  categoria,
  fecha,
  puedeEditar,
  onCambio,
}: {
  idconvenio: number;
  categoria: Categoria;
  /** Fecha de consulta (aaaa-mm-dd): marca el tramo que rige ese día. */
  fecha: string;
  puedeEditar: boolean;
  onCambio: () => void;
}) {
  const carga = useCarga(() => listarEscalas(idconvenio, categoria.idcategoria), [idconvenio, categoria.idcategoria]);
  const [modal, setModal] = React.useState<{ escala: Escala | null } | null>(null);
  const [baja, setBaja] = React.useState<Escala | null>(null);
  const cambio = () => {
    carga.recargar();
    onCambio();
  };

  return (
    <section className="flex flex-col gap-3" aria-label={`Escalas de ${categoria.nmcategoria}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-brand-navy">Escalas de {categoria.nmcategoria}</h2>
          <p className="text-sm text-text-secondary">Cada tramo rige entre sus fechas, ambas inclusive. Las liquidaciones cerradas no cambian.</p>
        </div>
        {puedeEditar && (
          <Button type="button" onClick={() => setModal({ escala: null })}>
            <Plus className="size-4" aria-hidden="true" /> Nueva escala
          </Button>
        )}
      </div>
      <EstadoCarga carga={carga}>
        {(escalas) => (
          <div className="card overflow-x-auto" aria-busy={carga.cargando}>
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Vigencia</th>
                  <th className="num">Básico</th>
                  <th className="max-xl:hidden">Adicionales</th>
                  <th className="max-2xl:hidden">Origen</th>
                  {puedeEditar && (
                    <th className="w-px max-sm:hidden">
                      <span className="sr-only">Acciones</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {escalas.length === 0 && <FilaVacia colSpan={puedeEditar ? 5 : 4} texto="Esta categoría todavía no tiene escalas. Sin escala vigente, la liquidación de sus legajos falla." />}
                {escalas.map((e) => (
                  <tr key={e.idescala}>
                    <td>
                      <div className="flex flex-col gap-1.5">
                        <span className="text-sm font-semibold">{textoRango(e.vigenteDesde, e.vigenteHasta)}</span>
                        {e.origen && <span className="text-xs text-text-secondary 2xl:hidden">{e.origen}</span>}
                        <span>
                          <VigenciaBadge desde={e.vigenteDesde} hasta={e.vigenteHasta} fecha={fecha} />
                        </span>
                        {puedeEditar && (
                          <div className="-ml-2.5 flex sm:hidden">
                            <AccionFila icono={Pencil} etiqueta={`Corregir la escala desde ${formatearFecha(e.vigenteDesde)}`} onClick={() => setModal({ escala: e })} />
                            <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja la escala desde ${formatearFecha(e.vigenteDesde)}`} onClick={() => setBaja(e)} />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="num">
                      <span className="font-semibold whitespace-nowrap">{valorLegible({ tipoValor: "IMPORTE", valorNumerico: e.basico })}</span>
                      <span className="block text-xs text-text-secondary">{TIPOS_ESCALA[e.tipoValor]}</span>
                      <div className="mt-2 xl:hidden">
                        <Adicionales valores={e.valores} />
                      </div>
                    </td>
                    <td className="max-xl:hidden">
                      <Adicionales valores={e.valores} />
                    </td>
                    <td className="max-2xl:hidden">{e.origen ?? "—"}</td>
                    {puedeEditar && (
                      <td className="celda-acciones max-sm:hidden">
                        <div className="flex items-center justify-end gap-1">
                          <AccionFila icono={Pencil} etiqueta={`Corregir la escala desde ${formatearFecha(e.vigenteDesde)}`} onClick={() => setModal({ escala: e })} />
                          <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja la escala desde ${formatearFecha(e.vigenteDesde)}`} onClick={() => setBaja(e)} />
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </EstadoCarga>
      {modal && (
        <EscalaModal
          idconvenio={idconvenio}
          categoria={categoria}
          escala={modal.escala}
          base={carga.datos?.[0] ?? null}
          onCerrar={() => setModal(null)}
          onGuardado={cambio}
        />
      )}
      {baja && (
        <ConfirmarModal
          titulo="Dar de baja la escala"
          descripcion={`Se da de baja el tramo ${textoRango(baja.vigenteDesde, baja.vigenteHasta)}. El tramo anterior no se reabre solo: si hace falta, corregí su fecha de fin.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarEscala(idconvenio, categoria.idcategoria, baja.idescala);
            cambio();
          }}
          onCerrar={() => setBaja(null)}
        />
      )}
    </section>
  );
}
