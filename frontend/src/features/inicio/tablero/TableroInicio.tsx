import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Building2, CalendarClock, ClipboardCheck, FileClock, IdCard, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { Skeleton } from "@/components/ui/skeleton";
import { SinPermiso } from "@/components/layout/SinPermiso";
import { useAuth } from "@/contexts/AuthContext";
import { formatearDecimal } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { cn } from "@/lib/utils";
import { obtenerTablero, type PeriodoTablero, type Tablero } from "./api";
import { BarrasApiladas, BarrasHorizontales, Leyenda } from "./graficos";
import { SERIE_PRIMARIA, SERIE_SECUNDARIA } from "./series";

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const etiquetaPeriodo = (p: PeriodoTablero) => `${MESES_CORTOS[p.mes - 1]} ${String(p.anio).slice(2)}`;
const ESTADOS_NOVEDAD: Record<string, string> = { PENDIENTE: "Pendientes", CARGADA: "Cargadas", OBSERVADA: "Observadas" };

/** Importe en millones o miles para el eje; el valor exacto va en el detalle. */
function importeCorto(valor: string) {
  const n = Number(valor);
  if (n >= 1_000_000) return `$ ${(n / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`;
  if (n >= 1_000) return `$ ${Math.round(n / 1_000).toLocaleString("es-AR")} mil`;
  return `$ ${Math.round(n)}`;
}
const importeEntero = (valor: string) => `$ ${formatearDecimal(valor.split(".")[0])}`;

function Panel({ titulo, apoyo, children, className }: { titulo: string; apoyo?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("card flex flex-col gap-4 p-4 sm:p-5", className)}>
      <header>
        <h2 className="text-base font-semibold text-text-primary">{titulo}</h2>
        {apoyo && <p className="text-xs text-text-secondary">{apoyo}</p>}
      </header>
      {children}
    </section>
  );
}

function Indicador({ icono: Icono, etiqueta, valor, nota, tono }: { icono: LucideIcon; etiqueta: string; valor: number; nota?: string; tono?: "mal" | "aviso" }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <div className="flex items-center gap-2 text-xs text-text-secondary">
        <Icono className="size-4 shrink-0 text-text-3" aria-hidden="true" />
        {etiqueta}
      </div>
      <span className="text-titulo font-bold tabular-nums text-text-primary">{valor.toLocaleString("es-AR")}</span>
      {nota && <span className={cn("text-xs", tono === "mal" ? "font-semibold text-bad" : tono === "aviso" ? "font-semibold text-warn" : "text-text-3")}>{nota}</span>}
    </div>
  );
}

function SinDatos({ texto }: { texto: string }) {
  return <p className="rounded-lg bg-header-bg px-3 py-6 text-center text-sm text-text-secondary">{texto}</p>;
}

function Cargando() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">Cargando el tablero…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  );
}

function Contenido({ t }: { t: Tablero }) {
  const { setEmpresaActivaId } = useAuth();
  const navigate = useNavigate();
  const entrar = (id: number) => {
    setEmpresaActivaId(id);
    navigate("/empresa");
  };
  const periodosLiq = t.liquidaciones?.porPeriodo ?? [];
  const hayLiq = periodosLiq.some((p) => p.cerradas + p.abiertas > 0);
  const periodosCosto = t.costo?.porPeriodo ?? [];
  const hayCosto = periodosCosto.some((p) => Number(p.costoTotal) > 0);
  const sinEmpresas = t.empresas.activas === 0;

  if (sinEmpresas) {
    return (
      <div className="card">
        <EstadoPantalla estado="vacio" icono={Building2} titulo="No hay empresas activas en tu cartera" descripcion={t.empresas.suspendidas > 0 ? `${t.empresas.suspendidas} suspendidas. Reactivalas o pedile al superadmin que te asigne otras.` : "Pedile al superadmin que te asigne grupos o empresas."} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador icono={Building2} etiqueta="Empresas activas" valor={t.empresas.activas} nota={`${t.empresas.tercerizadas} tercerizadas · ${t.empresas.autogestion} autogestión${t.empresas.suspendidas ? ` · ${t.empresas.suspendidas} suspendidas` : ""}`} />
        {t.legajos && <Indicador icono={IdCard} etiqueta="Legajos activos" valor={t.legajos.activos} nota="Sin fecha de egreso" />}
        {t.liquidaciones && <Indicador icono={FileClock} etiqueta="Liquidaciones abiertas" valor={t.liquidaciones.abiertas} nota={t.liquidaciones.conError > 0 ? `${t.liquidaciones.conError} con error` : "Ninguna con error"} tono={t.liquidaciones.conError > 0 ? "mal" : undefined} />}
        {t.novedades && <Indicador icono={ClipboardCheck} etiqueta="Novedades sin aprobar" valor={t.novedades.sinAprobar} nota="En períodos abiertos" tono={t.novedades.sinAprobar > 0 ? "aviso" : undefined} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {t.liquidaciones && (
          <Panel titulo="Liquidaciones por período" apoyo="Últimos 6 meses, sin anuladas">
            {hayLiq ? (
              <>
                <Leyenda series={[{ clave: "c", nombre: "Cerradas", ...SERIE_PRIMARIA }, { clave: "a", nombre: "Abiertas", ...SERIE_SECUNDARIA }]} />
                <BarrasApiladas
                  descripcion="Liquidaciones por período"
                  series={[{ clave: "c", nombre: "Cerradas", ...SERIE_PRIMARIA }, { clave: "a", nombre: "Abiertas", ...SERIE_SECUNDARIA }]}
                  columnas={periodosLiq.map((p) => ({ etiqueta: etiquetaPeriodo(p), valores: [p.cerradas, p.abiertas], total: String(p.cerradas + p.abiertas), detalle: `${p.cerradas} cerradas, ${p.abiertas} abiertas` }))}
                />
              </>
            ) : (
              <SinDatos texto="Todavía no hay liquidaciones en los últimos 6 meses." />
            )}
          </Panel>
        )}

        {t.costo && (
          <Panel titulo="Costo laboral por período" apoyo="Liquidaciones cerradas: bruto más contribuciones">
            {hayCosto ? (
              <>
                <Leyenda series={[{ clave: "b", nombre: "Bruto", ...SERIE_PRIMARIA }, { clave: "c", nombre: "Contribuciones", ...SERIE_SECUNDARIA }]} />
                <BarrasApiladas
                  descripcion="Costo laboral por período"
                  series={[{ clave: "b", nombre: "Bruto", ...SERIE_PRIMARIA }, { clave: "c", nombre: "Contribuciones", ...SERIE_SECUNDARIA }]}
                  columnas={periodosCosto.map((p) => ({ etiqueta: etiquetaPeriodo(p), valores: [Number(p.bruto), Number(p.contribuciones)], total: importeCorto(p.costoTotal), detalle: `total ${importeEntero(p.costoTotal)} (bruto ${importeEntero(p.bruto)}, contribuciones ${importeEntero(p.contribuciones)})` }))}
                />
              </>
            ) : (
              <SinDatos texto="Todavía no hay liquidaciones cerradas en los últimos 6 meses." />
            )}
          </Panel>
        )}

        {t.novedades && (
          <Panel titulo="Novedades sin aprobar" apoyo="Por estado, en períodos abiertos">
            {t.novedades.sinAprobar === 0 ? (
              <SinDatos texto="No hay novedades pendientes de aprobar." />
            ) : (
              <>
                <BarrasHorizontales descripcion="Novedades por estado" clase="bg-brand-blue" filas={t.novedades.porEstado.map((e) => ({ id: e.estado, etiqueta: ESTADOS_NOVEDAD[e.estado] ?? e.estado, valor: e.cantidad }))} />
                {t.novedades.porEmpresa.length > 0 && (
                  <div className="flex flex-col gap-3 border-t border-divider pt-4">
                    <h3 className="text-xs text-text-secondary">Empresas con más novedades</h3>
                    <BarrasHorizontales descripcion="Novedades por empresa" clase="bg-brand-blue" filas={t.novedades.porEmpresa.map((e) => ({ id: e.idempresa, etiqueta: e.nmempresa, apoyo: e.nmgrupo, valor: e.cantidad }))} />
                  </div>
                )}
              </>
            )}
          </Panel>
        )}

        {t.legajos && (
          <Panel titulo="Legajos por empresa" apoyo="Las 5 con más legajos activos">
            {t.legajos.porEmpresa.length === 0 ? (
              <SinDatos texto="Todavía no hay legajos activos." />
            ) : (
              <BarrasHorizontales descripcion="Legajos activos por empresa" filas={t.legajos.porEmpresa.map((e) => ({ id: e.idempresa, etiqueta: e.nmempresa, apoyo: e.nmgrupo, valor: e.activos }))} />
            )}
          </Panel>
        )}
      </div>

      <Panel titulo="Para atender" apoyo="Empresas con algo pendiente, lo más urgente primero">
        {t.atencion.length === 0 ? (
          <SinDatos texto="Nada pendiente: todas las empresas están al día." />
        ) : (
          <ul className="flex flex-col divide-y divide-divider">
            {t.atencion.map((a) => (
              <li key={a.idempresa} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text-primary">{a.nmempresa}</p>
                  <p className="truncate text-xs text-text-secondary">{a.nmgrupo}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {a.conError > 0 && <EstadoBadge tono="mal" icono={AlertTriangle}>{a.conError === 1 ? "1 liquidación con error" : `${a.conError} liquidaciones con error`}</EstadoBadge>}
                  {a.sinLiquidarAlDia && <EstadoBadge tono="aviso" icono={CalendarClock}>Sin liquidar al mes anterior</EstadoBadge>}
                  {a.novedadesSinAprobar > 0 && <EstadoBadge tono="info" icono={ClipboardCheck}>{a.novedadesSinAprobar} novedades sin aprobar</EstadoBadge>}
                  <Button type="button" variant="secondary" onClick={() => entrar(a.idempresa)} aria-label={`Entrar a ${a.nmempresa}`}>
                    Entrar <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** Tablero de métricas del equipo de Vetria. Los widgets sin permiso no se muestran. */
export default function TableroInicio() {
  const carga = useCarga(obtenerTablero);
  if (carga.sinPermiso) return <SinPermiso mensaje={carga.error ?? undefined} />;
  if (carga.error) {
    return (
      <div className="card">
        <EstadoPantalla estado="error" descripcion={carga.error} onReintentar={carga.recargar} />
      </div>
    );
  }
  if (carga.datos === undefined) return <Cargando />;
  return <Contenido t={carga.datos} />;
}
