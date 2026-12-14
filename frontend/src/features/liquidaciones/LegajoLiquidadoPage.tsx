import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearCuit, formatearImporte } from "@/lib/format";
import { ESTADOS_LEGAJO, descargarReciboPdf, detalleLegajoLiquidado, obtenerLiquidacion, type LegajoLiquidadoDetalle } from "./api";
import { GRUPOS, Item, valorEntrada } from "./TrazaItems";
import { CostoPanel } from "@/features/costo/CostoPanel";
import { costoDeLegajoLiquidado } from "@/features/costo/api";

function Contenido({ idLiq, ll }: { idLiq: string; ll: LegajoLiquidadoDetalle }) {
  const { puede, tieneModulo } = useAuth();
  const liq = useCarga(() => obtenerLiquidacion(idLiq), [idLiq]);
  const [todos, setTodos] = React.useState(false);
  const [gen, setGen] = React.useState(0);
  const [bajando, setBajando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const e = ESTADOS_LEGAJO[ll.estado];
  const cerrada = liq.datos?.estado === "CERRADA";
  const entradas = Object.entries(ll.entradas ?? {});

  async function bajar() {
    if (!ll.recibo) return;
    setError(null);
    setBajando(true);
    try {
      await descargarReciboPdf(idLiq, ll.idliquidacionlegajo, ll.recibo.numero);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo descargar el recibo"));
    } finally {
      setBajando(false);
    }
  }

  const totales: [string, string][] = [
    ["Remunerativo", ll.totalRemunerativo],
    ["No remunerativo", ll.totalNoRemunerativo],
    ["Descuentos", ll.totalDescuentos],
    ["Contribuciones", ll.totalContribuciones],
  ];

  return (
    <>
      <Link to={`/liquidaciones/${idLiq}`} className="-mb-2 inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-action hover:underline">
        <ChevronLeft className="size-4" aria-hidden="true" /> Volver a la liquidación
      </Link>

      <section className="card flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-brand-navy">{ll.apellidoNombre}</h2>
          <EstadoBadge tono={e.tono}>{e.texto}</EstadoBadge>
          {ll.recibo && <EstadoBadge tono={ll.recibo.estado === "GENERADO" ? "ok" : "neutro"}>Recibo nº {ll.recibo.numero}{ll.recibo.estado === "ANULADO" ? " (anulado)" : ""}</EstadoBadge>}
          {cerrada && ll.recibo?.estado === "GENERADO" && puede("recibos.ver") && (
            <Button type="button" variant="secondary" onClick={bajar} disabled={bajando} className="sm:ml-auto">
              {bajando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />} Recibo en PDF
            </Button>
          )}
        </div>
        <p className="text-xs text-text-secondary">
          Legajo {ll.nrolegajo} · CUIL {formatearCuit(ll.cuil)}
          {cerrada && ll.recibo && " · cada descarga queda registrada en la auditoría"}
        </p>
        {error && <Aviso tono="mal">{error}</Aviso>}
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-3">
          <div>
            <dt className="text-xs text-text-secondary">Neto</dt>
            <dd className="font-tabular whitespace-nowrap text-xl font-bold text-brand-navy">{formatearImporte(ll.neto)}</dd>
          </div>
          {totales.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-text-secondary">{k}</dt>
              <dd className="font-tabular whitespace-nowrap text-base font-semibold">{formatearImporte(v)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {ll.estado === "CALCULADO" && tieneModulo("REPORTES") && puede("reportes.ver") && <CostoPanel titulo="Costo laboral de esta persona" cargar={() => costoDeLegajoLiquidado(idLiq, ll.idliquidacionlegajo)} dependencias={[idLiq, ll.idliquidacionlegajo]} />}

      {ll.errores && ll.errores.length > 0 && (
        <Aviso tono="mal" titulo="Este legajo no se pudo calcular">
          <ul className="space-y-1">
            {ll.errores.map((er, i) => (
              <li key={i}>
                <strong className="font-mono">{er.codigo}</strong>: {er.mensaje}
              </li>
            ))}
          </ul>
        </Aviso>
      )}

      {ll.items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-secondary">Tocá un concepto para ver cómo se calculó.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setTodos(!todos);
              setGen(gen + 1);
            }}
          >
            {todos ? "Contraer todo" : "Expandir todo"}
          </Button>
        </div>
      )}

      {GRUPOS.map((g) => {
        const items = ll.items.filter((i) => g.tipos.includes(i.tipo));
        if (!items.length) return null;
        return (
          <section key={g.titulo} className="card overflow-hidden" aria-label={g.titulo}>
            <h3 className="border-b border-divider px-4 py-3 text-sm font-bold text-brand-navy">{g.titulo}</h3>
            <ul>
              {items.map((i) => (
                <Item key={`${gen}-${i.codigo}-${i.orden}`} item={i} abierto={todos} />
              ))}
            </ul>
          </section>
        );
      })}

      {entradas.length > 0 && (
        <section className="card p-4 sm:p-5" aria-label="Entradas del legajo">
          <h3 className="text-sm font-bold text-brand-navy">Datos que leyó el cálculo</h3>
          <p className="mb-3 text-xs text-text-secondary">Antigüedad, días, horas y novedades aprobadas que alimentaron las fórmulas.</p>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {entradas.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 text-sm">
                <dt className="font-mono text-xs break-all text-text-secondary">{k}</dt>
                <dd className="font-tabular">{valorEntrada(v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {ll.bases.length > 0 && (
        <section className="card p-4 sm:p-5" aria-label="Bases imponibles">
          <h3 className="mb-3 text-sm font-bold text-brand-navy">Totales por base</h3>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {ll.bases.map((b) => (
              <div key={b.codigoBase} className="flex justify-between gap-3 text-sm">
                <dt className="font-mono text-xs break-all text-text-secondary">{b.codigoBase}</dt>
                <dd className="font-tabular">{formatearImporte(b.importe)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}

export default function LegajoLiquidadoPage() {
  const { id, idll } = useParams();
  const carga = useCarga(() => detalleLegajoLiquidado(id!, idll!), [id, idll]);
  return <EstadoCarga carga={carga}>{(ll) => <Contenido idLiq={id!} ll={ll} />}</EstadoCarga>;
}
