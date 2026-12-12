import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { AccionFila, CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { formatearFecha, hoyParaInput } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { eliminarCategoria, eliminarConvenio, listarConceptosDeConvenio, obtenerConvenio, type Categoria, type ConvenioDetalle, type ConceptoDeConvenio } from "./api";
import { ConvenioModal } from "./ConvenioModal";
import { EscalasHistorial } from "./EscalasHistorial";
import { CategoriaModal } from "./ModalesConvenio";
import { valorLegible } from "./valores";
import { VigenciaBadge } from "./vigencia";
import { textoRango } from "./vigencias";

type Pestania = "categorias" | "conceptos";

function Datos({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="card grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
      {items.map(([etiqueta, valor]) => (
        <div key={etiqueta} className="min-w-0">
          <dt className="text-xs text-text-secondary">{etiqueta}</dt>
          <dd className="text-sm font-semibold break-words">{valor || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function ConceptosAplicados({ idconvenio }: { idconvenio: number }) {
  const { puede } = useAuth();
  const carga = useCarga(() => listarConceptosDeConvenio(idconvenio), [idconvenio]);
  const verConcepto = puede("conceptos.ver");
  return (
    <EstadoCarga carga={carga}>
      {(lista: ConceptoDeConvenio[]) => (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-text-secondary">
            Conceptos del sistema que este convenio aplica, con los parámetros que les fija (param.&lt;clave&gt; en las fórmulas). Los conceptos y sus fórmulas están en Conceptos.
          </p>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th className="max-md:hidden">Vigencia</th>
                  <th>Parámetros</th>
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 && <FilaVacia colSpan={3} texto="Este convenio no aplica conceptos del sistema. Sus propios conceptos aparecen en Conceptos." />}
                {lista.map((c) => (
                  <tr key={c.idconvenioconcepto}>
                    <td>
                      {verConcepto ? (
                        <CeldaPrincipal href={`/conceptos/${c.idconcepto}`} titulo={c.concepto.nmconcepto} subtitulo={c.concepto.codigo} />
                      ) : (
                        <>
                          <span className="block text-sm font-semibold">{c.concepto.nmconcepto}</span>
                          <span className="text-xs text-text-secondary">{c.concepto.codigo}</span>
                        </>
                      )}
                      <div className="mt-1.5 md:hidden">
                        <VigenciaBadge desde={c.vigenteDesde} hasta={c.vigenteHasta} />
                      </div>
                    </td>
                    <td className="max-md:hidden">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-sm">{textoRango(c.vigenteDesde, c.vigenteHasta)}</span>
                        <span>
                          <VigenciaBadge desde={c.vigenteDesde} hasta={c.vigenteHasta} />
                        </span>
                      </div>
                    </td>
                    <td>
                      {c.parametros.length === 0 ? (
                        "—"
                      ) : (
                        <ul className="flex flex-col gap-0.5 text-sm">
                          {c.parametros.map((p) => (
                            <li key={p.clave}>
                              <code className="text-xs">param.{p.clave}</code>: <span className="font-tabular">{valorLegible(p)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </EstadoCarga>
  );
}

function Detalle({ convenio, fecha, setFecha, recargar }: { convenio: ConvenioDetalle; fecha: string; setFecha: (f: string) => void; recargar: () => void }) {
  const { usuario } = useAuth();
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  const navigate = useNavigate();
  const [pestania, setPestania] = React.useState<Pestania>("categorias");
  const [elegida, setElegida] = React.useState<number | null>(null);
  const [modal, setModal] = React.useState<"editar" | "eliminar" | { categoria: Categoria | null } | { baja: Categoria } | null>(null);
  const cerrar = () => setModal(null);
  const categoria = convenio.categorias.find((c) => c.idcategoria === elegida) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/convenios" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-primary hover:underline">
          <ChevronLeft className="size-4" aria-hidden="true" /> Convenios
        </Link>
        {esSuperadmin && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setModal("editar")}>
              <Pencil className="size-4" aria-hidden="true" /> Editar
            </Button>
            <Button type="button" variant="ghost" onClick={() => setModal("eliminar")}>
              <Trash2 className="size-4" aria-hidden="true" /> Dar de baja
            </Button>
          </div>
        )}
      </div>
      <div>
        <h2 className="font-heading text-lg font-bold text-brand-navy">{convenio.nmconvenio}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
          {convenio.codigo}
          <EstadoBadge tono={convenio.activo ? "ok" : "neutro"}>{convenio.activo ? "Activo" : "Inactivo"}</EstadoBadge>
          {convenio.esDemo && <EstadoBadge tono="info">Demo</EstadoBadge>}
        </p>
      </div>
      <Datos items={[["Rubro", convenio.rubro], ["Sindicato", convenio.sindicato?.nmsindicato], ["Categorías", String(convenio.categorias.length)]]} />
      {!esSuperadmin && <Aviso tono="info">Los convenios, categorías y escalas son compartidos por todas las empresas: solo los edita el equipo de VETRIA.</Aviso>}

      <Tabs
        ariaLabel="Secciones del convenio"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "categorias", label: "Categorías y escalas" },
          { id: "conceptos", label: "Conceptos aplicados" },
        ]}
      />

      {pestania === "categorias" && (
        <div role="tabpanel" aria-labelledby="tab-categorias" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              ¿Qué escala rige al…?
              <Input
                type="date"
                className="sm:w-52"
                value={fecha}
                onChange={(e) => e.target.value && setFecha(e.target.value)}
                aria-describedby="ayuda-fecha-escala"
              />
            </label>
            {esSuperadmin && (
              <Button type="button" onClick={() => setModal({ categoria: null })}>
                <Plus className="size-4" aria-hidden="true" /> Nueva categoría
              </Button>
            )}
          </div>
          <p id="ayuda-fecha-escala" className="-mt-3 text-xs text-text-3">
            El básico de cada categoría y la marca «Rige…» del historial salen de esta fecha. Hoy es {formatearFecha(`${hoyParaInput()}T00:00:00Z`)}.
          </p>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Categoría</th>
                  <th className="num max-sm:hidden">Básico</th>
                  <th className="max-md:hidden">Escala que rige</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {convenio.categorias.length === 0 && <FilaVacia colSpan={4} texto="Este convenio todavía no tiene categorías." />}
                {convenio.categorias.map((c) => (
                  <FilaNavegable key={c.idcategoria} onAbrir={() => setElegida(c.idcategoria)} aria-selected={c.idcategoria === elegida} className={c.idcategoria === elegida ? "bg-tint" : undefined}>
                    <td>
                      <CeldaPrincipal
                        onAbrir={() => setElegida(c.idcategoria)}
                        titulo={c.nmcategoria}
                        subtitulo={
                          <>
                            {c.codigo}
                            {!c.activa && " · inactiva"}
                            <span className="block font-semibold text-text-primary sm:hidden">
                              {c.escalaVigente ? valorLegible({ tipoValor: "IMPORTE", valorNumerico: c.escalaVigente.basico }) : "Sin escala"}
                            </span>
                          </>
                        }
                      />
                    </td>
                    <td className="num font-semibold whitespace-nowrap max-sm:hidden">{c.escalaVigente ? valorLegible({ tipoValor: "IMPORTE", valorNumerico: c.escalaVigente.basico }) : <EstadoBadge tono="aviso">Sin escala</EstadoBadge>}</td>
                    <td className="max-md:hidden">
                      {c.escalaVigente ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-sm">{textoRango(c.escalaVigente.vigenteDesde, c.escalaVigente.vigenteHasta)}</span>
                          {c.escalaVigente.valores.length > 0 && <span className="text-xs text-text-secondary">{c.escalaVigente.valores.length} adicional(es)</span>}
                        </div>
                      ) : (
                        <span className="text-sm text-text-secondary">Ninguna rige en esa fecha</span>
                      )}
                    </td>
                    <CeldaAcciones ir={false}>
                      {esSuperadmin && (
                        <>
                          <AccionFila icono={Pencil} etiqueta={`Editar la categoría ${c.nmcategoria}`} onClick={() => setModal({ categoria: c })} />
                          <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja la categoría ${c.nmcategoria}`} onClick={() => setModal({ baja: c })} />
                        </>
                      )}
                    </CeldaAcciones>
                  </FilaNavegable>
                ))}
              </tbody>
            </table>
          </div>
          {categoria ? (
            <EscalasHistorial key={categoria.idcategoria} idconvenio={convenio.idconvenio} categoria={categoria} fecha={fecha} puedeEditar={esSuperadmin} onCambio={recargar} />
          ) : (
            convenio.categorias.length > 0 && <Aviso tono="info">Elegí una categoría para ver su historial de escalas.</Aviso>
          )}
        </div>
      )}

      {pestania === "conceptos" && (
        <div role="tabpanel" aria-labelledby="tab-conceptos">
          <ConceptosAplicados idconvenio={convenio.idconvenio} />
        </div>
      )}

      {modal === "editar" && <ConvenioModal convenio={convenio} onCerrar={cerrar} onGuardado={recargar} />}
      {modal === "eliminar" && (
        <ConfirmarModal
          titulo="Dar de baja el convenio"
          descripcion={`Se da de baja «${convenio.nmconvenio}». Si algún legajo lo tiene hoy o a futuro, el sistema no lo permite.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarConvenio(convenio.idconvenio);
            navigate("/convenios", { replace: true });
          }}
          onCerrar={cerrar}
        />
      )}
      {modal && typeof modal === "object" && "categoria" in modal && (
        <CategoriaModal idconvenio={convenio.idconvenio} categoria={modal.categoria} onCerrar={cerrar} onGuardado={recargar} />
      )}
      {modal && typeof modal === "object" && "baja" in modal && (
        <ConfirmarModal
          titulo="Dar de baja la categoría"
          descripcion={`Se da de baja «${modal.baja.nmcategoria}». Si hay legajos con esta categoría, el sistema no lo permite.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarCategoria(convenio.idconvenio, modal.baja.idcategoria);
            if (elegida === modal.baja.idcategoria) setElegida(null);
            recargar();
          }}
          onCerrar={cerrar}
        />
      )}
    </div>
  );
}

export default function ConvenioDetallePage() {
  const { id = "" } = useParams();
  const [fecha, setFecha] = React.useState(hoyParaInput);
  const carga = useCarga(() => obtenerConvenio(id, fecha), [id, fecha]);
  return <EstadoCarga carga={carga}>{(c) => <Detalle convenio={c} fecha={fecha} setFecha={setFecha} recargar={carga.recargar} />}</EstadoCarga>;
}
