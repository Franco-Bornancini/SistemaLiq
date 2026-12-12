import * as React from "react";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge, type TonoEstado } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { useCarga } from "@/lib/useCarga";
import { formatearDecimal, formatearImporte, normalizarDecimal } from "@/lib/format";
import { compararConAnterior, type TipoAlerta } from "./api";

const ALERTAS: Record<TipoAlerta, { texto: string; tono: TonoEstado }> = {
  VARIACION: { texto: "Variación sobre el umbral", tono: "aviso" },
  NUEVO: { texto: "Legajo nuevo", tono: "info" },
  NO_LIQUIDADO: { texto: "No liquidado ahora", tono: "mal" },
  SIN_ANTERIOR_NETO: { texto: "Anterior en cero", tono: "aviso" },
};

export function ComparacionPanel({ id, version }: { id: string; version: number }) {
  const [texto, setTexto] = React.useState("20");
  const [umbral, setUmbral] = React.useState("20");
  const [soloAlertas, setSoloAlertas] = React.useState(false);
  const normalizado = normalizarDecimal(texto);
  const valido = normalizado !== null && /^\d+(\.\d+)?$/.test(normalizado);
  const carga = useCarga(() => compararConAnterior(id, umbral), [id, umbral, version]);

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valido) setUmbral(normalizado!);
        }}
      >
        <Campo label="Umbral de variación (%)" error={texto && !valido ? "Ingresá un número positivo" : undefined} className="w-44">
          {(p) => <Input {...p} inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} />}
        </Campo>
        <Button type="submit" variant="secondary" disabled={!valido}>
          Aplicar
        </Button>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox checked={soloAlertas} onCheckedChange={(v) => setSoloAlertas(v === true)} />
          Solo con alerta
        </label>
      </form>

      <EstadoCarga carga={carga}>
        {(c) => {
          const filas = soloAlertas ? c.filas.filter((f) => f.alerta) : c.filas;
          return (
            <>
              {!c.anterior ? (
                <Aviso tono="info">No hay una liquidación cerrada del mes anterior del mismo tipo: no hay contra qué comparar.</Aviso>
              ) : (
                <p className="text-sm text-text-secondary" role="status">
                  Contra {String(c.anterior.mes).padStart(2, "0")}/{c.anterior.anio} ·{" "}
                  <strong className={c.alertas ? "text-warn" : "text-ok"}>
                    {c.alertas} alerta{c.alertas === 1 ? "" : "s"}
                  </strong>{" "}
                  con umbral de {formatearDecimal(c.umbral)} %.
                </p>
              )}
              <div className="card overflow-x-auto" aria-busy={carga.cargando}>
                <table className="tabla-lista w-full">
                  <thead>
                    <tr>
                      <th>Legajo</th>
                      <th className="num max-sm:hidden">Neto anterior</th>
                      <th className="num">Neto actual</th>
                      <th className="num">Variación</th>
                      <th className="max-md:hidden">Alerta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.length === 0 && <FilaVacia colSpan={5} icono={Scale} texto={soloAlertas ? "No hay alertas con este umbral." : "No hay legajos para comparar."} />}
                    {filas.map((f) => {
                      const a = f.alerta ? ALERTAS[f.alerta] : null;
                      return (
                        <tr key={f.idlegajo}>
                          <td>
                            <span className="block text-sm font-semibold">{f.apellidoNombre}</span>
                            <span className="block text-xs text-text-secondary">Legajo {f.nrolegajo}</span>
                            {a && <EstadoBadge tono={a.tono} className="mt-1 md:hidden">{a.texto}</EstadoBadge>}
                          </td>
                          <td className="num text-sm whitespace-nowrap max-sm:hidden">{f.netoAnterior ? formatearImporte(f.netoAnterior) : "—"}</td>
                          <td className="num text-sm whitespace-nowrap">{f.netoActual ? formatearImporte(f.netoActual) : "—"}</td>
                          <td className="num text-sm font-semibold whitespace-nowrap">{f.variacion ? `${f.variacion.startsWith("-") ? "" : "+"}${formatearDecimal(f.variacion, 2)} %` : "—"}</td>
                          <td className="max-md:hidden">{a && <EstadoBadge tono={a.tono}>{a.texto}</EstadoBadge>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </EstadoCarga>
    </div>
  );
}
