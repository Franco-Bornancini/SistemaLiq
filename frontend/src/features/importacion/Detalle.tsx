import * as React from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { Tabs } from "@/components/ui/tabs";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { Paginacion } from "@/components/ui/paginacion";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { formatearFechaHora } from "@/lib/format";
import {
  ESTADOS_IMPORTACION,
  TONOS_IMPORTACION,
  confirmarImportacion,
  descartarImportacion,
  deshacerImportacion,
  obtenerImportacion,
  type DetalleImportacion,
} from "./api";

type Severidad = "ERROR" | "ADVERTENCIA";

function Filas({ id, severidad }: { id: string; severidad: Severidad }) {
  const [pagina, setPagina] = React.useState(1);
  const carga = useCarga(() => obtenerImportacion(id, severidad, pagina), [pagina]);
  return (
    <EstadoCarga carga={carga}>
      {({ errores }) => (
        <>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th className="w-px">Fila</th>
                  <th>{severidad === "ERROR" ? "Error" : "Advertencia"}</th>
                  <th className="max-sm:hidden">Columna</th>
                  <th className="max-sm:hidden">Valor</th>
                </tr>
              </thead>
              <tbody>
                {errores.items.length === 0 && <FilaVacia colSpan={4} texto={severidad === "ERROR" ? "No hay filas con error." : "No hay advertencias."} />}
                {errores.items.map((e) => (
                  <tr key={e.idimportacionerror}>
                    <td className="font-tabular text-sm">{e.fila}</td>
                    <td className="text-sm">
                      {e.mensaje}
                      <span className="block text-xs break-words text-text-3 sm:hidden">
                        {[e.columna, e.valor].filter(Boolean).join(": ")}
                      </span>
                    </td>
                    <td className="text-sm max-sm:hidden">{e.columna ?? "—"}</td>
                    <td className="text-sm break-all max-sm:hidden">{e.valor ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} limite={100} total={errores.total} onCambiar={setPagina} cargando={carga.cargando} nombre={severidad === "ERROR" ? "errores" : "advertencias"} />
        </>
      )}
    </EstadoCarga>
  );
}

function Contenido({
  imp,
  periodo,
  aImportar,
  recargar,
  onVolver,
}: {
  imp: DetalleImportacion;
  periodo: string;
  /** Solo se sabe al terminar de subir la planilla. */
  aImportar: number | undefined;
  recargar: () => void;
  onVolver: () => void;
}) {
  const { puede } = useAuth();
  const [severidad, setSeveridad] = React.useState<Severidad>(imp.filasError > 0 ? "ERROR" : "ADVERTENCIA");
  const [omitir, setOmitir] = React.useState(false);
  const [modal, setModal] = React.useState<"confirmar" | "descartar" | "deshacer" | null>(null);
  const [resultado, setResultado] = React.useState<string | null>(null);
  const cerrar = () => setModal(null);
  const previa = imp.estado === "VISTA_PREVIA";
  const importa = puede("importaciones.importar");

  const totales: [string, number][] = [
    ["Filas", imp.filasTotal],
    ["Correctas", imp.filasOk],
    ["Observadas", imp.filasObservadas],
    ["Con error", imp.filasError],
    ...(previa && aImportar !== undefined ? ([["Novedades a crear", aImportar]] as [string, number][]) : []),
  ];

  return (
    <>
      <section className="card flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="min-w-0 text-lg font-bold break-all text-brand-navy">{imp.nmarchivo}</h2>
          <EstadoBadge tono={TONOS_IMPORTACION[imp.estado] ?? "neutro"}>{ESTADOS_IMPORTACION[imp.estado] ?? imp.estado}</EstadoBadge>
        </div>
        <p className="text-sm text-text-secondary">
          Período {periodo} · subida el {formatearFechaHora(imp.createdAt)}
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {totales.map(([etiqueta, n]) => (
            <div key={etiqueta}>
              <dt className="text-xs text-text-secondary">{etiqueta}</dt>
              <dd className="font-tabular text-xl font-bold">{n}</dd>
            </div>
          ))}
        </dl>
        {previa && <Aviso>Todavía no se cargó nada. Las filas observadas entran como «Observada» para que las revises; las filas con error no entran.</Aviso>}
        {resultado && <Aviso tono="ok">{resultado}</Aviso>}
        {previa && importa && (
          <div className="flex flex-col gap-3">
            {imp.filasError > 0 && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <Checkbox checked={omitir} onCheckedChange={(v) => setOmitir(v === true)} />
                Importar igual, dejando afuera las filas con error ({imp.filasError})
              </label>
            )}
            <div className="flex flex-wrap gap-2 max-sm:flex-col">
              <Button type="button" onClick={() => setModal("confirmar")}>
                Confirmar importación
              </Button>
              <Button type="button" variant="secondary" onClick={() => setModal("descartar")}>
                Descartar
              </Button>
            </div>
          </div>
        )}
        {imp.estado === "CONFIRMADA" && puede("importaciones.deshacer") && (
          <Button type="button" variant="secondary" className="self-start max-sm:self-stretch" onClick={() => setModal("deshacer")}>
            Deshacer importación
          </Button>
        )}
      </section>

      <Tabs
        ariaLabel="Errores y advertencias"
        activa={severidad}
        onCambiar={setSeveridad}
        pestanias={[
          { id: "ERROR", label: "Errores" },
          { id: "ADVERTENCIA", label: "Advertencias" },
        ]}
      />
      <Filas key={severidad} id={imp.idimportacion} severidad={severidad} />

      {modal === "confirmar" && (
        <ConfirmarModal
          titulo="¿Confirmar la importación?"
          descripcion={`Se cargan las novedades de ${imp.nmarchivo} en el período ${periodo}.${omitir ? ` Quedan afuera ${imp.filasError} fila(s) con error.` : ""}`}
          textoConfirmar="Confirmar"
          peligro={false}
          onCerrar={cerrar}
          onConfirmar={async () => {
            const r = await confirmarImportacion(imp.idimportacion, omitir);
            setResultado(`Se crearon ${r.novedadesCreadas} novedad(es): ${r.observadas} observada(s), ${r.filasOmitidas} fila(s) omitida(s).`);
            recargar();
          }}
        />
      )}
      {modal === "descartar" && (
        <ConfirmarModal
          titulo="¿Descartar?"
          descripcion="No se carga nada. Para importar hay que volver a subir la planilla."
          textoConfirmar="Descartar"
          onCerrar={cerrar}
          onConfirmar={async () => {
            await descartarImportacion(imp.idimportacion);
            onVolver();
          }}
        />
      )}
      {modal === "deshacer" && (
        <ConfirmarModal
          titulo="¿Deshacer la importación completa?"
          descripcion="Se borran todas las novedades que creó. No se puede si el período está cerrado o alguna ya está aprobada."
          textoConfirmar="Deshacer"
          onCerrar={cerrar}
          onConfirmar={async () => {
            const r = await deshacerImportacion(imp.idimportacion);
            setResultado(`Importación deshecha: se borraron ${r.novedadesBorradas} novedad(es).`);
            recargar();
          }}
        />
      )}
    </>
  );
}

export function Detalle({ id, nombrePeriodo, aImportar, onVolver }: { id: string; nombrePeriodo: (idperiodo: string) => string; aImportar?: number; onVolver: () => void }) {
  // La cabecera: el filtro de severidad no la cambia.
  const carga = useCarga(() => obtenerImportacion(id, "ERROR", 1), [id]);
  return (
    <>
      <button type="button" onClick={onVolver} className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-brand-primary">
        <ChevronLeft className="size-4" aria-hidden="true" /> Volver a importaciones
      </button>
      <EstadoCarga carga={carga}>
        {(imp) => <Contenido imp={imp} periodo={nombrePeriodo(imp.idperiodo)} aImportar={aImportar} recargar={carga.recargar} onVolver={onVolver} />}
      </EstadoCarga>
    </>
  );
}
