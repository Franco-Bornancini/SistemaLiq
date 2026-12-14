import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { emailVisible } from "@/lib/format";
import { useAuth } from "@/contexts/AuthContext";

/** Edición de los datos propios (nombre, DNI, teléfono, email). Vale para cualquier rol. */
export function MiCuentaModal({ onCerrar }: { onCerrar: () => void }) {
  const { usuario, recargarSesion } = useAuth();
  const [f, setF] = React.useState({
    nombreCompleto: usuario?.nombreCompleto ?? "",
    email: emailVisible(usuario?.email) === "sin email" ? "" : (usuario?.email ?? ""),
    dni: usuario?.dni ?? "",
    telefono: usuario?.telefono ?? "",
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  async function guardar() {
    await api.patch(
      "/auth/me",
      { nombreCompleto: f.nombreCompleto.trim(), email: f.email.trim() || null, dni: f.dni.trim(), telefono: f.telefono.trim() || null },
      { empresaId: null }
    );
    await recargarSesion();
  }

  return (
    <FormModal titulo="Mi cuenta" descripcion="Tus datos personales. El DNI o el email sirven para ingresar." onGuardar={guardar} onCerrar={onCerrar}>
      <Campo label="Nombre completo" requerido>
        {(p) => <Input {...p} required autoComplete="name" {...campo("nombreCompleto")} />}
      </Campo>
      <Campo label="Email" ayuda={emailVisible(usuario?.email) === "sin email" ? "Hoy no tenés email: ingresás solo con el DNI. Si cargás uno, también podés ingresar con él." : undefined}>
        {(p) => <Input {...p} type="email" autoComplete="email" autoCapitalize="none" {...campo("email")} />}
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="DNI" requerido ayuda="Con o sin puntos.">
          {(p) => <Input {...p} required inputMode="numeric" pattern="[0-9.]{7,10}" title="7 u 8 números" autoComplete="off" {...campo("dni")} />}
        </Campo>
        <Campo label="Teléfono">{(p) => <Input {...p} type="tel" autoComplete="tel" {...campo("telefono")} />}</Campo>
      </div>
    </FormModal>
  );
}

/** Cambio de contraseña propio: pide la actual. */
export function CambiarPasswordModal({ onCerrar }: { onCerrar: () => void }) {
  const [f, setF] = React.useState({ actual: "", nueva: "", repetir: "" });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  async function guardar() {
    if (f.nueva !== f.repetir) throw new ApiError("Las contraseñas nuevas no coinciden", 400);
    await api.post("/auth/me/password", { actual: f.actual, nueva: f.nueva }, { empresaId: null });
  }

  return (
    <FormModal titulo="Cambiar contraseña" descripcion="Necesitamos tu contraseña actual para confirmar que sos vos." textoGuardar="Cambiar contraseña" onGuardar={guardar} onCerrar={onCerrar}>
      <Campo label="Contraseña actual" requerido>
        {(p) => <Input {...p} type="password" required autoComplete="current-password" {...campo("actual")} />}
      </Campo>
      <Campo label="Contraseña nueva" requerido ayuda="Mínimo 10 caracteres.">
        {(p) => <Input {...p} type="password" required minLength={10} autoComplete="new-password" {...campo("nueva")} />}
      </Campo>
      <Campo label="Repetir contraseña nueva" requerido>
        {(p) => <Input {...p} type="password" required minLength={10} autoComplete="new-password" {...campo("repetir")} />}
      </Campo>
    </FormModal>
  );
}
