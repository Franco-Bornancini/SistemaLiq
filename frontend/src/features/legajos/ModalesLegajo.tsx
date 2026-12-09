import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { fechaParaInput, formatearFecha, hoyParaInput } from "@/lib/format";
import { agregarCondicion, editarPersona, egresarLegajo, type CatalogosCondicion, type Legajo } from "./api";
import { datosCondicion, datosPersona, formCondicion, formPersona } from "./formularios";
import { PersonaCampos } from "./PersonaCampos";
import { CondicionCampos } from "./CondicionCampos";

interface Props {
  legajo: Legajo;
  catalogos: CatalogosCondicion;
  onCerrar: () => void;
  onGuardado: () => void;
}

export function PersonaModal({ legajo, catalogos, onCerrar, onGuardado }: Props) {
  const [persona, setPersona] = React.useState(() => formPersona(legajo.persona));
  const [extra, setExtra] = React.useState({ fechaAntiguedad: fechaParaInput(legajo.fechaAntiguedad), obs: legajo.obs ?? "" });
  return (
    <FormModal
      titulo="Editar datos personales"
      descripcion={`Legajo ${legajo.nrolegajo}`}
      className="sm:max-w-[760px]"
      onCerrar={onCerrar}
      onGuardar={async () => {
        await editarPersona(legajo.idlegajo, { ...datosPersona(persona), fechaAntiguedad: extra.fechaAntiguedad || null, obs: extra.obs });
        onGuardado();
      }}
    >
      <PersonaCampos f={persona} setF={setPersona} catalogos={catalogos} />
      <Campo label="Antigüedad desde">
        {(p) => <Input {...p} type="date" value={extra.fechaAntiguedad} onChange={(e) => setExtra({ ...extra, fechaAntiguedad: e.target.value })} />}
      </Campo>
      <Campo label="Observaciones">{(p) => <Input {...p} autoComplete="off" value={extra.obs} onChange={(e) => setExtra({ ...extra, obs: e.target.value })} />}</Campo>
    </FormModal>
  );
}

export function CondicionModal({ legajo, catalogos, onCerrar, onGuardado }: Props) {
  const { puede } = useAuth();
  const ultima = legajo.condiciones[0];
  const [f, setF] = React.useState(() => formCondicion(ultima, ultima ? hoyParaInput() : fechaParaInput(legajo.fechaIngreso)));
  return (
    <FormModal
      titulo={ultima ? "Nueva condición" : "Condición inicial"}
      descripcion={ultima ? "No se pisa la anterior: queda en el historial y su vigencia se cierra el día previo." : `Legajo ${legajo.nrolegajo}`}
      className="sm:max-w-[760px]"
      onCerrar={onCerrar}
      onGuardar={async () => {
        await agregarCondicion(legajo.idlegajo, datosCondicion(f));
        onGuardado();
      }}
    >
      {ultima && !puede("legajos.ver_remuneracion") && (
        <Aviso tono="aviso">No tenés permiso para ver la remuneración. Si este legajo tiene una propia, la condición nueva queda sin ella y pasa a la de escala: consultá antes con quien sí la ve.</Aviso>
      )}
      <CondicionCampos f={f} setF={setF} catalogos={catalogos} ayudaDesde={ultima ? `Posterior al ${formatearFecha(ultima.vigenteDesde)}.` : undefined} />
    </FormModal>
  );
}

export function EgresoModal({ legajo, catalogos, onCerrar, onGuardado }: Props) {
  const [f, setF] = React.useState({ fechaEgreso: hoyParaInput(), idmotivoegreso: "", obsEgreso: "" });
  return (
    <FormModal
      titulo="Registrar egreso"
      descripcion="Se cierran la condición y la cuenta vigentes. No se puede deshacer desde acá: un reingreso es un legajo nuevo."
      textoGuardar="Registrar egreso"
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (!f.idmotivoegreso) throw new ApiError("Elegí el motivo del egreso", 400);
        await egresarLegajo(legajo.idlegajo, { fechaEgreso: f.fechaEgreso, idmotivoegreso: Number(f.idmotivoegreso), obsEgreso: f.obsEgreso.trim() || null });
        onGuardado();
      }}
    >
      <Campo label="Fecha de egreso" requerido>
        {(p) => <Input {...p} type="date" required value={f.fechaEgreso} onChange={(e) => setF({ ...f, fechaEgreso: e.target.value })} />}
      </Campo>
      <Campo label="Motivo" requerido>
        {(p) => (
          <Selector
            {...p}
            valor={f.idmotivoegreso}
            onCambiar={(idmotivoegreso) => setF({ ...f, idmotivoegreso })}
            opciones={catalogos.motivosEgreso.map((m) => ({ valor: String(m.idmotivoegreso), texto: m.nmmotivoegreso }))}
          />
        )}
      </Campo>
      <Campo label="Observaciones">{(p) => <Input {...p} autoComplete="off" value={f.obsEgreso} onChange={(e) => setF({ ...f, obsEgreso: e.target.value })} />}</Campo>
    </FormModal>
  );
}
