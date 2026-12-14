import * as React from "react";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { useCarga } from "@/lib/useCarga";
import { formatearImporte } from "@/lib/format";
import { usandoMocks, type Costo } from "./api";

function Cifra({ etiqueta, valor, destacada }: { etiqueta: string; valor: string; destacada?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{etiqueta}</dt>
      <dd className={`font-tabular whitespace-nowrap ${destacada ? "text-xl font-bold text-brand-navy" : "text-base font-semibold"}`}>{formatearImporte(valor)}</dd>
    </div>
  );
}

/** Composición del costo: neto, seguridad social, sindical, obra social, INSSJP, ART, FAL y SCVO, con lo que pone cada parte. */
export function CostoComposicion({ costo, titulo }: { costo: Costo; titulo?: string }) {
  const [verDetalle, setVerDetalle] = React.useState(false);
  return (
    <section className="card flex flex-col gap-4 p-4 sm:p-5" aria-label={titulo ?? "Costo laboral"}>
      {titulo && <h3 className="text-sm font-bold text-brand-navy">{titulo}</h3>}
      {usandoMocks && <Aviso tono="aviso">Datos de ejemplo: el backend todavía no entrega el costo (VITE_COSTO_MOCK).</Aviso>}
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-3">
        <Cifra destacada etiqueta="Costo total del empleador" valor={costo.costoTotal} />
        <Cifra destacada etiqueta="Neto del trabajador" valor={costo.neto} />
        <Cifra etiqueta="Bruto" valor={costo.bruto} />
        <Cifra etiqueta="Contribuciones" valor={costo.contribuciones} />
      </dl>
      <div className="overflow-x-auto">
        <table className="tabla-lista w-full min-w-[34rem] text-sm">
          <caption className="sr-only">Composición del costo laboral</caption>
          <thead>
            <tr>
              <th scope="col">Concepto</th>
              <th scope="col" className="num">Trabajador</th>
              <th scope="col" className="num">Empleador</th>
              <th scope="col" className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Neto que cobra</td>
              <td className="num">{formatearImporte(costo.neto)}</td>
              <td className="num">{formatearImporte("0")}</td>
              <td className="num font-semibold">{formatearImporte(costo.neto)}</td>
            </tr>
            {costo.grupos.map((f) => (
              <tr key={f.clave}>
                <td>{f.etiqueta}</td>
                <td className="num">{formatearImporte(f.trabajador)}</td>
                <td className="num">{formatearImporte(f.empleador)}</td>
                <td className="num font-semibold">{formatearImporte(f.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-divider font-bold text-brand-navy">
              <th scope="row" className="px-5 py-3 text-left">Total</th>
              <td className="num whitespace-nowrap px-5 py-3">{formatearImporte(costo.bruto)}</td>
              <td className="num whitespace-nowrap px-5 py-3">{formatearImporte(costo.contribuciones)}</td>
              <td className="num whitespace-nowrap px-5 py-3">{formatearImporte(costo.costoTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-text-secondary">
        La columna «Trabajador» suma el bruto ({formatearImporte(costo.remunerativo)} remunerativo + {formatearImporte(costo.noRemunerativo)} no remunerativo): lo que cobra más lo que se le descuenta. «Empleador» son las contribuciones.
      </p>
      {costo.detalle && costo.detalle.length > 0 && (
        <div>
          <button type="button" aria-expanded={verDetalle} onClick={() => setVerDetalle(!verDetalle)} className="min-h-11 text-sm font-semibold text-action hover:underline">
            {verDetalle ? "Ocultar" : "Ver"} aportes y contribuciones concepto por concepto
          </button>
          {verDetalle && (
            <dl className="mt-1 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {costo.detalle.map((c) => (
                <div key={`${c.codigo}-${c.lado}`} className="flex justify-between gap-3 text-sm">
                  <dt className="text-text-secondary">{c.descripcion} <span className="text-xs">({c.lado === "EMPLEADOR" ? "empleador" : "trabajador"})</span></dt>
                  <dd className="font-tabular whitespace-nowrap">{formatearImporte(c.importe)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </section>
  );
}

/** Carga el costo desde el backend y lo muestra. */
export function CostoPanel({ titulo, cargar, dependencias }: { titulo?: string; cargar: () => Promise<Costo>; dependencias: React.DependencyList }) {
  const carga = useCarga(cargar, dependencias);
  return <EstadoCarga carga={carga}>{(costo) => <CostoComposicion costo={costo} titulo={titulo} />}</EstadoCarga>;
}
