import * as React from "react";
import { Library, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { Input } from "@/components/ui/input";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";
import { useCarga } from "@/lib/useCarga";
import { cambiarEstadoCatalogo, eliminarDeCatalogo, ETIQUETAS_UNIDAD, listarCatalogo, metaCatalogos, type FilaCatalogo, type MetaCatalogo, type TipoCatalogo } from "./api";
import { CatalogoModal } from "./CatalogoModal";

const TITULOS: Record<TipoCatalogo, string> = {
  sindicatos: "Sindicatos",
  "obras-sociales": "Obras sociales",
  bancos: "Bancos",
  provincias: "Provincias",
  "motivos-egreso": "Motivos de egreso",
  "tipos-novedad": "Tipos de novedad",
};

function valorDe(valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (valor === true) return "Sí";
  if (valor === false) return "No";
  return ETIQUETAS_UNIDAD[String(valor)] ?? String(valor);
}

function TablaCatalogo({ meta, puedeEditar }: { meta: MetaCatalogo; puedeEditar: boolean }) {
  const carga = useCarga(() => listarCatalogo(meta.tipo), [meta.tipo]);
  const [q, setQ] = React.useState("");
  const [modal, setModal] = React.useState<{ fila: FilaCatalogo | null } | null>(null);
  const [aBorrar, setABorrar] = React.useState<FilaCatalogo | null>(null);
  // La columna de estado solo cuando el catálogo lo tiene; el campo «booleano» (p. ej. requiere rango) se muestra como columna común.
  const columnas = meta.campos.filter((c) => c.clave !== meta.nombre && c.clave !== "idpais");
  const [errorAccion, setErrorAccion] = React.useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="sm:max-w-xs sm:flex-1">
          <Input aria-label={`Buscar en ${TITULOS[meta.tipo].toLowerCase()}`} placeholder="Buscar por nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {puedeEditar && (
          <Button type="button" onClick={() => setModal({ fila: null })}>
            <Plus className="size-4" aria-hidden="true" /> Nuevo: {meta.etiqueta.toLowerCase()}
          </Button>
        )}
      </div>
      {errorAccion && <Aviso tono="mal">{errorAccion}</Aviso>}
      <EstadoCarga carga={carga}>
        {(lista) => {
          const t = q.trim().toLowerCase();
          const visibles = t ? lista.filter((f) => `${f[meta.nombre]} ${columnas.map((c) => f[c.clave] ?? "").join(" ")}`.toLowerCase().includes(t)) : lista;
          return (
            <div className="card overflow-x-auto" aria-busy={carga.cargando}>
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>{meta.campos.find((c) => c.clave === meta.nombre)?.etiqueta ?? "Nombre"}</th>
                    {columnas.map((c) => (
                      <th key={c.clave} className="max-md:hidden">
                        {c.etiqueta}
                      </th>
                    ))}
                    {meta.tieneActivo && <th>Estado</th>}
                    <th className="num max-md:hidden">En uso</th>
                    {puedeEditar && <ThAcciones />}
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 && <FilaVacia colSpan={columnas.length + 4} icono={Library} texto={t ? "Nada coincide con la búsqueda." : "Todavía no hay nada cargado."} />}
                  {visibles.map((f) => {
                    const id = String(f[meta.pk]);
                    const activo = f.activo !== false;
                    return (
                      <tr key={id}>
                        <td className="font-semibold text-text-primary">{String(f[meta.nombre])}</td>
                        {columnas.map((c) => (
                          <td key={c.clave} className="max-md:hidden">
                            {valorDe(f[c.clave])}
                          </td>
                        ))}
                        {meta.tieneActivo && (
                          <td>
                            <div className="flex flex-wrap gap-1.5">
                              <EstadoBadge tono={activo ? "ok" : "neutro"}>{activo ? "Activo" : "Inactivo"}</EstadoBadge>
                              {f.esDemo === true && <EstadoBadge tono="info">Demo</EstadoBadge>}
                            </div>
                          </td>
                        )}
                        <td className="num max-md:hidden">{f.enUso}</td>
                        {puedeEditar && (
                          <CeldaAcciones>
                            <AccionFila icono={Pencil} etiqueta="Editar" onClick={() => setModal({ fila: f })} />
                            {meta.tieneActivo && (
                              <AccionFila
                                icono={Power}
                                etiqueta={activo ? "Desactivar" : "Activar"}
                                onClick={async () => {
                                  setErrorAccion(null);
                                  try {
                                    await cambiarEstadoCatalogo(meta.tipo, id, !activo);
                                    carga.recargar();
                                  } catch (e) {
                                    setErrorAccion(mensajeDeError(e, "No se pudo cambiar el estado"));
                                  }
                                }}
                              />
                            )}
                            <AccionFila icono={Trash2} etiqueta={f.enUso > 0 ? "En uso: no se puede eliminar, desactivalo" : "Eliminar"} tono="peligro" disabled={f.enUso > 0} onClick={() => setABorrar(f)} />
                          </CeldaAcciones>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }}
      </EstadoCarga>
      {modal && <CatalogoModal meta={meta} fila={modal.fila} onCerrar={() => setModal(null)} onGuardado={carga.recargar} />}
      {aBorrar && (
        <ConfirmarModal
          titulo={`Eliminar ${meta.etiqueta.toLowerCase()}`}
          descripcion={`Vas a eliminar «${String(aBorrar[meta.nombre])}» de todas las empresas. Solo se puede si nadie lo usa.`}
          textoConfirmar="Eliminar"
          onConfirmar={async () => {
            await eliminarDeCatalogo(meta.tipo, String(aBorrar[meta.pk]));
            carga.recargar();
          }}
          onCerrar={() => setABorrar(null)}
        />
      )}
    </div>
  );
}

export default function CatalogosPage() {
  const { puedeCatalogo } = useAuth();
  const metas = useCarga(metaCatalogos);
  const [activa, setActiva] = React.useState<TipoCatalogo>("sindicatos");
  return (
    <>
      <EstadoCarga carga={metas}>
        {(lista) => {
          const meta = lista.find((m) => m.tipo === activa) ?? lista[0];
          return (
            <div className="flex flex-col gap-5">
              <Tabs ariaLabel="Catálogo" activa={meta.tipo} onCambiar={setActiva} pestanias={lista.map((m) => ({ id: m.tipo, label: TITULOS[m.tipo] }))} />
              <TablaCatalogo key={meta.tipo} meta={meta} puedeEditar={puedeCatalogo} />
            </div>
          );
        }}
      </EstadoCarga>
    </>
  );
}
