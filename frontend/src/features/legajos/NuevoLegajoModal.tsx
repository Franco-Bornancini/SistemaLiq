import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { hoyParaInput } from "@/lib/format";
import { crearLegajo, type CatalogosCondicion } from "./api";
import { datosCondicion, datosPersona, formCondicion, formPersona } from "./formularios";
import { PersonaCampos } from "./PersonaCampos";
import { CondicionCampos } from "./CondicionCampos";

export function NuevoLegajoModal({ catalogos, onCerrar, onCreado }: { catalogos: CatalogosCondicion; onCerrar: () => void; onCreado: (id: string) => void }) {
  const [persona, setPersona] = React.useState(() => formPersona());
  const [legajo, setLegajo] = React.useState({ nrolegajo: "", fechaIngreso: hoyParaInput(), fechaAntiguedad: "", obs: "" });
  const [conCondicion, setConCondicion] = React.useState(true);
  // Mientras no la toquen, la condición empieza el día del ingreso.
  const [condicion, setCondicion] = React.useState(() => formCondicion(undefined, ""));
  const campo = (k: keyof typeof legajo) => ({ value: legajo[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setLegajo({ ...legajo, [k]: e.target.value }) });
  const condicionVista = { ...condicion, vigenteDesde: condicion.vigenteDesde || legajo.fechaIngreso };

  async function guardar() {
    const creado = await crearLegajo({
      persona: datosPersona(persona),
      legajo: {
        nrolegajo: legajo.nrolegajo ? Number(legajo.nrolegajo) : undefined,
        fechaIngreso: legajo.fechaIngreso,
        fechaAntiguedad: legajo.fechaAntiguedad || null,
        obs: legajo.obs.trim() || null,
      },
      condicion: conCondicion ? datosCondicion(condicionVista) : undefined,
    });
    onCreado(creado.idlegajo);
  }

  return (
    <FormModal titulo="Nuevo legajo" descripcion="Datos de la persona, ingreso y condición inicial." textoGuardar="Crear legajo" onGuardar={guardar} onCerrar={onCerrar} className="sm:max-w-[760px]">
      <Aviso>Si el CUIL es de alguien que ya egresó de esta empresa, se registra como reingreso: un legajo nuevo sobre la misma persona, con los datos personales que ya estaban guardados.</Aviso>
      <h3 className="text-sm font-bold text-brand-navy">Persona</h3>
      <PersonaCampos f={persona} setF={setPersona} catalogos={catalogos} />
      <h3 className="text-sm font-bold text-brand-navy">Ingreso</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo label="Fecha de ingreso" requerido>
          {(p) => <Input {...p} type="date" required {...campo("fechaIngreso")} />}
        </Campo>
        <Campo label="Antigüedad desde" ayuda="Vacío = el ingreso.">
          {(p) => <Input {...p} type="date" {...campo("fechaAntiguedad")} />}
        </Campo>
        <Campo label="Número de legajo" ayuda="Vacío = automático.">
          {(p) => <Input {...p} type="number" min={1} step={1} {...campo("nrolegajo")} />}
        </Campo>
      </div>
      <Campo label="Observaciones">{(p) => <Input {...p} autoComplete="off" {...campo("obs")} />}</Campo>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <Checkbox checked={conCondicion} onCheckedChange={(v) => setConCondicion(v === true)} />
        Cargar la condición inicial ahora
      </label>
      {conCondicion && <CondicionCampos f={condicionVista} setF={setCondicion} catalogos={catalogos} ayudaDesde="No puede ser anterior al ingreso." />}
    </FormModal>
  );
}
