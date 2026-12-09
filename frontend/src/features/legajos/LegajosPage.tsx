import * as React from "react";
import { useNavigate } from "react-router-dom";
import { IdCard, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { Tabs } from "@/components/ui/tabs";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { Paginacion } from "@/components/ui/paginacion";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearCuit, formatearFecha, formatearImporte } from "@/lib/format";
import { catalogosDeCondicion, listarLegajos, type CatalogosCondicion } from "./api";
import { NuevoLegajoModal } from "./NuevoLegajoModal";
import { CatalogosPanel } from "./CatalogosPanel";

type Estado = "activos" | "egresados" | "todos";
const LIMITE = 25;

function Listado({ q, estado }: { q: string; estado: Estado }) {
  const { puede } = useAuth();
  const [pagina, setPagina] = React.useState(1);
  const carga = useCarga(() => listarLegajos({ q, estado, pagina, limite: LIMITE }), [pagina]);
  const verImportes = puede("legajos.ver_remuneracion");

  return (
    <EstadoCarga carga={carga}>
      {({ items, total }) => (
        <>
          <div className="card overflow-x-auto" aria-busy={carga.cargando}>
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th className="max-lg:hidden">CUIL</th>
                  <th className="max-xl:hidden">Convenio y categoría</th>
                  {verImportes && <th className="num max-xl:hidden">Remuneración</th>}
                  <th className="max-sm:hidden">Ingreso</th>
                  <th className="max-sm:hidden">Estado</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {items.length === 0 && <FilaVacia colSpan={7} icono={IdCard} texto={q ? "Ningún legajo coincide con la búsqueda." : "No hay legajos para mostrar."} />}
                {items.map((l) => {
                  const c = l.condicionVigente;
                  const estadoTexto = l.fechaEgreso ? `Egresó ${formatearFecha(l.fechaEgreso)}` : "Activo";
                  return (
                    <FilaNavegable key={l.idlegajo} href={`/legajos/${l.idlegajo}`}>
                      <td>
                        <CeldaPrincipal
                          href={`/legajos/${l.idlegajo}`}
                          titulo={`${l.persona.apellido}, ${l.persona.nombre}`}
                          subtitulo={`Legajo ${l.nrolegajo} · Doc. ${l.persona.nroDocumento}`}
                        />
                        {l.fechaEgreso && <span className="block text-xs text-text-3 sm:hidden">{estadoTexto}</span>}
                      </td>
                      <td className="text-sm whitespace-nowrap max-lg:hidden">{formatearCuit(l.persona.cuil)}</td>
                      <td className="text-sm max-xl:hidden">{c?.convenio ? `${c.convenio.codigo}${c.categoria ? ` · ${c.categoria.nmcategoria}` : ""}` : "—"}</td>
                      {verImportes && <td className="num text-sm whitespace-nowrap max-xl:hidden">{c?.remuneracion ? formatearImporte(c.remuneracion) : "—"}</td>}
                      <td className="text-sm max-sm:hidden">{formatearFecha(l.fechaIngreso)}</td>
                      <td className="max-sm:hidden">
                        <EstadoBadge tono={l.fechaEgreso ? "neutro" : "ok"}>{estadoTexto}</EstadoBadge>
                      </td>
                      <CeldaAcciones ir />
                    </FilaNavegable>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} limite={LIMITE} total={total} onCambiar={setPagina} cargando={carga.cargando} nombre="legajos" />
        </>
      )}
    </EstadoCarga>
  );
}

export default function LegajosPage() {
  const { puede } = useAuth();
  const navigate = useNavigate();
  const [pestania, setPestania] = React.useState<"legajos" | "catalogos">("legajos");
  const [texto, setTexto] = React.useState("");
  const [q, setQ] = React.useState("");
  const [estado, setEstado] = React.useState<Estado>("activos");
  const [catalogos, setCatalogos] = React.useState<CatalogosCondicion | null>(null);
  const [abriendo, setAbriendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // La búsqueda espera a que se deje de escribir: la base está lejos.
  React.useEffect(() => {
    const t = setTimeout(() => setQ(texto.trim()), 400);
    return () => clearTimeout(t);
  }, [texto]);

  // Los catálogos se piden recién al abrir el alta.
  async function nuevo() {
    setError(null);
    setAbriendo(true);
    try {
      setCatalogos(await catalogosDeCondicion());
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setAbriendo(false);
    }
  }

  return (
    <>
      {puede("legajos.crear") && pestania === "legajos" && (
        <AccionPagina>
          <Button type="button" onClick={nuevo} disabled={abriendo}>
            {abriendo ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />} Nuevo legajo
          </Button>
        </AccionPagina>
      )}
      <Tabs
        ariaLabel="Secciones de legajos"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "legajos", label: "Legajos" },
          { id: "catalogos", label: "Catálogos de la empresa" },
        ]}
      />
      {error && <Aviso tono="mal">{error}</Aviso>}
      {pestania === "legajos" ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input type="search" className="sm:max-w-sm" placeholder="Apellido, nombre, documento, CUIL o legajo" aria-label="Buscar legajos" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <Selector
              aria-label="Estado"
              className="sm:w-48"
              valor={estado}
              onCambiar={(v) => setEstado(v as Estado)}
              opciones={[
                { valor: "activos", texto: "Activos" },
                { valor: "egresados", texto: "Egresados" },
                { valor: "todos", texto: "Todos" },
              ]}
            />
          </div>
          {/* La key vuelve a la primera página al cambiar el filtro. */}
          <Listado key={`${estado}:${q}`} q={q} estado={estado} />
        </>
      ) : (
        <CatalogosPanel />
      )}
      {catalogos && <NuevoLegajoModal catalogos={catalogos} onCerrar={() => setCatalogos(null)} onCreado={(id) => navigate(`/legajos/${id}`)} />}
    </>
  );
}
