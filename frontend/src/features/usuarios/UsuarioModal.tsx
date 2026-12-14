import { emailVisible } from "@/lib/format";
import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Aviso } from "@/components/ui/aviso";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { type Rol } from "@/features/roles/api";
import { ElegirRol } from "./ElegirRol";
import { crearUsuario, editarUsuario, type Usuario } from "./api";

interface Props {
  /** null = alta. */
  usuario: Usuario | null;
  roles: Rol[];
  onCerrar: () => void;
  onGuardado: () => void;
}

export function UsuarioModal({ usuario, roles, onCerrar, onGuardado }: Props) {
  const { usuario: yo, empresaActiva } = useAuth();
  const [f, setF] = React.useState({
    nombreCompleto: usuario?.nombreCompleto ?? "",
    nmusuario: "",
    email: "",
    dni: "",
    telefono: usuario?.telefono ?? "",
    idrol: usuario ? String(usuario.idrol) : "",
    password: "",
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  const esPropio = usuario?.idusuario === yo?.idusuario;
  const bloqueaRol = esPropio && !yo?.esSuperadmin;
  async function guardar() {
    if (!f.idrol) throw new ApiError("Elegí un rol", 400);
    const comunes = { nombreCompleto: f.nombreCompleto.trim(), telefono: f.telefono.trim() || null, idrol: Number(f.idrol) };
    if (usuario) await editarUsuario(usuario.idusuario, comunes);
    else await crearUsuario({ ...comunes, nmusuario: f.nmusuario.trim(), email: f.email.trim() || null, dni: f.dni.trim(), password: f.password });
    onGuardado();
  }

  return (
    <FormModal
      titulo={usuario ? "Editar usuario" : "Nuevo usuario"}
      descripcion={usuario ? emailVisible(usuario.email) : `Va a poder entrar a ${empresaActiva?.nmempresa}.`}
      textoGuardar={usuario ? "Guardar" : "Crear usuario"}
      onGuardar={guardar}
      onCerrar={onCerrar}
    >
      <Campo label="Nombre completo" requerido>
        {(p) => <Input {...p} required autoComplete="off" {...campo("nombreCompleto")} />}
      </Campo>
      {!usuario && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Nombre de usuario" requerido ayuda="Mínimo 3 caracteres.">
              {(p) => <Input {...p} required minLength={3} autoComplete="off" autoCapitalize="none" {...campo("nmusuario")} />}
            </Campo>
            <Campo label="DNI" requerido ayuda="Sirve para ingresar. Con o sin puntos.">
              {(p) => <Input {...p} required inputMode="numeric" pattern="[0-9.]{7,10}" title="7 u 8 números" autoComplete="off" {...campo("dni")} />}
            </Campo>
          </div>
          <Campo label="Email" ayuda="Opcional. Sin email, ingresa solo con el DNI.">
            {(p) => <Input {...p} type="email" autoComplete="off" {...campo("email")} />}
          </Campo>
        </>
      )}
      <Campo label="Teléfono" ayuda={usuario && usuario.telefono === undefined ? "El sistema todavía no muestra el guardado: escribilo de nuevo o se borra." : undefined}>
        {(p) => <Input {...p} type="tel" autoComplete="off" {...campo("telefono")} />}
      </Campo>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-text-primary">
          ¿Qué va a poder hacer en {empresaActiva?.nmempresa}? <span className="text-destructive">*</span>
        </span>
        <p className="-mt-1 text-xs text-text-secondary">El rol define lo que la persona ve y puede cambiar. Lo podés modificar más adelante.</p>
        {bloqueaRol && <p className="text-xs text-text-secondary">No podés cambiarte el rol a vos mismo.</p>}
        <ElegirRol etiqueta="Rol en esta empresa" roles={roles} valor={f.idrol} onCambiar={(idrol) => setF({ ...f, idrol })} actual={usuario?.idrol} disabled={bloqueaRol} />
      </div>
      {empresaActiva?.modalidad === "TERCERIZADA" && !usuario && (
        <Aviso>Vetria liquida por esta empresa. Normalmente alcanza con cuentas para quien carga novedades o para consultar.</Aviso>
      )}
      {!usuario && (
        <>
          <Campo label="Contraseña inicial" requerido ayuda="10 caracteres o más. Pasásela por un canal seguro.">
            {(p) => <Input {...p} type="password" required minLength={10} autoComplete="new-password" {...campo("password")} />}
          </Campo>
          {yo?.esSuperadmin && <Aviso>Si el email, el DNI o el usuario ya existen, esa cuenta se suma a esta empresa y conserva su contraseña.</Aviso>}
        </>
      )}
    </FormModal>
  );
}
