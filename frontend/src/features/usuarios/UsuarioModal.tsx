import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { ROL_COLABORADOR, type Rol } from "@/features/roles/api";
import { crearUsuario, editarUsuario, type Usuario } from "./api";

interface Props {
  /** null = alta. */
  usuario: Usuario | null;
  roles: Rol[];
  onCerrar: () => void;
  onGuardado: () => void;
}

export function UsuarioModal({ usuario, roles, onCerrar, onGuardado }: Props) {
  const { usuario: yo, puede, empresaActiva } = useAuth();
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
  // Nadie puede asignar un rol con permisos que no tiene.
  const opciones = roles.map((r) => {
    const asignable = r.idrol === usuario?.idrol || r.permisos.every(puede);
    const texto = r.nmrol === ROL_COLABORADOR ? `${r.nmrol} (portal, todavía sin pantallas)` : r.nmrol;
    return { valor: String(r.idrol), texto: asignable ? texto : `${r.nmrol} (tiene permisos que vos no)`, deshabilitada: !asignable };
  });

  async function guardar() {
    if (!f.idrol) throw new ApiError("Elegí un rol", 400);
    const comunes = { nombreCompleto: f.nombreCompleto.trim(), telefono: f.telefono.trim() || null, idrol: Number(f.idrol) };
    if (usuario) await editarUsuario(usuario.idusuario, comunes);
    else await crearUsuario({ ...comunes, nmusuario: f.nmusuario.trim(), email: f.email.trim(), dni: f.dni.trim() || null, password: f.password });
    onGuardado();
  }

  return (
    <FormModal
      titulo={usuario ? "Editar usuario" : "Nuevo usuario"}
      descripcion={usuario ? usuario.email : `Va a poder entrar a ${empresaActiva?.nmempresa}.`}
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
            <Campo label="DNI" ayuda="Sirve para ingresar. Sin puntos.">
              {(p) => <Input {...p} inputMode="numeric" pattern="[0-9]{7,8}" title="7 u 8 números" autoComplete="off" {...campo("dni")} />}
            </Campo>
          </div>
          <Campo label="Email" requerido>
            {(p) => <Input {...p} type="email" required autoComplete="off" {...campo("email")} />}
          </Campo>
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Teléfono" ayuda={usuario && usuario.telefono === undefined ? "El sistema todavía no muestra el guardado: escribilo de nuevo o se borra." : undefined}>
          {(p) => <Input {...p} type="tel" autoComplete="off" {...campo("telefono")} />}
        </Campo>
        <Campo label="Rol en esta empresa" requerido ayuda={bloqueaRol ? "No podés cambiarte el rol a vos mismo." : undefined}>
          {(p) => <Selector {...p} valor={f.idrol} onCambiar={(idrol) => setF({ ...f, idrol })} opciones={opciones} disabled={bloqueaRol} />}
        </Campo>
      </div>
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
