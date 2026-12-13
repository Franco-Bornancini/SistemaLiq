import * as React from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { FormModal } from "@/components/ui/form-modal";
import { Selector } from "@/components/ui/selector";
import { AccionFila, CeldaPrincipal } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { hoyParaInput, fechaParaInput } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { listarConceptos, type ConceptoListado } from "@/features/conceptos/api";
import { explicarFormula } from "@/features/conceptos/lenguaje";
import { agregarConceptoAConvenio, editarConceptoDeConvenio, listarConceptosDeConvenio, quitarConceptoDeConvenio, type ConceptoDeConvenio } from "./api";
import { ParametrosEditor } from "./ParametrosEditor";
import { clavesUsadas, filasDesde, filasParaApi, type FilaParametro } from "./parametros";
import { valorLegible } from "./valores";
import { CamposVigencia, VigenciaBadge } from "./vigencia";
import { textoRango } from "./vigencias";

function nombresDe(conceptos: ConceptoListado[]) {
  return new Map(conceptos.map((c) => [c.codigo, c.nmconcepto]));
}

function ModalAplicacion({
  idconvenio,
  actual,
  aplicables,
  nombres,
  onCerrar,
  onGuardado,
}: {
  idconvenio: number;
  actual: ConceptoDeConvenio | null;
  aplicables: ConceptoListado[];
  nombres: Map<string, string>;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [idconcepto, setIdconcepto] = React.useState(actual?.idconcepto ?? "");
  const [desde, setDesde] = React.useState(actual ? fechaParaInput(actual.vigenteDesde) : hoyParaInput());
  const [hasta, setHasta] = React.useState(actual ? fechaParaInput(actual.vigenteHasta) : "");
  const [params, setParams] = React.useState<FilaParametro[]>(() => filasDesde(actual?.parametros ?? []));
  const elegido = aplicables.find((c) => c.idconcepto === idconcepto) ?? null;
  const v = elegido?.versionVigente ?? null;
  const sugeridas = clavesUsadas(v?.formula, v?.condicion, v?.formulaCantidad);

  return (
    <FormModal
      titulo={actual ? "Parámetros del concepto en el convenio" : "Aplicar un concepto al convenio"}
      descripcion={actual ? `${actual.concepto.codigo} · ${actual.concepto.nmconcepto}` : "Los conceptos del sistema no se liquidan hasta que un convenio los aplica."}
      onCerrar={onCerrar}
      className="sm:max-w-[680px]"
      onGuardar={async () => {
        if (!actual && !idconcepto) throw new Error("Elegí el concepto que querés aplicar");
        const parametros = filasParaApi(params);
        if (actual) await editarConceptoDeConvenio(idconvenio, actual.idconvenioconcepto, { vigenteHasta: hasta || null, parametros });
        else await agregarConceptoAConvenio(idconvenio, { idconcepto, vigenteDesde: desde, vigenteHasta: hasta || null, parametros });
        onGuardado();
      }}
    >
      {!actual && (
        <>
          <Campo label="Concepto" requerido>
            {(p) => (
              <Selector
                {...p}
                valor={idconcepto}
                onCambiar={(x) => {
                  setIdconcepto(x);
                  setParams([]);
                }}
                placeholder="Elegí un concepto"
                opciones={aplicables.map((c) => ({ valor: c.idconcepto, texto: `${c.codigo} · ${c.nmconcepto}` }))}
              />
            )}
          </Campo>
          {aplicables.length === 0 && <Aviso tono="info">No hay conceptos del sistema para aplicar (o ya están todos aplicados).</Aviso>}
        </>
      )}
      {(elegido || actual) && v && (
        <div className="rounded-lg bg-tint px-3 py-2 text-sm">
          <p>
            <span className="font-semibold">Cómo se calcula: </span>
            {v.condicion && <>si {explicarFormula(v.condicion, nombres)}, </>}
            {explicarFormula(v.formula, nombres)}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Fórmula técnica: <code className="break-all">{v.formula}</code>
          </p>
        </div>
      )}
      <CamposVigencia desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta} desdeFijo={Boolean(actual)} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold text-text-primary">Parámetros del convenio</legend>
        <p className="text-xs text-text-3">Valores que la fórmula lee como param.&lt;nombre&gt;. Cada empresa los puede pisar con los suyos.</p>
        <ParametrosEditor filas={params} onCambiar={setParams} sugeridas={sugeridas} />
      </fieldset>
    </FormModal>
  );
}

/** Conceptos que aplica un convenio. Solo el superadmin los escribe; el resto los ve con la fórmula en palabras. */
export function ConceptosAplicados({ idconvenio }: { idconvenio: number }) {
  const { puede, usuario } = useAuth();
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  const puedeEscribir = esSuperadmin;
  const carga = useCarga(() => listarConceptosDeConvenio(idconvenio), [idconvenio]);
  const conceptos = useCarga(listarConceptos);
  const verConcepto = puede("conceptos.ver");
  const [modal, setModal] = React.useState<{ aplicar: ConceptoDeConvenio | null } | { quitar: ConceptoDeConvenio } | null>(null);
  const nombres = React.useMemo(() => nombresDe(conceptos.datos ?? []), [conceptos.datos]);
  const porId = React.useMemo(() => new Map((conceptos.datos ?? []).map((c) => [c.idconcepto, c])), [conceptos.datos]);

  return (
    <EstadoCarga carga={carga}>
      {(lista: ConceptoDeConvenio[]) => {
        const aplicados = new Set(lista.filter((c) => !c.vigenteHasta).map((c) => c.idconcepto));
        const aplicables = (conceptos.datos ?? []).filter((c) => c.alcance === "SISTEMA" && !aplicados.has(c.idconcepto));
        return (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-2xl text-sm text-text-secondary">
                Conceptos del sistema que este convenio aplica, con los parámetros que les fija (param.&lt;nombre&gt; en las fórmulas). Los conceptos propios del convenio y los de cada empresa entran solos en las liquidaciones.
              </p>
              {puedeEscribir && (
                <Button type="button" onClick={() => setModal({ aplicar: null })} disabled={!conceptos.datos}>
                  <Plus className="size-4" aria-hidden="true" /> Aplicar un concepto
                </Button>
              )}
            </div>
            {!puedeEscribir && (
              <Aviso tono="info">
                Los conceptos de un convenio los define el equipo de VETRIA. Si necesitás uno propio, creá un concepto de tu empresa en Conceptos: entra solo en tus liquidaciones. Para cambiar un valor de un concepto del convenio, personalizalo desde su pantalla.
              </Aviso>
            )}
            <Aviso tono="info">
              Los conceptos se aplican a todo el convenio: valen para todas sus categorías. Para que uno dependa de la categoría, usá en la fórmula los datos de la escala (por ejemplo basico_escala), que cambian con cada categoría. Quien está fuera de convenio solo recibe los conceptos propios de su empresa.
            </Aviso>
            <div className="card overflow-x-auto">
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>Concepto</th>
                    <th className="max-md:hidden">Vigencia</th>
                    <th>Parámetros</th>
                    {puedeEscribir && <th className="w-24"><span className="sr-only">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {lista.length === 0 && <FilaVacia colSpan={puedeEscribir ? 4 : 3} texto="Este convenio no aplica conceptos del sistema. Sus propios conceptos aparecen en Conceptos." />}
                  {lista.map((c) => {
                    const v = porId.get(c.idconcepto)?.versionVigente;
                    return (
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
                          {v && <p className="mt-1 max-w-md text-xs text-text-secondary">{explicarFormula(v.formula, nombres)}</p>}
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
                        {puedeEscribir && (
                          <td>
                            <span className="flex">
                              <AccionFila icono={Pencil} etiqueta={`Editar parámetros de ${c.concepto.nmconcepto}`} onClick={() => setModal({ aplicar: c })} />
                              <AccionFila icono={Trash2} tono="peligro" etiqueta={`Quitar ${c.concepto.nmconcepto} del convenio`} onClick={() => setModal({ quitar: c })} />
                            </span>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {modal && "aplicar" in modal && (
              <ModalAplicacion idconvenio={idconvenio} actual={modal.aplicar} aplicables={aplicables} nombres={nombres} onCerrar={() => setModal(null)} onGuardado={carga.recargar} />
            )}
            {modal && "quitar" in modal && (
              <ConfirmarModal
                titulo="Quitar el concepto del convenio"
                descripcion={`Se da de baja «${modal.quitar.concepto.nmconcepto}» en este convenio: deja de liquidarse a sus legajos. Las liquidaciones cerradas no cambian.`}
                textoConfirmar="Quitar"
                onConfirmar={async () => {
                  await quitarConceptoDeConvenio(idconvenio, modal.quitar.idconvenioconcepto);
                  carga.recargar();
                }}
                onCerrar={() => setModal(null)}
              />
            )}
          </div>
        );
      }}
    </EstadoCarga>
  );
}
