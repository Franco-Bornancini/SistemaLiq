import * as React from "react";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Selector } from "@/components/ui/selector";
import { FormModal } from "@/components/ui/form-modal";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { CatalogoModal } from "@/features/catalogos/CatalogoModal";
import { listarCatalogo, metaCatalogos } from "@/features/catalogos/api";
import { catalogosGlobales } from "@/features/legajos/api";
import { useCarga } from "@/lib/useCarga";
import { crearConvenio, editarConvenio, type Convenio } from "./api";

export function ConvenioModal({ convenio, onCerrar, onGuardado }: { convenio: Convenio | null; onCerrar: () => void; onGuardado: () => void }) {
  const [f, setF] = React.useState({
    codigo: convenio?.codigo ?? "",
    nmconvenio: convenio?.nmconvenio ?? "",
    rubro: convenio?.rubro ?? "",
    idsindicato: convenio?.idsindicato ? String(convenio.idsindicato) : "ninguno",
    activo: convenio?.activo ?? true,
  });
  const { puedeCatalogo, puedeVerCatalogo } = useAuth();
  // Con permiso de catálogo los sindicatos salen del catálogo general (no hace falta empresa); si no, del de la empresa.
  const sindicatos = useCarga(async () =>
    puedeVerCatalogo
      ? (await listarCatalogo("sindicatos")).filter((s) => s.activo !== false || String(s.idsindicato) === (convenio?.idsindicato ? String(convenio.idsindicato) : "")).map((s) => ({ idsindicato: Number(s.idsindicato), nmsindicato: String(s.nmsindicato), codigo: s.codigo ? String(s.codigo) : null }))
      : (await catalogosGlobales()).sindicatos.map((s) => ({ idsindicato: s.idsindicato, nmsindicato: s.nmsindicato, codigo: null as string | null }))
  );
  const [creando, setCreando] = React.useState(false);
  const metaSindicatos = useCarga(async () => (puedeCatalogo ? (await metaCatalogos()).find((m) => m.tipo === "sindicatos") ?? null : null), [puedeCatalogo]);
  return (
    <FormModal
      titulo={convenio ? "Editar convenio" : "Nuevo convenio"}
      descripcion="Los convenios son compartidos por todas las empresas: un cambio afecta a todas."
      onCerrar={onCerrar}
      onGuardar={async () => {
        const datos = {
          codigo: f.codigo.trim(),
          nmconvenio: f.nmconvenio.trim(),
          rubro: f.rubro.trim() || null,
          idsindicato: f.idsindicato === "ninguno" ? null : Number(f.idsindicato),
          activo: f.activo,
        };
        if (convenio) await editarConvenio(convenio.idconvenio, datos);
        else await crearConvenio(datos);
        onGuardado();
      }}
    >
      <Campo label="Código" requerido ayuda="Por ejemplo CCT-130-75.">
        {(p) => <Input {...p} required autoComplete="off" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} />}
      </Campo>
      <Campo label="Nombre" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={f.nmconvenio} onChange={(e) => setF({ ...f, nmconvenio: e.target.value })} />}
      </Campo>
      <Campo label="Rubro">
        {(p) => <Input {...p} autoComplete="off" value={f.rubro} onChange={(e) => setF({ ...f, rubro: e.target.value })} />}
      </Campo>
      <Campo label="Sindicato" ayuda={sindicatos.error ? "No pudimos cargar los sindicatos." : undefined}>
        {(p) => (
          <Selector
            {...p}
            valor={f.idsindicato}
            onCambiar={(v) => setF({ ...f, idsindicato: v })}
            opciones={[{ valor: "ninguno", texto: "Sin sindicato" }, ...(sindicatos.datos ?? []).map((s) => ({ valor: String(s.idsindicato), texto: s.codigo ? `${s.nmsindicato} (${s.codigo})` : s.nmsindicato }))]}
          />
        )}
      </Campo>
      {metaSindicatos.datos && (
        <div className="-mt-2 flex">
          <Button type="button" variant="secondary" onClick={() => setCreando(true)}>
            <Plus className="size-4" aria-hidden="true" /> Crear sindicato
          </Button>
        </div>
      )}
      {creando && metaSindicatos.datos && (
        // El envío del formulario de adentro no tiene que llegar al de este convenio (React propaga los eventos por el árbol, aunque el modal esté en un portal).
        <div onSubmit={(e) => e.stopPropagation()}>
          <CatalogoModal
            meta={metaSindicatos.datos}
            fila={null}
            onCerrar={() => setCreando(false)}
            onGuardado={(nuevo) => {
              sindicatos.recargar();
              setF((x) => ({ ...x, idsindicato: String(nuevo.idsindicato) }));
            }}
          />
        </div>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activo} onCheckedChange={(v) => setF({ ...f, activo: v === true })} />
        Activo (se puede asignar a legajos)
      </label>
    </FormModal>
  );
}
