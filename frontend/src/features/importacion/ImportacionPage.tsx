import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { Tabs } from "@/components/ui/tabs";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearFechaHora } from "@/lib/format";
import { catalogosGlobales } from "@/features/legajos/api";
import { listarPeriodos, nombrePeriodo, type Periodo } from "@/features/novedades/api";
import { ESTADOS_IMPORTACION, TONOS_IMPORTACION, listarImportaciones, listarMapeos, reglasDe, subirPlanilla, type Mapeo } from "./api";
import { Detalle } from "./Detalle";
import { MapeosPanel } from "./MapeosPanel";

const MAX_BYTES = 5 * 1024 * 1024;

function Subir({ periodos, mapeos, onSubida }: { periodos: Periodo[]; mapeos: Mapeo[]; onSubida: (id: string, aImportar: number) => void }) {
  const abiertos = periodos.filter((p) => p.estado === "ABIERTO");
  const usables = mapeos.filter(reglasDe);
  const [idperiodo, setIdperiodo] = React.useState(abiertos[0]?.idperiodo ?? "");
  const [idmapeo, setIdmapeo] = React.useState(usables.length === 1 ? usables[0].idimportacionmapeo : "");
  const [archivo, setArchivo] = React.useState<File | null>(null);
  const [subiendo, setSubiendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (abiertos.length === 0) return <Aviso tono="aviso">No hay un período abierto. Abrí uno desde Novedades para poder importar.</Aviso>;
  if (usables.length === 0) return <Aviso tono="aviso">Primero creá un mapeo de columnas (pestaña «Mapeos»): dice cómo leer la planilla.</Aviso>;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!idperiodo || !idmapeo || !archivo) return setError("Elegí período, mapeo y archivo");
    if (archivo.size > MAX_BYTES) return setError("El archivo supera los 5 MB");
    setSubiendo(true);
    try {
      const r = await subirPlanilla(archivo, idperiodo, idmapeo);
      onSubida(r.idimportacion, r.novedadesAImportar);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo subir el archivo"));
      setSubiendo(false);
    }
  }

  return (
    <form onSubmit={enviar} className="card flex flex-col gap-4 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Período" requerido>
          {(p) => <Selector {...p} valor={idperiodo} onCambiar={setIdperiodo} opciones={abiertos.map((x) => ({ valor: x.idperiodo, texto: nombrePeriodo(x) }))} />}
        </Campo>
        <Campo label="Mapeo de columnas" requerido>
          {(p) => <Selector {...p} valor={idmapeo} onCambiar={setIdmapeo} opciones={usables.map((m) => ({ valor: m.idimportacionmapeo, texto: m.nmmapeo }))} />}
        </Campo>
      </div>
      <Campo label="Planilla" requerido ayuda=".xlsx o .csv, hasta 5 MB y 5000 filas. Antes de cargar nada vas a ver una vista previa.">
        {(p) => <Input {...p} type="file" accept=".xlsx,.csv" className="py-2" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />}
      </Campo>
      {error && <Aviso tono="mal">{error}</Aviso>}
      <Button type="submit" className="self-start max-sm:self-stretch" disabled={subiendo}>
        {subiendo ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
        {subiendo ? "Revisando la planilla…" : "Subir y revisar"}
      </Button>
    </form>
  );
}

export default function ImportacionPage() {
  const { puede } = useAuth();
  const periodos = useCarga(listarPeriodos);
  const mapeos = useCarga(listarMapeos);
  const importaciones = useCarga(listarImportaciones);
  const tipos = useCarga(() => catalogosGlobales().then((c) => c.tiposNovedad));
  const [pestania, setPestania] = React.useState<"importar" | "mapeos">("importar");
  // La importación abierta va en la URL: recargar la página no la pierde.
  const [params, setParams] = useSearchParams();
  const abierta = params.get("id");
  const [aImportar, setAImportar] = React.useState<{ id: string; n: number } | null>(null);

  const nombreDe = (idperiodo: string) => {
    const p = periodos.datos?.find((x) => x.idperiodo === idperiodo);
    return p ? nombrePeriodo(p) : "—";
  };

  if (abierta) {
    return (
      <Detalle
        key={abierta}
        id={abierta}
        nombrePeriodo={nombreDe}
        aImportar={aImportar?.id === abierta ? aImportar.n : undefined}
        onVolver={() => {
          setParams({});
          importaciones.recargar();
        }}
      />
    );
  }

  return (
    <>
      <Tabs
        ariaLabel="Secciones de importación"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "importar", label: "Importar" },
          { id: "mapeos", label: "Mapeos" },
        ]}
      />
      <EstadoCarga carga={mapeos}>
        {(listaMapeos) =>
          pestania === "mapeos" ? (
            <>
              {tipos.error && <Aviso tono="aviso">No se pudieron cargar los tipos de novedad: {tipos.error}</Aviso>}
              <MapeosPanel mapeos={listaMapeos} tipos={tipos.datos ?? []} onCambio={mapeos.recargar} />
            </>
          ) : (
            <>
              {puede("importaciones.importar") && (
                <EstadoCarga carga={periodos}>
                  {(listaPeriodos) => (
                    <Subir
                      periodos={listaPeriodos}
                      mapeos={listaMapeos}
                      onSubida={(id, n) => {
                        setAImportar({ id, n });
                        setParams({ id });
                      }}
                    />
                  )}
                </EstadoCarga>
              )}
              <h2 className="text-lg font-bold text-brand-navy">Importaciones anteriores</h2>
              <EstadoCarga carga={importaciones}>
                {(lista) => (
                  <div className="card overflow-x-auto">
                    <table className="tabla-lista w-full">
                      <thead>
                        <tr>
                          <th>Archivo</th>
                          <th className="max-sm:hidden">Período</th>
                          <th className="max-md:hidden">Filas (con error)</th>
                          <th className="max-sm:hidden">Estado</th>
                          <ThAcciones />
                        </tr>
                      </thead>
                      <tbody>
                        {lista.length === 0 && <FilaVacia colSpan={5} icono={FileSpreadsheet} texto="Todavía no se importó ninguna planilla." />}
                        {lista.map((i) => {
                          const href = `/importacion?id=${i.idimportacion}`;
                          const estado = ESTADOS_IMPORTACION[i.estado] ?? i.estado;
                          return (
                            <FilaNavegable key={i.idimportacion} href={href}>
                              <td className="max-w-0 w-full">
                                <CeldaPrincipal
                                  href={href}
                                  titulo={i.nmarchivo}
                                  subtitulo={`${formatearFechaHora(i.createdAt)}${i.usuario ? ` · ${i.usuario.nombreCompleto || i.usuario.nmusuario}` : ""}`}
                                />
                                <span className="block text-xs text-text-3 sm:hidden">
                                  {nombreDe(i.idperiodo)} · {estado}
                                </span>
                              </td>
                              <td className="text-sm max-sm:hidden">{nombreDe(i.idperiodo)}</td>
                              <td className="font-tabular text-sm whitespace-nowrap max-md:hidden">
                                {i.filasTotal} ({i.filasError})
                              </td>
                              <td className="max-sm:hidden">
                                <EstadoBadge tono={TONOS_IMPORTACION[i.estado] ?? "neutro"}>{estado}</EstadoBadge>
                              </td>
                              <CeldaAcciones ir />
                            </FilaNavegable>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </EstadoCarga>
            </>
          )
        }
      </EstadoCarga>
    </>
  );
}
