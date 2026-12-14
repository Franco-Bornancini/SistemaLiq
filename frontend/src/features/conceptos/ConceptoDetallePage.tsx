import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { Tabs } from "@/components/ui/tabs";
import { AccionFila } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { formatearFecha } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { valorLegible } from "@/features/convenios/valores";
import { VigenciaBadge } from "@/features/convenios/vigencia";
import { textoRango } from "@/features/convenios/vigencias";
import { MODOS_REDONDEO, TIPOS_CONCEPTO, eliminarConcepto, eliminarSobrescritura, eliminarVersion, listarConceptos, obtenerConcepto, type ConceptoDetalle, type Sobrescritura, type VersionConcepto } from "./api";
import { SobrescrituraModal } from "./SobrescrituraModal";
import { explicarFormula } from "./lenguaje";
import { estadoVigencia } from "@/features/convenios/vigencias";
import { BadgeAlcance } from "./BadgeAlcance";
import { ConceptoModal } from "./ConceptoModal";
import { VersionModal } from "./VersionModal";
import { useNombresConvenio } from "./useNombresConvenio";

type Pestania = "versiones" | "convenios" | "sobrescrituras";

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{etiqueta}</dt>
      <dd className="text-sm font-semibold break-words">{children || "—"}</dd>
    </div>
  );
}

function Formula({ etiqueta, texto, lectura }: { etiqueta: string; texto: string | null; lectura?: string | null }) {
  if (!texto) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold text-text-secondary">{etiqueta}</p>
      <pre className="overflow-x-auto rounded-lg bg-header-bg px-3 py-2.5 font-mono text-sm break-words whitespace-pre-wrap text-text-primary">{texto}</pre>
      {lectura && <p className="text-sm text-text-secondary">Se lee: {lectura}</p>}
    </div>
  );
}

function TarjetaVersion({ v, lectura, puedeEditar, puedeEliminar, onEditar, onBaja }: { v: VersionConcepto; lectura: (f: string | null) => string | null; puedeEditar: boolean; puedeEliminar: boolean; onEditar: () => void; onBaja: () => void }) {
  return (
    <article className="card flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-brand-navy">{textoRango(v.vigenteDesde, v.vigenteHasta)}</h3>
          <p className="mt-0.5 text-sm text-text-secondary">{v.descripcion}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VigenciaBadge desde={v.vigenteDesde} hasta={v.vigenteHasta} />
          <EstadoBadge tono="neutro">{TIPOS_CONCEPTO[v.tipo].singular}</EstadoBadge>
          <span className="flex">
            {puedeEditar && <AccionFila icono={Pencil} etiqueta={`Corregir la versión desde ${formatearFecha(v.vigenteDesde)}`} onClick={onEditar} />}
            {puedeEliminar && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja la versión desde ${formatearFecha(v.vigenteDesde)}`} onClick={onBaja} />}
          </span>
        </div>
      </div>
      <Formula etiqueta="Fórmula" texto={v.formula} lectura={lectura(v.formula)} />
      <Formula etiqueta="Condición (solo se liquida si…)" texto={v.condicion} lectura={lectura(v.condicion)} />
      <Formula etiqueta="Cantidad" texto={v.formulaCantidad} lectura={lectura(v.formulaCantidad)} />
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato etiqueta="Bases en las que suma">
          {v.bases.length ? v.bases.map((b) => `${b.signo === -1 ? "− " : ""}${b.base}`).join(", ") : null}
        </Dato>
        <Dato etiqueta="Redondeo">
          {MODOS_REDONDEO[v.modoRedondeo]}
          {v.modoRedondeo !== "NINGUNO" && ` · ${v.decimalesRedondeo} decimales`}
        </Dato>
        <Dato etiqueta="Orden de cálculo">{String(v.ordenCalculo)}</Dato>
        <Dato etiqueta="En el recibo">{v.imprimeRecibo ? "Se imprime" : "No se imprime"}</Dato>
        {v.dependencias.length > 0 && <Dato etiqueta="Dependencias declaradas">{v.dependencias.map((d) => d.codigo).join(", ")}</Dato>}
        {v.observaciones && <Dato etiqueta="Observaciones">{v.observaciones}</Dato>}
      </dl>
    </article>
  );
}

function Detalle({ c, recargar }: { c: ConceptoDetalle; recargar: () => void }) {
  const { puede, puedeCatalogo } = useAuth();
  const navigate = useNavigate();
  // Lo global (sistema y convenio) lo escribe el superadmin o el equipo con permiso de catálogo; lo propio, quien tenga el permiso de la empresa.
  const global = c.alcance !== "EMPRESA";
  const puedeEditar = global ? puedeCatalogo : puede("conceptos.editar");
  const puedeEliminar = global ? puedeCatalogo : puede("conceptos.eliminar");
  const [pestania, setPestania] = React.useState<Pestania>("versiones");
  const [modal, setModal] = React.useState<"editar" | "eliminar" | { version: VersionConcepto | null } | { baja: VersionConcepto } | { sobre: Sobrescritura | null } | { bajaSobre: Sobrescritura } | null>(null);
  const [avisos, setAvisos] = React.useState<string[]>([]);
  const cerrar = () => setModal(null);
  const nuevaDesde = c.versiones[0] ?? null;
  const nombres = useNombresConvenio();
  const conceptos = useCarga(listarConceptos);
  const nombresConcepto = React.useMemo(() => new Map((conceptos.datos ?? []).map((x) => [x.codigo, x.nmconcepto])), [conceptos.datos]);
  const lectura = (f: string | null) => (f ? explicarFormula(f, nombresConcepto) : null);
  const versionVigente = c.versiones.find((v) => estadoVigencia(v.vigenteDesde, v.vigenteHasta) === "vigente") ?? c.versiones[0] ?? null;
  const ultimaSobre = [...c.sobrescrituras].sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0] ?? null;
  // La empresa personaliza cualquier concepto que ve; en solo lectura o sin permiso, no.
  const puedePersonalizar = puede("conceptos.editar");
  const nombreConvenio = c.idconvenio ? nombres.get(c.idconvenio) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/conceptos" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-primary hover:underline">
          <ChevronLeft className="size-4" aria-hidden="true" /> Conceptos
        </Link>
        <div className="flex flex-wrap gap-2">
          {puedeEditar && (
            <Button type="button" variant="secondary" onClick={() => setModal("editar")}>
              <Pencil className="size-4" aria-hidden="true" /> Editar
            </Button>
          )}
          {puedeEliminar && (
            <Button type="button" variant="ghost" onClick={() => setModal("eliminar")}>
              <Trash2 className="size-4" aria-hidden="true" /> Dar de baja
            </Button>
          )}
        </div>
      </div>
      <div>
        <h2 className="font-heading text-lg font-bold text-brand-navy">{c.nmconcepto}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
          <code>c{c.codigo}</code>
          <BadgeAlcance alcance={c.alcance} />
          {nombreConvenio && <span>Convenio: {nombreConvenio}</span>}
          <EstadoBadge tono={c.activo ? "ok" : "neutro"}>{c.activo ? "Activo" : "Inactivo"}</EstadoBadge>
          {c.esDemo && <EstadoBadge tono="info">Demo</EstadoBadge>}
        </p>
      </div>
      {global && !puedeCatalogo && (
        <Aviso tono="info">
          Este concepto es {c.alcance === "SISTEMA" ? "del sistema" : "de un convenio"} y lo comparten todas las empresas: solo lo edita el equipo de VETRIA con permiso de catálogo. Tu empresa puede personalizarlo con una sobrescritura.
        </Aviso>
      )}
      {c.alcance === "SISTEMA" && <Aviso tono="info">Un concepto del sistema no se liquida hasta que un convenio lo aplica.</Aviso>}
      {avisos.length > 0 && (
        <Aviso tono="aviso" titulo="Se guardó, pero revisá esto" accion={<Button type="button" variant="link" onClick={() => setAvisos([])}>Entendido</Button>}>
          <ul className="list-disc pl-4">
            {avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}

      <Tabs
        ariaLabel="Secciones del concepto"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "versiones", label: `Versiones (${c.versiones.length})` },
          { id: "convenios", label: `Convenios (${c.convenios.length})` },
          { id: "sobrescrituras", label: `Sobrescrituras (${c.sobrescrituras.length})` },
        ]}
      />

      {pestania === "versiones" && (
        <div role="tabpanel" aria-labelledby="tab-versiones" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-text-secondary">Cada versión rige entre sus fechas, ambas inclusive. Una versión nueva no pisa la anterior; las liquidaciones cerradas conservan las reglas con las que se calcularon.</p>
            {puedeEditar && (
              <Button type="button" onClick={() => setModal({ version: null })}>
                <Plus className="size-4" aria-hidden="true" /> Nueva versión
              </Button>
            )}
          </div>
          {c.versiones.length === 0 && <Aviso tono="aviso">Este concepto todavía no tiene versiones: no se liquida hasta cargar la primera con su fórmula.</Aviso>}
          {c.versiones.map((v) => (
            <TarjetaVersion key={v.idconceptoversion} v={v} lectura={lectura} puedeEditar={puedeEditar} puedeEliminar={puedeEliminar} onEditar={() => setModal({ version: v })} onBaja={() => setModal({ baja: v })} />
          ))}
        </div>
      )}

      {pestania === "convenios" && (
        <div role="tabpanel" aria-labelledby="tab-convenios" className="flex flex-col gap-3">
          {c.convenios.length === 0 ? (
            <Aviso tono="info">{c.alcance === "CONVENIO" ? "Los conceptos de convenio entran solos en ese convenio." : c.alcance === "EMPRESA" ? "Los conceptos de empresa entran solos en las liquidaciones de la empresa." : "Ningún convenio aplica este concepto todavía."}</Aviso>
          ) : (
            c.convenios.map((x) => (
              <article key={x.idconvenioconcepto} className="card flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/convenios/${x.convenio.idconvenio}`} className="text-sm font-semibold text-brand-primary hover:underline">
                    {x.convenio.nmconvenio}
                  </Link>
                  <div className="flex items-center gap-2 text-sm text-text-secondary">
                    {textoRango(x.vigenteDesde, x.vigenteHasta)}
                    <VigenciaBadge desde={x.vigenteDesde} hasta={x.vigenteHasta} />
                  </div>
                </div>
                {x.parametros.length > 0 && (
                  <ul className="text-sm">
                    {x.parametros.map((p) => (
                      <li key={p.clave}>
                        <code className="text-xs">param.{p.clave}</code>: <span className="font-tabular">{valorLegible(p)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {pestania === "sobrescrituras" && (
        <div role="tabpanel" aria-labelledby="tab-sobrescrituras" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-text-secondary">
              Cambios que tu empresa le hace a este concepto sin tocar el original: dejar de liquidarlo, usar otra fórmula u otro texto en el recibo, o cargar los parámetros que la fórmula necesita (param.&lt;nombre&gt;).
            </p>
            {puedePersonalizar ? (
              <Button type="button" onClick={() => setModal({ sobre: null })}>
                <Plus className="size-4" aria-hidden="true" /> Nueva personalización
              </Button>
            ) : (
              <p className="text-xs text-text-3">Tu usuario no puede personalizar conceptos.</p>
            )}
          </div>
          {c.sobrescrituras.length === 0 ? (
            <Aviso tono="info">Tu empresa no personalizó este concepto.</Aviso>
          ) : (
            c.sobrescrituras.map((s) => (
              <article key={s.idempresaconcepto} className="card flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{textoRango(s.vigenteDesde, s.vigenteHasta)}</span>
                  <div className="flex items-center gap-2">
                    {!s.activo && <EstadoBadge tono="mal">Desactivado</EstadoBadge>}
                    <VigenciaBadge desde={s.vigenteDesde} hasta={s.vigenteHasta} />
                    {puedePersonalizar && (
                      <span className="flex">
                        <AccionFila icono={Pencil} etiqueta={`Corregir el tramo desde ${formatearFecha(s.vigenteDesde)}`} onClick={() => setModal({ sobre: s })} />
                        <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja el tramo desde ${formatearFecha(s.vigenteDesde)}`} onClick={() => setModal({ bajaSobre: s })} />
                      </span>
                    )}
                  </div>
                </div>
                {s.descripcion && <p className="text-sm">Texto en el recibo: {s.descripcion}</p>}
                <Formula etiqueta="Fórmula propia" texto={s.formula} lectura={lectura(s.formula)} />
                {s.parametros.length > 0 && (
                  <ul className="text-sm">
                    {s.parametros.map((p) => (
                      <li key={p.clave}>
                        <code className="text-xs">param.{p.clave}</code>: <span className="font-tabular">{valorLegible(p)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {modal === "editar" && <ConceptoModal concepto={c} onCerrar={cerrar} onGuardado={recargar} />}
      {modal === "eliminar" && (
        <ConfirmarModal
          titulo="Dar de baja el concepto"
          descripcion={`Se da de baja «${c.nmconcepto}». Si está vigente en un convenio o lo usa la fórmula de otro concepto, el sistema no lo permite.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarConcepto(c.idconcepto);
            navigate("/conceptos", { replace: true });
          }}
          onCerrar={cerrar}
        />
      )}
      {modal && typeof modal === "object" && "version" in modal && (
        <VersionModal
          concepto={c}
          version={modal.version}
          base={nuevaDesde}
          onCerrar={cerrar}
          onGuardado={(adv) => {
            setAvisos(adv);
            recargar();
          }}
        />
      )}
      {modal && typeof modal === "object" && "sobre" in modal && (
        <SobrescrituraModal
          concepto={c}
          sobrescritura={modal.sobre}
          base={ultimaSobre}
          versionVigente={versionVigente}
          nombres={nombresConcepto}
          onCerrar={cerrar}
          onGuardado={(adv) => {
            setAvisos(adv);
            recargar();
          }}
        />
      )}
      {modal && typeof modal === "object" && "bajaSobre" in modal && (
        <ConfirmarModal
          titulo="Dar de baja la personalización"
          descripcion={`Se da de baja el tramo ${textoRango(modal.bajaSobre.vigenteDesde, modal.bajaSobre.vigenteHasta)}. En esas fechas vuelve a regir el concepto original.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarSobrescritura(c.idconcepto, modal.bajaSobre.idempresaconcepto);
            recargar();
          }}
          onCerrar={cerrar}
        />
      )}
      {modal && typeof modal === "object" && "baja" in modal && (
        <ConfirmarModal
          titulo="Dar de baja la versión"
          descripcion={`Se da de baja la versión ${textoRango(modal.baja.vigenteDesde, modal.baja.vigenteHasta)}. La anterior no se reabre sola: si hace falta, corregí su fecha de fin.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarVersion(c.idconcepto, modal.baja.idconceptoversion);
            recargar();
          }}
          onCerrar={cerrar}
        />
      )}
    </div>
  );
}

export default function ConceptoDetallePage() {
  const { id = "" } = useParams();
  const carga = useCarga(() => obtenerConcepto(id), [id]);
  return <EstadoCarga carga={carga}>{(c) => <Detalle c={c} recargar={carga.recargar} />}</EstadoCarga>;
}
