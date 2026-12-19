import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Building2, ClipboardCheck, Clock, FileClock, IdCard, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EstadoBadge, type TonoEstado } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { ModalidadBadge } from "@/components/ui/modalidad-badge";
import { Selector } from "@/components/ui/selector";
import { useAuth } from "@/contexts/AuthContext";
import { formatearFechaHora } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { MODALIDADES, type Modalidad } from "@/types/api";
import { obtenerCartera, type EtapaCartera, type FilaCartera } from "./api";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SIN_DATO = "No tenés el módulo que respalda este dato";

function Dato({ icono: Icono, etiqueta, valor, tono, ayuda }: { icono: typeof Users; etiqueta: string; valor: React.ReactNode; tono?: "mal" | "aviso"; ayuda?: string }) {
  return (
    <div className="flex items-start gap-2" title={ayuda}>
      <Icono className="mt-0.5 size-4 shrink-0 text-text-3" aria-hidden="true" />
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-text-secondary">{etiqueta}</span>
        <span className={tono === "mal" ? "text-sm font-semibold text-destructive" : tono === "aviso" ? "text-sm font-semibold text-warn" : "text-sm font-semibold text-text-primary"}>{valor}</span>
      </div>
    </div>
  );
}

const ETAPAS: Record<EtapaCartera, { texto: string; tono: TonoEstado; prioridad: number }> = {
  CON_ERRORES: { texto: "Liquidación con errores", tono: "mal", prioridad: 0 },
  SIN_LEGAJOS: { texto: "Sin legajos cargados", tono: "aviso", prioridad: 1 },
  SIN_PERIODO: { texto: "Sin período abierto", tono: "aviso", prioridad: 2 },
  NOVEDADES: { texto: "Novedades por aprobar", tono: "aviso", prioridad: 3 },
  LISTA_PARA_LIQUIDAR: { texto: "Lista para liquidar", tono: "info", prioridad: 4 },
  LIQUIDANDO: { texto: "Liquidación en curso", tono: "info", prioridad: 5 },
  AL_DIA: { texto: "Al día", tono: "ok", prioridad: 6 },
};
/** Lo trabado o atrasado primero: es lo que el equipo tiene que mirar. */
const urgencia = (f: FilaCartera) => (f.atrasada ? -1 : f.etapa ? ETAPAS[f.etapa].prioridad : 7);

const cantidad = (n: number | null) => (n === null ? <span title={SIN_DATO}>—</span> : n);

function Tarjeta({ fila, onEntrar, onPuestaEnMarcha }: { fila: FilaCartera; onEntrar: () => void; onPuestaEnMarcha: () => void }) {
  const periodo = fila.ultimoPeriodoLiquidado;
  return (
    <li className="card flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-text-primary">{fila.nmempresa}</h2>
          <p className="truncate text-xs text-text-secondary">{fila.nmgrupo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModalidadBadge modalidad={fila.modalidad} />
          {!fila.activa && <EstadoBadge tono="aviso">Suspendida</EstadoBadge>}
          {fila.fueraDeCartera && <EstadoBadge tono="neutro">Fuera de tu cartera</EstadoBadge>}
          {fila.atrasada && <EstadoBadge tono="mal">Atrasada</EstadoBadge>}
          {fila.etapa && <EstadoBadge tono={ETAPAS[fila.etapa].tono}>{ETAPAS[fila.etapa].texto}</EstadoBadge>}
        </div>
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label="Módulos habilitados">
        {fila.modulos.length === 0 && <li className="text-xs text-text-3">Sin módulos habilitados</li>}
        {fila.modulos.map((m) => (
          <li key={m} className="rounded-md bg-chip-bg px-2 py-0.5 text-xs font-semibold text-chip-text">
            {m}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-3">
        <Dato icono={IdCard} etiqueta="Legajos activos" valor={cantidad(fila.legajosActivos)} />
        <Dato
          icono={FileClock}
          etiqueta="Período abierto"
          valor={fila.periodoAbierto ? `${MESES[fila.periodoAbierto.mes - 1] ?? fila.periodoAbierto.mes} ${fila.periodoAbierto.anio}` : fila.legajosActivos === null ? <span title={SIN_DATO}>—</span> : "Ninguno"}
        />
        <Dato icono={Users} etiqueta="Usuarios activos" valor={fila.usuariosActivos} />
        <Dato icono={Clock} etiqueta="Último ingreso" valor={fila.ultimoIngreso ? formatearFechaHora(fila.ultimoIngreso) : "Nunca"} />
        <Dato
          icono={FileClock}
          etiqueta="Último período liquidado"
          valor={periodo ? `${MESES[periodo.mes - 1] ?? periodo.mes} ${periodo.anio}` : fila.liquidacionesAbiertas === null ? <span title={SIN_DATO}>—</span> : "Ninguno"}
        />
        <Dato icono={FileClock} etiqueta="Liquidaciones abiertas" valor={cantidad(fila.liquidacionesAbiertas)} />
        <Dato icono={AlertTriangle} etiqueta="Con error" valor={cantidad(fila.liquidacionesConError)} tono={fila.liquidacionesConError ? "mal" : undefined} />
        <Dato icono={ClipboardCheck} etiqueta="Novedades sin aprobar" valor={cantidad(fila.novedadesSinAprobar)} tono={fila.novedadesSinAprobar ? "aviso" : undefined} />
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onPuestaEnMarcha}>
          Puesta en marcha
        </Button>
        <Button type="button" variant="secondary" onClick={onEntrar}>
          Entrar a la empresa <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

export default function CarteraPage() {
  const { setEmpresaActivaId } = useAuth();
  const navigate = useNavigate();
  const carga = useCarga(obtenerCartera);
  const [modalidad, setModalidad] = React.useState("todas");
  const [grupo, setGrupo] = React.useState("todos");
  const [atencion, setAtencion] = React.useState("todas");

  return (
    <EstadoCarga carga={carga}>
      {({ empresas }) => {
        const grupos = [...new Map(empresas.map((e) => [e.idgrupo, e.nmgrupo])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
        const visibles = empresas
          .filter((e) => (modalidad === "todas" || e.modalidad === modalidad) && (grupo === "todos" || String(e.idgrupo) === grupo))
          .filter((e) => atencion === "todas" || e.atrasada || (e.etapa !== null && e.etapa !== "AL_DIA"))
          .sort((a, b) => urgencia(a) - urgencia(b));
        const atrasadas = visibles.filter((e) => e.atrasada).length;
        const abiertas = visibles.reduce((a, e) => a + (e.liquidacionesAbiertas ?? 0), 0);
        const conError = visibles.reduce((a, e) => a + (e.liquidacionesConError ?? 0), 0);
        const novedades = visibles.reduce((a, e) => a + (e.novedadesSinAprobar ?? 0), 0);
        return (
          <>
            <p className="text-sm text-text-secondary">
              <strong className="text-text-primary">{visibles.length === 1 ? "1 empresa" : `${visibles.length} empresas`}</strong> en tu cartera · {abiertas} liquidaciones abiertas · {conError} con error · {novedades} novedades sin aprobar · {atrasadas} atrasadas.
            </p>
            <div className="grid gap-3 sm:max-w-3xl sm:grid-cols-3">
              <Selector
                aria-label="Filtrar por modalidad"
                valor={modalidad}
                onCambiar={setModalidad}
                opciones={[{ valor: "todas", texto: "Todas las modalidades" }, ...(Object.keys(MODALIDADES) as Modalidad[]).map((m) => ({ valor: m, texto: MODALIDADES[m].texto }))]}
              />
              <Selector
                aria-label="Filtrar por estado"
                valor={atencion}
                onCambiar={setAtencion}
                opciones={[{ valor: "todas", texto: "Todas, las trabadas primero" }, { valor: "atencion", texto: "Solo las que necesitan atención" }]}
              />
              <Selector aria-label="Filtrar por grupo" valor={grupo} onCambiar={setGrupo} opciones={[{ valor: "todos", texto: "Todos los grupos" }, ...grupos.map(([id, nombre]) => ({ valor: String(id), texto: nombre }))]} />
            </div>
            {visibles.length === 0 ? (
              <div className="card">
                <EstadoPantalla
                  estado="vacio"
                  icono={Building2}
                  titulo={empresas.length === 0 ? "Todavía no tenés empresas en tu cartera" : "Ninguna empresa coincide con los filtros"}
                  descripcion={empresas.length === 0 ? "Pedile al superadmin que te asigne grupos o empresas." : undefined}
                />
              </div>
            ) : (
              <ul className="grid gap-4 xl:grid-cols-2">
                {visibles.map((f) => (
                  <Tarjeta
                    key={f.idempresa}
                    fila={f}
                    onEntrar={() => {
                      setEmpresaActivaId(f.idempresa);
                      navigate("/empresa");
                    }}
                    onPuestaEnMarcha={() => {
                      setEmpresaActivaId(f.idempresa);
                      navigate("/puesta-en-marcha");
                    }}
                  />
                ))}
              </ul>
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}
