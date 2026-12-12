import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronDown, ChevronLeft, FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearCuit, formatearDecimal, formatearImporte } from "@/lib/format";
import { ESTADOS_LEGAJO, TIPOS_ITEM, descargarReciboPdf, detalleLegajoLiquidado, obtenerLiquidacion, type ItemLiquidado, type LegajoLiquidadoDetalle, type TipoItem } from "./api";

const GRUPOS: { titulo: string; tipos: TipoItem[] }[] = [
  { titulo: "Remunerativo", tipos: ["REMUNERATIVO"] },
  { titulo: "No remunerativo", tipos: ["NO_REMUNERATIVO"] },
  { titulo: "Descuentos y aportes", tipos: ["DESCUENTO", "APORTE"] },
  { titulo: "Contribuciones del empleador", tipos: ["CONTRIBUCION"] },
  { titulo: "Informativos", tipos: ["INFORMATIVO"] },
];

const valorEntrada = (v: unknown) => (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? formatearDecimal(v) : String(v));

function Item({ item, abierto }: { item: ItemLiquidado; abierto: boolean }) {
  const [open, setOpen] = React.useState(abierto);
  const entradas = Object.entries(item.entradas ?? {});
  return (
    <li className="border-b border-divider last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <ChevronDown className={`size-4 shrink-0 text-text-secondary transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words">{item.descripcion}</span>
          <span className="block text-xs text-text-secondary">
            {item.codigo} · {TIPOS_ITEM[item.tipo]}
            {item.cantidad && ` · cantidad ${formatearDecimal(item.cantidad)}`}
            {item.base && ` · base ${formatearImporte(item.base)}`}
            {!item.imprimeRecibo && " · no se imprime"}
          </span>
        </span>
        <span className="font-tabular text-sm font-semibold whitespace-nowrap">{formatearImporte(item.importe)}</span>
      </button>
      {open && (
        <div className="grid gap-4 bg-header-bg px-4 py-4 pl-11 text-sm sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs text-text-secondary">Fórmula</p>
            <code className="block overflow-x-auto rounded-md bg-white p-2 font-mono text-xs break-words whitespace-pre-wrap">{item.formula || "Sin fórmula (valor directo)"}</code>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-text-secondary">Valores de entrada</p>
            {entradas.length === 0 ? (
              <p>—</p>
            ) : (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {entradas.map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt className="font-mono text-xs break-all">{k}</dt>
                    <dd className="font-tabular text-right">{valorEntrada(v)}</dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-text-secondary">Bases que integra</p>
            {!item.bases?.length ? (
              <p>—</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-2">
                {item.bases.map((b) => (
                  <li key={b.base}>
                    <EstadoBadge tono={b.signo < 0 ? "aviso" : "info"}>
                      {b.signo < 0 ? "resta de" : "suma a"} {b.base}
                    </EstadoBadge>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs text-text-secondary">Importe sin redondear</p>
            <p className="font-tabular font-semibold">$ {formatearDecimal(item.importeSinRedondeo, 2)}</p>
            <p className="text-xs text-text-secondary">Importe liquidado (redondeado): {formatearImporte(item.importe)}</p>
          </div>
        </div>
      )}
    </li>
  );
}

function Contenido({ idLiq, ll }: { idLiq: string; ll: LegajoLiquidadoDetalle }) {
  const { puede } = useAuth();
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
