import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { ChartNoAxesColumn, FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoPantalla, FilaVacia } from "@/components/ui/estado-pantalla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearImporte } from "@/lib/format";
import { ESTADOS_LIQUIDACION, TIPOS_ITEM, descargarExcel, listarLiquidaciones, nombreLiquidacion, resumenReporte, type LiquidacionResumen } from "../api";

function Resumen({ liq }: { liq: LiquidacionResumen }) {
  const { puede } = useAuth();
  const carga = useCarga(() => resumenReporte(liq.idliquidacion), [liq.idliquidacion]);
  const [bajando, setBajando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function exportar() {
    setError(null);
    setBajando(true);
    try {
      await descargarExcel(liq.idliquidacion, liq.periodo, liq.nro);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo exportar"));
    } finally {
      setBajando(false);
    }
  }

  return (
    <EstadoCarga carga={carga}>
      {(r) => (
        <>
          {liq.estado !== "CERRADA" && <Aviso tono="aviso">Esta liquidación está {ESTADOS_LIQUIDACION[liq.estado].texto.toLowerCase()}: las cifras son provisorias hasta que se cierre.</Aviso>}
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-text-secondary">{r.legajos} legajo(s) calculado(s)</p>
            {puede("reportes.exportar") && (
              <Button type="button" variant="secondary" onClick={exportar} disabled={bajando} className="sm:ml-auto">
                {bajando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="size-4" aria-hidden="true" />} Exportar a Excel
              </Button>
            )}
          </div>
          {puede("reportes.exportar") && <p className="-mt-2 text-xs text-text-secondary">Excel con tres hojas (legajos, conceptos y centros de costo). Los importes salen como números de Excel. La descarga queda registrada en la auditoría.</p>}
          {error && <Aviso tono="mal">{error}</Aviso>}

          <dl className="card grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-3 p-4 sm:p-5">
            {(
              [
                ["Costo laboral", r.totales.costoLaboral, true],
                ["Neto", r.totales.neto, true],
                ["Remunerativo", r.totales.remunerativo],
                ["No remunerativo", r.totales.noRemunerativo],
                ["Descuentos", r.totales.descuentos],
                ["Contribuciones", r.totales.contribuciones],
              ] as [string, string, boolean?][]
            ).map(([k, v, d]) => (
              <div key={k}>
                <dt className="text-xs text-text-secondary">{k}</dt>
                <dd className={`font-tabular whitespace-nowrap ${d ? "text-xl font-bold text-brand-navy" : "text-base font-semibold"}`}>{formatearImporte(v)}</dd>
              </div>
            ))}
          </dl>

          <section className="card overflow-x-auto" aria-label="Resumen por concepto">
            <h3 className="px-5 pt-4 text-sm font-bold text-brand-navy">Por concepto</h3>
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th className="max-sm:hidden">Tipo</th>
                  <th className="num max-sm:hidden">Legajos</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {r.porConcepto.length === 0 && <FilaVacia colSpan={4} icono={ChartNoAxesColumn} texto="No hay conceptos calculados." />}
                {r.porConcepto.map((c) => (
                  <tr key={`${c.codigo}-${c.tipo}`}>
                    <td>
                      <span className="block text-sm font-semibold">{c.descripcion}</span>
                      <span className="block text-xs text-text-secondary">
                        {c.codigo}
                        <span className="sm:hidden"> · {TIPOS_ITEM[c.tipo]} · {c.legajos} legajo(s)</span>
                      </span>
                    </td>
                    <td className="text-sm max-sm:hidden">{TIPOS_ITEM[c.tipo]}</td>
                    <td className="num text-sm max-sm:hidden">{c.legajos}</td>
                    <td className="num text-sm font-semibold whitespace-nowrap">{formatearImporte(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card overflow-x-auto" aria-label="Resumen por centro de costo">
            <h3 className="px-5 pt-4 text-sm font-bold text-brand-navy">Por centro de costo</h3>
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Centro de costo</th>
                  <th className="num max-sm:hidden">Legajos</th>
                  <th className="num max-lg:hidden">Remunerativo</th>
                  <th className="num max-md:hidden">Neto</th>
                  <th className="num">Costo laboral</th>
                </tr>
              </thead>
              <tbody>
                {r.porCentroCosto.length === 0 && <FilaVacia colSpan={5} icono={ChartNoAxesColumn} texto="No hay datos por centro de costo." />}
                {r.porCentroCosto.map((c) => (
                  <tr key={c.centroCosto}>
                    <td className="text-sm font-semibold">{c.centroCosto}</td>
                    <td className="num text-sm max-sm:hidden">{c.legajos}</td>
                    <td className="num text-sm whitespace-nowrap max-lg:hidden">{formatearImporte(c.remunerativo)}</td>
                    <td className="num text-sm whitespace-nowrap max-md:hidden">{formatearImporte(c.neto)}</td>
                    <td className="num text-sm font-semibold whitespace-nowrap">{formatearImporte(c.costoLaboral)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </EstadoCarga>
  );
}

export default function ReportesPage() {
  const [params, setParams] = useSearchParams();
  const carga = useCarga(() => listarLiquidaciones());
  return (
    <EstadoCarga carga={carga}>
      {(lista) => {
        const utiles = lista.filter((l) => l.estado !== "ANULADA" && l.calculadaAt);
        const elegida = utiles.find((l) => l.idliquidacion === params.get("liquidacion")) ?? utiles[0];
        if (!elegida) {
          return (
            <div className="card">
              <EstadoPantalla estado="vacio" icono={ChartNoAxesColumn} titulo="Todavía no hay liquidaciones calculadas" descripcion="Los reportes salen de una liquidación calculada o cerrada." />
            </div>
          );
        }
        return (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Selector
                aria-label="Liquidación"
                className="sm:w-96"
                valor={elegida.idliquidacion}
                onCambiar={(v) => setParams({ liquidacion: v }, { replace: true })}
                opciones={utiles.map((l) => ({ valor: l.idliquidacion, texto: `${nombreLiquidacion(l)} (${ESTADOS_LIQUIDACION[l.estado].texto.toLowerCase()})` }))}
              />
              <EstadoBadge tono={ESTADOS_LIQUIDACION[elegida.estado].tono}>{ESTADOS_LIQUIDACION[elegida.estado].texto}</EstadoBadge>
            </div>
            <Resumen key={elegida.idliquidacion} liq={elegida} />
          </>
        );
      }}
    </EstadoCarga>
  );
}
