import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { Calculator, ChevronLeft, CircleCheck, Circle, FileDown, Loader2, Lock, LockOpen, Ban, ChartNoAxesColumn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { Tabs } from "@/components/ui/tabs";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearFecha, formatearFechaHora, formatearImporte } from "@/lib/format";
import { cerrarPeriodo, listarPeriodos, nombrePeriodo } from "@/features/novedades/api";
import {
  ESTADOS_LEGAJO,
  ESTADOS_LIQUIDACION,
  TIPOS_LIQUIDACION,
  anularLiquidacion,
  calcularLiquidacion,
  descargarRecibosLote,
  obtenerLiquidacion,
  reabrirLiquidacion,
  type LiquidacionDetalle,
} from "./api";
import { CerrarLiquidacionModal, MotivoModal } from "./ModalesLiquidacion";
import { LegajosLiquidadosPanel } from "./LegajosLiquidadosPanel";
import { ComparacionPanel } from "./ComparacionPanel";
import { CostoPanel } from "@/features/costo/CostoPanel";
import { costoDeLiquidacion } from "@/features/costo/api";

type Pestania = "legajos" | "costo" | "comparacion";
type Modal = "cerrar" | "reabrir" | "anular" | "periodo" | "lote" | null;

function Cifra({ etiqueta, valor, destacada }: { etiqueta: string; valor: string; destacada?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{etiqueta}</dt>
      <dd className={`font-tabular whitespace-nowrap ${destacada ? "text-xl font-bold text-brand-navy" : "text-base font-semibold"}`}>{formatearImporte(valor)}</dd>
    </div>
  );
}

function Paso({ hecho, children }: { hecho: boolean; children: React.ReactNode }) {
  const Icono = hecho ? CircleCheck : Circle;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icono className={`mt-0.5 size-4 shrink-0 ${hecho ? "text-ok" : "text-text-3"}`} aria-hidden="true" />
      <span className={hecho ? "text-text-secondary" : "text-text-primary"}>{children}</span>
    </li>
  );
}

function Contenido({ liq, recargar }: { liq: LiquidacionDetalle; recargar: () => void }) {
  const { puede, tieneModulo } = useAuth();
  const [pestania, setPestania] = React.useState<Pestania>("legajos");
  const [modal, setModal] = React.useState<Modal>(null);
  const [version, setVersion] = React.useState(0);
  const [calculando, setCalculando] = React.useState(false);
  const [bajando, setBajando] = React.useState(false);
  const [resultado, setResultado] = React.useState<{ tono: "ok" | "mal"; texto: string } | null>(null);
  // Los períodos solo sirven para guiar el orden: si no se pueden leer, la pantalla funciona igual.
  const periodos = useCarga(listarPeriodos);
  const periodo = periodos.datos?.find((p) => p.idperiodo === liq.idperiodo);
  const cerrarModal = () => setModal(null);
  const refrescar = () => {
    recargar();
    periodos.recargar();
    setVersion((v) => v + 1);
  };

  const editable = liq.estado === "PRELIQUIDADA" || liq.estado === "REABIERTA";
  const cerrada = liq.estado === "CERRADA";
  const e = ESTADOS_LIQUIDACION[liq.estado];
  const calculada = Boolean(liq.calculadaAt);
  const periodoCerrado = liq.periodo.estado === "CERRADO";
  const sinAprobar = periodo ? (periodo.novedades.PENDIENTE ?? 0) + (periodo.novedades.CARGADA ?? 0) + (periodo.novedades.OBSERVADA ?? 0) : null;
  const conError = liq.legajos.CON_ERROR ?? 0;
  const nombre = nombrePeriodo(liq.periodo);

  async function calcular() {
    setResultado(null);
    setCalculando(true);
    try {
      const r = await calcularLiquidacion(liq.idliquidacion);
      const ok = r.legajos.CALCULADO ?? 0;
      const mal = r.legajos.CON_ERROR ?? 0;
      setResultado({ tono: "ok", texto: `Cálculo hecho: ${ok} legajo(s) calculado(s)${mal ? ` y ${mal} con error` : ""}. Neto total ${formatearImporte(r.netoTotal)}.` });
      refrescar();
    } catch (err) {
      setResultado({ tono: "mal", texto: mensajeDeError(err, "No se pudo calcular") });
    } finally {
      setCalculando(false);
    }
  }

  async function bajarLote() {
    setResultado(null);
    setBajando(true);
    try {
      await descargarRecibosLote(liq.idliquidacion, liq.periodo);
    } catch (err) {
      setResultado({ tono: "mal", texto: mensajeDeError(err, "No se pudieron descargar los recibos") });
    } finally {
      setBajando(false);
    }
  }

  return (
    <>
      <Link to="/liquidaciones" className="-mb-2 inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-action hover:underline">
        <ChevronLeft className="size-4" aria-hidden="true" /> Liquidaciones
      </Link>

      <section className="card flex flex-col gap-4 p-4 sm:p-5" aria-label="Resumen de la liquidación">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-brand-navy">
            {nombre} · {TIPOS_LIQUIDACION[liq.tipo]} · nº {liq.nro}
          </h2>
          <EstadoBadge tono={e.tono}>{e.texto}</EstadoBadge>
          <EstadoBadge tono={periodoCerrado ? "neutro" : "ok"} icono={periodoCerrado ? Lock : LockOpen}>
            Período {periodoCerrado ? "cerrado" : "abierto"}
          </EstadoBadge>
        </div>
        {liq.descripcion && <p className="text-sm text-text-secondary">{liq.descripcion}</p>}
        <p className="text-xs text-text-secondary">
          Reglas al {formatearFecha(liq.fechaReglas)}
          {liq.fechaPago && ` · pago ${formatearFecha(liq.fechaPago)}`}
          {liq.calculadaAt && ` · calculada ${formatearFechaHora(liq.calculadaAt)}`}
          {liq.cerradaAt && ` · cerrada ${formatearFechaHora(liq.cerradaAt)}`}
          {liq.versionMotor && ` · motor ${liq.versionMotor}`}
          {liq.hashReglas && ` · reglas ${liq.hashReglas.slice(0, 12)}`}
        </p>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-3">
          <Cifra destacada etiqueta="Neto" valor={liq.totales.neto} />
          <Cifra destacada etiqueta="Costo laboral" valor={liq.costoLaboral} />
          <Cifra etiqueta="Remunerativo" valor={liq.totales.remunerativo} />
          <Cifra etiqueta="No remunerativo" valor={liq.totales.noRemunerativo} />
          <Cifra etiqueta="Descuentos" valor={liq.totales.descuentos} />
          <Cifra etiqueta="Contribuciones" valor={liq.totales.contribuciones} />
        </dl>
        <p className="text-xs text-text-secondary">El costo laboral es remunerativo + no remunerativo + contribuciones. Los totales suman solo los legajos calculados.</p>
        <ul className="flex flex-wrap gap-2" aria-label="Legajos por estado">
          {(Object.keys(ESTADOS_LEGAJO) as (keyof typeof ESTADOS_LEGAJO)[]).map((k) =>
            liq.legajos[k] ? (
              <li key={k}>
                <EstadoBadge tono={ESTADOS_LEGAJO[k].tono}>
                  {liq.legajos[k]} {ESTADOS_LEGAJO[k].texto.toLowerCase()}
                  {k === "CALCULADO" && liq.legajos[k] !== 1 ? "s" : ""}
                </EstadoBadge>
              </li>
            ) : null
          )}
          {!calculada && <li className="text-sm text-text-secondary">Todavía no se calculó.</li>}
        </ul>
      </section>

      {editable && (
        <section className="card flex flex-col gap-3 p-4 sm:p-5" aria-label="Pasos para cerrar">
          <h3 className="text-sm font-bold text-brand-navy">Orden recomendado</h3>
          <ol className="flex flex-col gap-2">
            <Paso hecho={sinAprobar === 0}>
              Novedades de {nombre} aprobadas
              {sinAprobar === null ? " (no se pudo consultar su estado)" : sinAprobar > 0 ? `: faltan ${sinAprobar}. Aprobalas en Novedades antes de calcular.` : "."}
            </Paso>
            <Paso hecho={calculada}>Calcular la preliquidación (se puede repetir las veces que haga falta).</Paso>
            <Paso hecho={false}>Revisar los legajos, sus errores y la comparación con el mes anterior.</Paso>
            <Paso hecho={periodoCerrado}>Cerrar el período {nombre}, así las novedades quedan congeladas.</Paso>
            <Paso hecho={false}>Cerrar la liquidación: se numeran los recibos.</Paso>
          </ol>
        </section>
      )}

      {resultado && <Aviso tono={resultado.tono}>{resultado.texto}</Aviso>}
      {cerrada && !resultado && (
        <Aviso tono="ok" titulo="Liquidación cerrada">
          Está congelada. Para corregir algo hay que reabrirla indicando un motivo; los recibos conservan su número.
        </Aviso>
      )}
      {liq.estado === "REABIERTA" && (
        <Aviso tono="aviso" titulo="Reabierta">
          Los recibos están anulados hasta el próximo cierre. Volvé a calcular, revisá y cerrá de nuevo.
        </Aviso>
      )}
      {liq.estado === "ANULADA" && <Aviso tono="info">Esta liquidación está anulada. Para liquidar el período hay que crear otra.</Aviso>}

      <div className="flex flex-wrap gap-2">
        {editable && puede("liquidaciones.calcular") && (
          <Button type="button" onClick={calcular} disabled={calculando}>
            {calculando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Calculator className="size-4" aria-hidden="true" />}
            {calculando ? "Calculando…" : calculada ? "Volver a calcular" : "Calcular"}
          </Button>
        )}
        {editable && !periodoCerrado && puede("periodos.cerrar") && (
          <Button type="button" variant="secondary" onClick={() => setModal("periodo")}>
            <Lock className="size-4" aria-hidden="true" /> Cerrar período {nombre}
          </Button>
        )}
        {editable && puede("liquidaciones.cerrar") && (
          <Button type="button" variant="secondary" disabled={!calculada || !periodoCerrado} title={!periodoCerrado ? "Primero cerrá el período" : !calculada ? "Primero calculá" : undefined} onClick={() => setModal("cerrar")}>
            Cerrar liquidación
          </Button>
        )}
        {cerrada && puede("recibos.exportar") && (
          <Button type="button" onClick={() => setModal("lote")} disabled={bajando}>
            {bajando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileDown className="size-4" aria-hidden="true" />} Recibos en PDF
          </Button>
        )}
        {cerrada && puede("liquidaciones.reabrir") && (
          <Button type="button" variant="secondary" onClick={() => setModal("reabrir")}>
            Reabrir
          </Button>
        )}
        {editable && puede("liquidaciones.anular") && (
          <Button type="button" variant="ghost" onClick={() => setModal("anular")}>
            <Ban className="size-4" aria-hidden="true" /> Anular
          </Button>
        )}
        {tieneModulo("REPORTES") && puede("reportes.ver") && calculada && (
          <Button asChild variant="ghost">
            <Link to={`/reportes?liquidacion=${liq.idliquidacion}`}>
              <ChartNoAxesColumn className="size-4" aria-hidden="true" /> Reportes
            </Link>
          </Button>
        )}
      </div>

      <Tabs
        ariaLabel="Secciones de la liquidación"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "legajos", label: "Legajos liquidados" },
          ...(calculada ? [{ id: "costo" as const, label: "Costo laboral" }] : []),
          { id: "comparacion", label: "Comparación con el mes anterior" },
        ]}
      />
      {pestania === "legajos" && <LegajosLiquidadosPanel id={liq.idliquidacion} cerrada={cerrada} version={version} />}
      {pestania === "costo" && calculada && (
        <CostoPanel titulo="Costo laboral de la liquidación" cargar={() => costoDeLiquidacion(liq.idliquidacion)} dependencias={[liq.idliquidacion, version]} />
      )}
      {pestania === "comparacion" && <ComparacionPanel id={liq.idliquidacion} version={version} />}

      {modal === "periodo" && (
        <ConfirmarModal
          titulo={`¿Cerrar el período ${nombre}?`}
          descripcion="Las novedades quedan congeladas. Para cerrarlo tienen que estar todas aprobadas; si el backend lo rechaza, verás el motivo acá."
          textoConfirmar="Cerrar período"
          peligro={false}
          onCerrar={cerrarModal}
          onConfirmar={async () => {
            await cerrarPeriodo(liq.idperiodo);
            refrescar();
          }}
        />
      )}
      {modal === "cerrar" && (
        <CerrarLiquidacionModal
          id={liq.idliquidacion}
          conError={conError}
          onCerrar={cerrarModal}
          onCerrada={(r) => {
            setResultado({
              tono: "ok",
              texto: `Liquidación cerrada: ${r.legajos} legajo(s), ${r.recibosNuevos} recibo(s) nuevo(s)${r.recibosReemitidos ? `, ${r.recibosReemitidos} reemitido(s) con su número` : ""}${r.omitidosConError ? ` y ${r.omitidosConError} omitido(s) por error` : ""}.`,
            });
            refrescar();
          }}
          onRecalcular={calcular}
        />
      )}
      {modal === "reabrir" && (
        <MotivoModal
          titulo="Reabrir la liquidación"
          descripcion="Se guarda lo que estaba cerrado y los recibos quedan anulados hasta el próximo cierre. Conservan su número."
          textoGuardar="Reabrir"
          onCerrar={cerrarModal}
          onConfirmar={async (motivo) => {
            await reabrirLiquidacion(liq.idliquidacion, motivo);
            refrescar();
          }}
        />
      )}
      {modal === "anular" && (
        <MotivoModal
          titulo="Anular la liquidación"
          descripcion="Queda sin efecto y se podrá crear otra para el mismo período. No se puede deshacer."
          textoGuardar="Anular"
          onCerrar={cerrarModal}
          onConfirmar={async (motivo) => {
            await anularLiquidacion(liq.idliquidacion, motivo);
            refrescar();
          }}
        />
      )}
      {modal === "lote" && (
        <ConfirmarModal
          titulo="¿Descargar todos los recibos?"
          descripcion="Se baja un solo PDF con todos los recibos (hasta 300). La lectura queda registrada en la auditoría como consulta de datos sensibles. El archivo no se guarda en el navegador más que en tu descarga."
          textoConfirmar="Descargar"
          peligro={false}
          onCerrar={cerrarModal}
          onConfirmar={bajarLote}
        />
      )}
    </>
  );
}

export default function LiquidacionDetallePage() {
  const { id } = useParams();
  const carga = useCarga(() => obtenerLiquidacion(id!), [id]);
  return <EstadoCarga carga={carga}>{(liq) => <Contenido liq={liq} recargar={carga.recargar} />}</EstadoCarga>;
}
