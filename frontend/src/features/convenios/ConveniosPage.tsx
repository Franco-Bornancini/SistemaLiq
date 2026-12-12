import * as React from "react";
import { Plus, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { Input } from "@/components/ui/input";
import { CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { listarConvenios } from "./api";
import { ConvenioModal } from "./ConvenioModal";

export default function ConveniosPage() {
  const { usuario } = useAuth();
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  const carga = useCarga(listarConvenios);
  const [q, setQ] = React.useState("");
  const [nuevo, setNuevo] = React.useState(false);

  return (
    <>
      {esSuperadmin && (
        <AccionPagina>
          <Button type="button" onClick={() => setNuevo(true)}>
            <Plus className="size-4" aria-hidden="true" /> Nuevo convenio
          </Button>
        </AccionPagina>
      )}
      <div className="sm:max-w-xs">
        <Input aria-label="Buscar convenio" placeholder="Buscar por código o nombre" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <EstadoCarga carga={carga}>
        {(lista) => {
          const t = q.trim().toLowerCase();
          const visibles = t ? lista.filter((c) => `${c.codigo} ${c.nmconvenio} ${c.rubro ?? ""}`.toLowerCase().includes(t)) : lista;
          return (
            <div className="card overflow-x-auto" aria-busy={carga.cargando}>
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>Convenio</th>
                    <th className="max-lg:hidden">Rubro</th>
                    <th className="max-xl:hidden">Sindicato</th>
                    <th className="num max-lg:hidden">Categorías</th>
                    <th className="max-lg:hidden">Estado</th>
                    <ThAcciones />
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 && (
                    <FilaVacia colSpan={6} icono={ScrollText} texto={t ? "Ningún convenio coincide con la búsqueda." : "Todavía no hay convenios cargados."} />
                  )}
                  {visibles.map((c) => (
                    <FilaNavegable key={c.idconvenio} href={`/convenios/${c.idconvenio}`}>
                      <td>
                        <CeldaPrincipal
                          href={`/convenios/${c.idconvenio}`}
                          titulo={c.nmconvenio}
                          subtitulo={
                            <>
                              {c.codigo}
                              <span className="lg:hidden">
                                {" · "}
                                {c.cantidadCategorias} categorías{!c.activo && " · inactivo"}
                              </span>
                            </>
                          }
                        />
                      </td>
                      <td className="max-lg:hidden">{c.rubro ?? "—"}</td>
                      <td className="max-xl:hidden">{c.sindicato?.nmsindicato ?? "—"}</td>
                      <td className="num max-lg:hidden">{c.cantidadCategorias}</td>
                      <td className="max-lg:hidden">
                        <div className="flex flex-wrap gap-1.5">
                          <EstadoBadge tono={c.activo ? "ok" : "neutro"}>{c.activo ? "Activo" : "Inactivo"}</EstadoBadge>
                          {c.esDemo && <EstadoBadge tono="info">Demo</EstadoBadge>}
                        </div>
                      </td>
                      <CeldaAcciones ir />
                    </FilaNavegable>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </EstadoCarga>
      {nuevo && <ConvenioModal convenio={null} onCerrar={() => setNuevo(false)} onGuardado={carga.recargar} />}
    </>
  );
}
