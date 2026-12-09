import * as React from "react";
import { CalendarPlus, ClipboardList, Lock, LockOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { FormModal } from "@/components/ui/form-modal";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge, type TonoEstado } from "@/components/ui/estado-badge";
import { EstadoPantalla, FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { Paginacion } from "@/components/ui/paginacion";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { formatearFecha } from "@/lib/format";
import { catalogosGlobales, type TipoNovedad } from "@/features/legajos/api";
import {
  ESTADOS_NOVEDAD,
  cambiarEstado,
  cerrarPeriodo,
  eliminarNovedad,
  listarNovedades,
  listarPeriodos,
  nombrePeriodo,
  valorNovedad,
  type EstadoNovedad,
  type Novedad,
  type Periodo,
} from "./api";
import { NovedadModal } from "./NovedadModal";
import { AbrirPeriodoModal, ReabrirModal } from "./periodos";

const TONOS: Record<EstadoNovedad, TonoEstado> = { PENDIENTE: "neutro", CARGADA: "info", OBSERVADA: "aviso", APROBADA: "ok" };
const LIMITE = 100;

type Bloque = "APROBADA" | "CARGADA" | "OBSERVADA";

function ObservarModal({ ids, onCerrar, onHecho }: { ids: string[]; onCerrar: () => void; onHecho: () => void }) {
  const [motivo, setMotivo] = React.useState("");
  return (
    <FormModal
      titulo={`Observar ${ids.length} novedad(es)`}
      descripcion="Indicá qué hay que revisar."
      textoGuardar="Observar"
      onCerrar={onCerrar}
      onGuardar={async () => {
        await cambiarEstado(ids, "OBSERVADA", motivo.trim());
        onHecho();
      }}
    >
      <Campo label="Motivo" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
      </Campo>
    </FormModal>
  );
}

function Lista({
  periodo,
  tipos,
  estado,
  tipo,
  version,
  onCambio,
}: {
  periodo: Periodo;
  tipos: TipoNovedad[];
  estado: string;
  tipo: string;
  /** Sube cuando se carga una novedad desde fuera de la lista. */
  version: number;
  onCambio: () => void;
}) {
  const { puede } = useAuth();
  const [pagina, setPagina] = React.useState(1);
  const carga = useCarga(() => listarNovedades({ idperiodo: periodo.idperiodo, estado, idtiponovedad: tipo, pagina, limite: LIMITE }), [pagina, version]);
  const [marcadas, setMarcadas] = React.useState<ReadonlySet<string>>(new Set());
  const [abierto, setAbierto] = React.useState<{ que: "editar" | "borrar"; novedad: Novedad } | { que: "bloque"; estado: Bloque } | null>(null);
  const cerrar = () => setAbierto(null);

  const abiertoElPeriodo = periodo.estado === "ABIERTO";
  const aprueba = abiertoElPeriodo && puede("novedades.aprobar");
  const edita = abiertoElPeriodo && puede("novedades.editar");
  const borra = abiertoElPeriodo && puede("novedades.eliminar");

  const cambio = () => {
    setMarcadas(new Set());
    carga.recargar();
    onCambio();
  };

  return (
    <EstadoCarga carga={carga}>
      {({ items, total }) => {
        // Solo cuenta lo que está a la vista: al cambiar de página no se arrastra selección.
        const ids = items.filter((n) => marcadas.has(n.idnovedad)).map((n) => n.idnovedad);
        const todas = items.length > 0 && ids.length === items.length;
        const marcarTodas = (v: boolean) => setMarcadas(new Set(v ? items.map((n) => n.idnovedad) : []));
        const marcar = (id: string, v: boolean) => {
          const nuevo = new Set(marcadas);
          if (v) nuevo.add(id);
          else nuevo.delete(id);
          setMarcadas(nuevo);
        };
        return (
          <>
            {aprueba && items.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-h-11 items-center gap-3 pr-2 text-sm">
                  <Checkbox checked={todas ? true : ids.length ? "indeterminate" : false} onCheckedChange={(v) => marcarTodas(v === true)} />
                  {ids.length ? `${ids.length} elegida(s)` : "Elegir todas las de la página"}
                </label>
                {ids.length > 0 && (
                  <>
                    <Button type="button" onClick={() => setAbierto({ que: "bloque", estado: "APROBADA" })}>
                      Aprobar
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setAbierto({ que: "bloque", estado: "OBSERVADA" })}>
                      Observar
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setAbierto({ que: "bloque", estado: "CARGADA" })}>
                      Devolver a revisión
                    </Button>
                  </>
                )}
              </div>
            )}

            <div className="card overflow-x-auto" aria-busy={carga.cargando}>
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    {aprueba && (
                      <th className="w-px">
                        <span className="sr-only">Elegir</span>
                      </th>
                    )}
                    <th>Persona y novedad</th>
                    <th className="num">Valor</th>
                    <th className="max-sm:hidden">Estado</th>
                    <ThAcciones />
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && <FilaVacia colSpan={5} icono={ClipboardList} texto="No hay novedades para mostrar." />}
                  {items.map((n) => {
                    const persona = `${n.legajo.persona.apellido}, ${n.legajo.persona.nombre}`;
                    const cual = `${n.tipoNovedad.nmtiponovedad} de ${persona}`;
                    return (
                      <tr key={n.idnovedad}>
                        {aprueba && (
                          <td>
                            <Checkbox aria-label={`Elegir ${cual}`} checked={marcadas.has(n.idnovedad)} onCheckedChange={(v) => marcar(n.idnovedad, v === true)} />
                          </td>
                        )}
                        <td>
                          <span className="block text-sm font-semibold">{persona}</span>
                          <span className="block text-xs text-text-secondary">
                            Legajo {n.legajo.nrolegajo} · {n.tipoNovedad.nmtiponovedad}
                          </span>
                          {n.fechaDesde && (
                            <span className="block text-xs text-text-3">
                              {formatearFecha(n.fechaDesde)}
                              {n.fechaHasta && ` al ${formatearFecha(n.fechaHasta)}`}
                            </span>
                          )}
                          {n.observacion && <span className="block text-xs break-words text-text-3">{n.observacion}</span>}
                          <EstadoBadge tono={TONOS[n.estado]} className="mt-1 sm:hidden">
                            {ESTADOS_NOVEDAD[n.estado]}
                          </EstadoBadge>
                        </td>
                        <td className="num text-sm whitespace-nowrap">{valorNovedad(n)}</td>
                        <td className="max-sm:hidden">
                          <EstadoBadge tono={TONOS[n.estado]}>{ESTADOS_NOVEDAD[n.estado]}</EstadoBadge>
                        </td>
                        <CeldaAcciones>
                          {edita && <AccionFila icono={Pencil} etiqueta={`Editar ${cual}`} onClick={() => setAbierto({ que: "editar", novedad: n })} />}
                          {borra && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Borrar ${cual}`} onClick={() => setAbierto({ que: "borrar", novedad: n })} />}
                        </CeldaAcciones>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Paginacion
              pagina={pagina}
              limite={LIMITE}
              total={total}
              cargando={carga.cargando}
              nombre="novedades"
              onCambiar={(p) => {
                setMarcadas(new Set());
                setPagina(p);
              }}
            />

            {abierto?.que === "editar" && <NovedadModal novedad={abierto.novedad} periodo={periodo} tipos={tipos} onCerrar={cerrar} onGuardado={cambio} />}
            {abierto?.que === "borrar" && (
              <ConfirmarModal
                titulo="¿Borrar la novedad?"
                descripcion={`${abierto.novedad.tipoNovedad.nmtiponovedad} de ${abierto.novedad.legajo.persona.apellido}: ${valorNovedad(abierto.novedad)}.`}
                textoConfirmar="Borrar"
                onCerrar={cerrar}
                onConfirmar={async () => {
                  await eliminarNovedad(abierto.novedad.idnovedad);
                  cambio();
                }}
              />
            )}
            {abierto?.que === "bloque" && abierto.estado === "OBSERVADA" && <ObservarModal ids={ids} onCerrar={cerrar} onHecho={cambio} />}
            {abierto?.que === "bloque" && abierto.estado !== "OBSERVADA" && (
              <ConfirmarModal
                titulo={abierto.estado === "APROBADA" ? `¿Aprobar ${ids.length} novedad(es)?` : `¿Devolver ${ids.length} novedad(es) a revisión?`}
                descripcion="Cambian todas juntas: si alguna no se puede, no cambia ninguna."
                textoConfirmar={abierto.estado === "APROBADA" ? "Aprobar" : "Devolver"}
                peligro={false}
                onCerrar={cerrar}
                onConfirmar={async () => {
                  await cambiarEstado(ids, abierto.estado as "APROBADA" | "CARGADA");
                  cambio();
                }}
              />
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}

export default function NovedadesPage() {
  const { puede } = useAuth();
  const periodos = useCarga(listarPeriodos);
  // Los tipos solo hacen falta para filtrar y cargar: si no se pueden leer, la lista igual se ve.
  const tipos = useCarga(() => catalogosGlobales().then((c) => c.tiposNovedad));
  const [elegido, setElegido] = React.useState<string | null>(null);
  const [estado, setEstado] = React.useState("todos");
  const [tipo, setTipo] = React.useState("todos");
  const [version, setVersion] = React.useState(0);
  const [modal, setModal] = React.useState<"abrir" | "cerrar" | "reabrir" | "nueva" | null>(null);
  const cerrar = () => setModal(null);

  return (
    <EstadoCarga carga={periodos}>
      {(lista) => {
        const periodo = lista.find((p) => p.idperiodo === elegido) ?? lista.find((p) => p.estado === "ABIERTO") ?? lista[0];
        const abierto = periodo?.estado === "ABIERTO";
        return (
          <>
            {abierto && puede("novedades.crear") && (
              <AccionPagina>
                <Button type="button" disabled={!tipos.datos} onClick={() => setModal("nueva")}>
                  <Plus className="size-4" aria-hidden="true" /> Nueva novedad
                </Button>
              </AccionPagina>
            )}

            {!periodo ? (
              <div className="card">
                <EstadoPantalla estado="vacio" icono={CalendarPlus} titulo="Todavía no hay períodos" />
                {puede("periodos.crear") && (
                  <div className="flex justify-center pb-6">
                    <Button type="button" onClick={() => setModal("abrir")}>
                      Abrir el primer período
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <section className="card flex flex-col gap-3 p-4" aria-label="Período">
                  <div className="flex flex-wrap items-center gap-3">
                    <Selector
                      aria-label="Período"
                      className="sm:w-48"
                      valor={periodo.idperiodo}
                      onCambiar={setElegido}
                      opciones={lista.map((p) => ({ valor: p.idperiodo, texto: `${nombrePeriodo(p)}${p.estado === "CERRADO" ? " (cerrado)" : ""}` }))}
                    />
                    <EstadoBadge tono={abierto ? "ok" : "neutro"} icono={abierto ? LockOpen : Lock}>
                      {abierto ? "Abierto" : "Cerrado"}
                    </EstadoBadge>
                    <div className="flex flex-wrap gap-2 sm:ml-auto">
                      {puede("periodos.crear") && (
                        <Button type="button" variant="ghost" onClick={() => setModal("abrir")}>
                          <CalendarPlus className="size-4" aria-hidden="true" /> Abrir período
                        </Button>
                      )}
                      {abierto && puede("periodos.cerrar") && (
                        <Button type="button" variant="secondary" onClick={() => setModal("cerrar")}>
                          Cerrar período
                        </Button>
                      )}
                      {!abierto && puede("periodos.reabrir") && (
                        <Button type="button" variant="secondary" onClick={() => setModal("reabrir")}>
                          Reabrir
                        </Button>
                      )}
                    </div>
                  </div>
                  <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-text-secondary">
                    {Object.entries(ESTADOS_NOVEDAD).map(([clave, texto]) => (
                      <li key={clave}>
                        <strong className="font-tabular text-text-primary">{periodo.novedades[clave as EstadoNovedad] ?? 0}</strong> {texto.toLowerCase()}
                        {periodo.novedades[clave as EstadoNovedad] === 1 ? "" : "s"}
                      </li>
                    ))}
                  </ul>
                </section>

                {!abierto && <Aviso>El período está cerrado: las novedades no se pueden modificar.</Aviso>}
                {tipos.error && <Aviso tono="aviso">No se pudieron cargar los tipos de novedad: {tipos.error}</Aviso>}

                <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
                  <Selector
                    aria-label="Filtrar por estado"
                    valor={estado}
                    onCambiar={setEstado}
                    opciones={[{ valor: "todos", texto: "Todos los estados" }, ...Object.entries(ESTADOS_NOVEDAD).map(([valor, texto]) => ({ valor, texto }))]}
                  />
                  <Selector
                    aria-label="Filtrar por tipo"
                    valor={tipo}
                    onCambiar={setTipo}
                    opciones={[{ valor: "todos", texto: "Todos los tipos" }, ...(tipos.datos ?? []).map((t) => ({ valor: String(t.idtiponovedad), texto: t.nmtiponovedad }))]}
                  />
                </div>

                <Lista
                  key={`${periodo.idperiodo}:${periodo.estado}:${estado}:${tipo}`}
                  periodo={periodo}
                  tipos={tipos.datos ?? []}
                  estado={estado}
                  tipo={tipo}
                  version={version}
                  onCambio={periodos.recargar}
                />
              </>
            )}

            {modal === "abrir" && (
              <AbrirPeriodoModal
                periodos={lista}
                onCerrar={cerrar}
                onAbierto={(id) => {
                  setElegido(id);
                  periodos.recargar();
                }}
              />
            )}
            {modal === "cerrar" && periodo && (
              <ConfirmarModal
                titulo={`¿Cerrar ${nombrePeriodo(periodo)}?`}
                descripcion="Las novedades quedan congeladas. Para cerrar tienen que estar todas aprobadas."
                textoConfirmar="Cerrar período"
                peligro={false}
                onCerrar={cerrar}
                onConfirmar={async () => {
                  await cerrarPeriodo(periodo.idperiodo);
                  setElegido(periodo.idperiodo);
                  periodos.recargar();
                }}
              />
            )}
            {modal === "reabrir" && periodo && (
              <ReabrirModal
                periodo={periodo}
                onCerrar={cerrar}
                onReabierto={() => {
                  setElegido(periodo.idperiodo);
                  periodos.recargar();
                }}
              />
            )}
            {modal === "nueva" && periodo && (
              <NovedadModal
                novedad={null}
                periodo={periodo}
                tipos={tipos.datos ?? []}
                onCerrar={cerrar}
                onGuardado={() => {
                  setVersion((v) => v + 1);
                  periodos.recargar();
                }}
              />
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}
