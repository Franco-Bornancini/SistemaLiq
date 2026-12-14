import * as React from "react";
import { Campo } from "@/components/ui/campo";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { emailVisible } from "@/lib/format";
import { editarDatosMiembro, type MiembroEquipo } from "./api";

// Datos básicos de la persona. El DNI y el email son su acceso y no se cambian acá.
export function DatosMiembroModal({ miembro, onCerrar, onGuardado }: { miembro: MiembroEquipo; onCerrar: () => void; onGuardado: () => void }) {
  const [nombre, setNombre] = React.useState(miembro.nombreCompleto ?? "");
  const [telefono, setTelefono] = React.useState(miembro.telefono ?? "");
  return (
    <FormModal
      titulo="Editar datos del miembro"
      descripcion={`DNI ${miembro.dni ?? "—"} · ${emailVisible(miembro.email)}. El DNI y el email son su acceso: no se cambian desde acá.`}
      onGuardar={async () => {
        await editarDatosMiembro(miembro.idusuario, { nombreCompleto: nombre.trim(), telefono: telefono.trim() || null });
        onGuardado();
      }}
      onCerrar={onCerrar}
    >
      <Campo label="Nombre completo" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      </Campo>
      <Campo label="Teléfono">{(p) => <Input {...p} type="tel" autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} />}</Campo>
    </FormModal>
  );
}
