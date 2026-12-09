import * as React from "react";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Selector } from "@/components/ui/selector";
import { FormModal } from "@/components/ui/form-modal";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { CATALOGOS_EMPRESA, eliminarCatalogo, guardarCatalogo, listarCatalogo, type ItemCatalogo, type TipoCatalogo } from "./api";

function CatalogoModal({ tipo, item, onCerrar, onGuardado }: { tipo: TipoCatalogo; item: ItemCatalogo | null; onCerrar: () => void; onGuardado: () => void }) {
  const c = CATALOGOS_EMPRESA[tipo];
  const [f, setF] = React.useState({ nombre: item?.nombre ?? "", codigo: item?.codigo ?? "", activo: item?.activo ?? true });
  return (
    <FormModal
      titulo={`${item ? "Editar" : "Nuevo"} ${c.uno}`}
      descripcion="Es propio de esta empresa."
      onCerrar={onCerrar}
      onGuardar={async () => {
        await guardarCatalogo(tipo, { nombre: f.nombre.trim(), activo: f.activo, ...(c.conCodigo ? { codigo: f.codigo.trim() } : {}) }, item?.id);
        onGuardado();
      }}
    >
      {c.conCodigo && (
        <Campo label="Código" requerido>
          {(p) => <Input {...p} required autoComplete="off" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} />}
        </Campo>
      )}
      <Campo label="Nombre" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />}
      </Campo>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activo} onCheckedChange={(v) => setF({ ...f, activo: v === true })} />
        Activo (se puede asignar)
      </label>
    </FormModal>
  );
}

function Lista({ tipo }: { tipo: TipoCatalogo }) {
  const { puede } = useAuth();
  const c = CATALOGOS_EMPRESA[tipo];
  const carga = useCarga(() => listarCatalogo(tipo), [tipo]);
  const [abierto, setAbierto] = React.useState<{ que: "editar"; item: ItemCatalogo | null } | { que: "borrar"; item: ItemCatalogo } | null>(null);
  const cerrar = () => setAbierto(null);

  return (
    <EstadoCarga carga={carga}>
      {(items) => (
        <>
          {puede("catalogos.crear") && (
            <Button type="button" className="self-start max-sm:self-stretch" onClick={() => setAbierto({ que: "editar", item: null })}>
              <Plus className="size-4" aria-hidden="true" /> Agregar {c.uno}
            </Button>
          )}
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Nombre</th>
                  {c.conCodigo && <th>Código</th>}
                  <th className="max-sm:hidden">Estado</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {items.length === 0 && <FilaVacia colSpan={4} icono={FolderTree} texto={`Todavía no hay ${c.titulo.toLowerCase()}.`} />}
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="text-sm font-semibold">
                      {i.nombre}
                      {!i.activo && <span className="block text-xs font-medium text-text-3 sm:hidden">Inactivo</span>}
                    </td>
                    {c.conCodigo && <td className="text-sm">{i.codigo}</td>}
                    <td className="max-sm:hidden">
                      <EstadoBadge tono={i.activo ? "ok" : "neutro"}>{i.activo ? "Activo" : "Inactivo"}</EstadoBadge>
                    </td>
                    <CeldaAcciones>
                      {puede("catalogos.editar") && <AccionFila icono={Pencil} etiqueta={`Editar ${i.nombre}`} onClick={() => setAbierto({ que: "editar", item: i })} />}
                      {puede("catalogos.eliminar") && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Borrar ${i.nombre}`} onClick={() => setAbierto({ que: "borrar", item: i })} />}
                    </CeldaAcciones>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {abierto?.que === "editar" && <CatalogoModal tipo={tipo} item={abierto.item} onCerrar={cerrar} onGuardado={carga.recargar} />}
          {abierto?.que === "borrar" && (
            <ConfirmarModal
              titulo={`¿Borrar ${c.uno}?`}
              descripcion={`"${abierto.item.nombre}" deja de estar disponible.`}
              textoConfirmar="Borrar"
              onCerrar={cerrar}
              onConfirmar={async () => {
                await eliminarCatalogo(tipo, abierto.item.id);
                carga.recargar();
              }}
            />
          )}
        </>
      )}
    </EstadoCarga>
  );
}

export function CatalogosPanel() {
  const [tipo, setTipo] = React.useState<TipoCatalogo>("centros-costo");
  return (
    <>
      <Selector
        aria-label="Catálogo"
        className="sm:max-w-xs"
        valor={tipo}
        onCambiar={(v) => setTipo(v as TipoCatalogo)}
        opciones={Object.entries(CATALOGOS_EMPRESA).map(([valor, c]) => ({ valor, texto: c.titulo }))}
      />
      <Lista key={tipo} tipo={tipo} />
    </>
  );
}
