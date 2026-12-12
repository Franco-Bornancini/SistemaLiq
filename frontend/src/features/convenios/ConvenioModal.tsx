import * as React from "react";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Selector } from "@/components/ui/selector";
import { FormModal } from "@/components/ui/form-modal";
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
  const catalogos = useCarga(catalogosGlobales);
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
      <Campo label="Sindicato" ayuda={catalogos.error ? "No pudimos cargar los sindicatos." : undefined}>
        {(p) => (
          <Selector
            {...p}
            valor={f.idsindicato}
            onCambiar={(v) => setF({ ...f, idsindicato: v })}
            opciones={[{ valor: "ninguno", texto: "Sin sindicato" }, ...(catalogos.datos?.sindicatos ?? []).map((s) => ({ valor: String(s.idsindicato), texto: s.nmsindicato }))]}
          />
        )}
      </Campo>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activo} onCheckedChange={(v) => setF({ ...f, activo: v === true })} />
        Activo (se puede asignar a legajos)
      </label>
    </FormModal>
  );
}
