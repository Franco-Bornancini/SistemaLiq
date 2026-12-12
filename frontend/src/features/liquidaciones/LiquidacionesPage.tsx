import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Calculator, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Selector } from "@/components/ui/selector";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { formatearFecha, formatearFechaHora } from "@/lib/format";
import { listarPeriodos, nombrePeriodo } from "@/features/novedades/api";
import { ESTADOS_LIQUIDACION, TIPOS_LIQUIDACION, listarLiquidaciones } from "./api";
import { NuevaLiquidacionModal } from "./NuevaLiquidacionModal";

export default function LiquidacionesPage() {
  const { puede } = useAuth();
  const navigate = useNavigate();
  const [idperiodo, setIdperiodo] = React.useState("todos");
  const [nueva, setNueva] = React.useState(false);
  const periodos = useCarga(listarPeriodos);
  const carga = useCarga(() => listarLiquidaciones(idperiodo === "todos" ? undefined : idperiodo), [idperiodo]);

  return (
    <>
      {puede("liquidaciones.calcular") && (
        <AccionPagina>
          <Button type="button" disabled={!periodos.datos?.length} onClick={() => setNueva(true)}>
            <Plus className="size-4" aria-hidden="true" /> Nueva liquidación
          </Button>
        </AccionPagina>
      )}

      <div className="sm:max-w-xs">
        <Selector
          aria-label="Filtrar por período"
          valor={idperiodo}
          onCambiar={setIdperiodo}
          opciones={[{ valor: "todos", texto: "Todos los períodos" }, ...(periodos.datos ?? []).map((p) => ({ valor: p.idperiodo, texto: nombrePeriodo(p) }))]}
        />
      </div>

      <EstadoCarga carga={carga}>
        {(lista) => (
          <div className="card overflow-x-auto" aria-busy={carga.cargando}>
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Liquidación</th>
                  <th className="max-sm:hidden">Estado</th>
                  <th className="max-xl:hidden">Calculada</th>
                  <th className="max-2xl:hidden">Cerrada</th>
                  <th className="max-2xl:hidden">Fecha de pago</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 && (
                  <FilaVacia
                    colSpan={6}
                    icono={Calculator}
                    texto={periodos.datos?.length ? (puede("liquidaciones.calcular") ? "Todavía no hay liquidaciones. Creá la primera con «Nueva liquidación»." : "Todavía no hay liquidaciones en esta empresa.") : "Antes de liquidar hace falta abrir un período en Novedades."}
                  />
                )}
                {lista.map((l) => {
                  const e = ESTADOS_LIQUIDACION[l.estado];
                  const href = `/liquidaciones/${l.idliquidacion}`;
                  return (
                    <FilaNavegable key={l.idliquidacion} href={href}>
                      <td>
                        <CeldaPrincipal href={href} titulo={`${nombrePeriodo(l.periodo)} · ${TIPOS_LIQUIDACION[l.tipo]}`} subtitulo={`Nº ${l.nro}${l.descripcion ? ` · ${l.descripcion}` : ""}`} />
                        <EstadoBadge tono={e.tono} className="mt-1 sm:hidden">
                          {e.texto}
                        </EstadoBadge>
                      </td>
                      <td className="max-sm:hidden">
                        <EstadoBadge tono={e.tono}>{e.texto}</EstadoBadge>
                      </td>
                      <td className="text-sm whitespace-nowrap max-xl:hidden">{l.calculadaAt ? formatearFechaHora(l.calculadaAt) : "—"}</td>
                      <td className="text-sm whitespace-nowrap max-2xl:hidden">{l.cerradaAt ? formatearFechaHora(l.cerradaAt) : "—"}</td>
                      <td className="text-sm whitespace-nowrap max-2xl:hidden">{l.fechaPago ? formatearFecha(l.fechaPago) : "—"}</td>
                      <CeldaAcciones ir />
                    </FilaNavegable>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </EstadoCarga>

      {nueva && periodos.datos && (
        <NuevaLiquidacionModal
          periodos={periodos.datos}
          idperiodoInicial={idperiodo !== "todos" ? idperiodo : undefined}
          onCerrar={() => setNueva(false)}
          onCreada={(id) => navigate(`/liquidaciones/${id}`)}
        />
      )}
    </>
  );
}
