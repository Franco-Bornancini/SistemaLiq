import * as React from "react";
import { Plus, Sigma } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Tabs } from "@/components/ui/tabs";
import { CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { ALCANCES, ORDEN_TIPOS, TIPOS_CONCEPTO, listarConceptos, type ConceptoListado } from "./api";
import { BadgeAlcance } from "./BadgeAlcance";
import { ConceptoModal } from "./ConceptoModal";
import { useNombresConvenio } from "./useNombresConvenio";

type Pestania = "todos" | "sin" | (typeof ORDEN_TIPOS)[number];

export default function ConceptosPage() {
  const { usuario, puede } = useAuth();
  const puedeCrear = puede("conceptos.crear") || Boolean(usuario?.esSuperadmin);
  const carga = useCarga(listarConceptos);
  const convenios = useNombresConvenio();
  const [pestania, setPestania] = React.useState<Pestania>("todos");
  const [alcance, setAlcance] = React.useState("todos");
  const [q, setQ] = React.useState("");
  const [nuevo, setNuevo] = React.useState(false);

  return (
    <>
      {puedeCrear && (
        <AccionPagina>
          <Button type="button" onClick={() => setNuevo(true)}>
            <Plus className="size-4" aria-hidden="true" /> Nuevo concepto
          </Button>
        </AccionPagina>
      )}
      <EstadoCarga carga={carga}>
        {(lista) => {
          const t = q.trim().toLowerCase();
          const filtrados = lista.filter(
            (c) => (alcance === "todos" || c.alcance === alcance) && (!t || `${c.codigo} ${c.nmconcepto}`.toLowerCase().includes(t))
          );
          const cuenta = (tipo: Pestania) => filtrados.filter((c) => (tipo === "todos" ? true : tipo === "sin" ? !c.versionVigente : c.versionVigente?.tipo === tipo)).length;
          const sinVersion = cuenta("sin");
          const pestanias = [
            { id: "todos" as Pestania, label: `Todos (${cuenta("todos")})` },
            ...ORDEN_TIPOS.map((tp) => ({ id: tp as Pestania, label: `${TIPOS_CONCEPTO[tp].plural} (${cuenta(tp)})` })),
            ...(sinVersion > 0 || pestania === "sin" ? [{ id: "sin" as Pestania, label: `Sin versión vigente (${sinVersion})` }] : []),
          ];
          const visibles = filtrados.filter((c) => (pestania === "todos" ? true : pestania === "sin" ? !c.versionVigente : c.versionVigente?.tipo === pestania));
          return (
            <>
              <div className="flex flex-wrap gap-3">
                <div className="w-full sm:w-72">
                  <Input aria-label="Buscar concepto" placeholder="Buscar por código o nombre" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <div className="w-full sm:w-52">
                  <Selector
                    aria-label="Filtrar por alcance"
                    valor={alcance}
                    onCambiar={setAlcance}
                    opciones={[{ valor: "todos", texto: "Todos los alcances" }, ...Object.entries(ALCANCES).map(([valor, texto]) => ({ valor, texto }))]}
                  />
                </div>
              </div>
              <Tabs ariaLabel="Tipo de concepto" activa={pestania} onCambiar={setPestania} pestanias={pestanias} />
              <div className="card overflow-x-auto" role="tabpanel" aria-labelledby={`tab-${pestania}`} aria-busy={carga.cargando}>
                <table className="tabla-lista w-full">
                  <thead>
                    <tr>
                      <th>Concepto</th>
                      <th className="max-sm:hidden">Alcance</th>
                      {pestania === "todos" && <th className="max-lg:hidden">Tipo</th>}
                      <th className="max-xl:hidden">Fórmula vigente</th>
                      <th className="max-sm:hidden">Estado</th>
                      <ThAcciones />
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.length === 0 && <FilaVacia colSpan={6} icono={Sigma} texto={t || alcance !== "todos" ? "Ningún concepto coincide con los filtros." : "No hay conceptos de este tipo."} />}
                    {visibles.map((c: ConceptoListado) => (
                      <FilaNavegable key={c.idconcepto} href={`/conceptos/${c.idconcepto}`}>
                        <td>
                          <CeldaPrincipal
                            href={`/conceptos/${c.idconcepto}`}
                            titulo={c.nmconcepto}
                            subtitulo={
                              <>
                                {c.codigo}
                                {c.idconvenio && convenios.get(c.idconvenio) ? ` · ${convenios.get(c.idconvenio)}` : ""}
                                <span className="sm:hidden"> · {ALCANCES[c.alcance]}</span>
                              </>
                            }
                          />
                        </td>
                        <td className="max-sm:hidden">
                          <BadgeAlcance alcance={c.alcance} />
                        </td>
                        {pestania === "todos" && <td className="max-lg:hidden">{c.versionVigente ? TIPOS_CONCEPTO[c.versionVigente.tipo].singular : "—"}</td>}
                        <td className="max-xl:hidden">
                          {c.versionVigente ? <code className="line-clamp-2 max-w-md text-xs break-all">{c.versionVigente.formula}</code> : <span className="text-sm text-text-secondary">Sin versión vigente</span>}
                        </td>
                        <td className="max-sm:hidden">
                          <div className="flex flex-wrap gap-1.5">
                            <EstadoBadge tono={c.activo ? "ok" : "neutro"}>{c.activo ? "Activo" : "Inactivo"}</EstadoBadge>
                            {c.sobrescrituraVigente && <EstadoBadge tono="info">Personalizado</EstadoBadge>}
                          </div>
                        </td>
                        <CeldaAcciones ir />
                      </FilaNavegable>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </EstadoCarga>
      {nuevo && <ConceptoModal concepto={null} onCerrar={() => setNuevo(false)} />}
    </>
  );
}
