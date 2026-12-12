import * as React from "react";
import { KeyRound, Lock, Pencil, Plus, Power, UserMinus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Aviso } from "@/components/ui/aviso";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { listarRoles } from "@/features/roles/api";
import { cambiarEstadoCuenta, listarUsuarios, quitarUsuario, type Usuario } from "./api";
import { UsuarioModal } from "./UsuarioModal";
import { ExcepcionesModal } from "./ExcepcionesModal";

type Abierto = { que: "editar"; usuario: Usuario | null } | { que: "excepciones" | "quitar" | "estado"; usuario: Usuario } | null;

export default function UsuariosPage() {
  const { usuario: yo, puede, empresaActiva } = useAuth();
  // Asignar roles y ver excepciones necesita "Ver roles".
  const verRoles = puede("roles.ver");
  const carga = useCarga(async () => {
    const [usuarios, roles] = await Promise.all([listarUsuarios(), verRoles ? listarRoles() : Promise.resolve([])]);
    return { usuarios, roles };
  });
  const [abierto, setAbierto] = React.useState<Abierto>(null);
  const [buscar, setBuscar] = React.useState("");
  const cerrar = () => setAbierto(null);

  return (
    <EstadoCarga carga={carga}>
      {({ usuarios, roles }) => {
        const texto = buscar.trim().toLowerCase();
        const visibles = usuarios.filter((u) => `${u.nombreCompleto} ${u.nmusuario} ${u.email} ${u.nmrol} ${u.nmgrupo ?? ""}`.toLowerCase().includes(texto));
        return (
          <>
            {puede("usuarios.crear") && verRoles && (
              <AccionPagina>
                <Button type="button" onClick={() => setAbierto({ que: "editar", usuario: null })}>
                  <Plus className="size-4" aria-hidden="true" /> Nuevo usuario
                </Button>
              </AccionPagina>
            )}
            {!verRoles && (puede("usuarios.crear") || puede("usuarios.editar")) && (
              <Aviso>Para dar de alta o editar usuarios también necesitás el permiso «Ver roles».</Aviso>
            )}
            <Input type="search" className="max-w-sm" placeholder="Buscar por nombre, email o rol" aria-label="Buscar usuarios" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

            <div className="card overflow-x-auto">
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th className="max-sm:hidden">Rol</th>
                    <th className="max-lg:hidden">Origen</th>
                    <th className="max-sm:hidden">Estado</th>
                    <ThAcciones />
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 && (
                    <FilaVacia colSpan={5} icono={Users} texto={usuarios.length === 0 ? "Nadie tiene un rol en esta empresa." : "Ningún usuario coincide con la búsqueda."} />
                  )}
                  {visibles.map((u) => {
                    const soyYo = u.idusuario === yo?.idusuario;
                    const nombre = u.nombreCompleto || u.nmusuario;
                    const porGrupo = u.origen === "grupo";
                    return (
                      <tr key={u.idusuario}>
                        <td>
                          <span className="block text-sm font-semibold text-text-primary">
                            {nombre}
                            {soyYo && <span className="ml-2 text-xs font-medium text-text-3">(vos)</span>}
                          </span>
                          <span className="block text-xs break-all text-text-secondary">{u.email}</span>
                          <span className="mt-1 block text-xs text-text-3 sm:hidden">
                            {u.nmrol}
                          </span>
                          {porGrupo && <span className="mt-1 block text-xs text-text-secondary lg:hidden">Entra por la cuenta{u.nmgrupo ? ` ${u.nmgrupo}` : ""}: se administra desde la cuenta, no desde la empresa.</span>}
                        </td>
                        <td className="text-sm max-sm:hidden">{u.nmrol}</td>
                        <td className="max-lg:hidden">
                          <EstadoBadge tono={porGrupo ? "info" : "neutro"} icono={porGrupo ? Lock : undefined}>
                            {porGrupo ? "Por la cuenta" : "Empresa"}
                          </EstadoBadge>
                          {porGrupo && u.nmgrupo && <span className="mt-1 block text-xs text-text-secondary">{u.nmgrupo}</span>}
                        </td>
                        <td className="max-sm:hidden">
                          <EstadoBadge tono={u.activo ? "ok" : "neutro"}>{u.activo ? "Activa" : "Desactivada"}</EstadoBadge>
                        </td>
                        <CeldaAcciones>
                          {porGrupo ? (
                            <AccionFila
                              icono={Lock}
                              etiqueta={`${nombre} entra por la cuenta${u.nmgrupo ? ` ${u.nmgrupo}` : ""}: no se edita ni se quita desde la empresa`}
                              disabled
                            />
                          ) : (
                            <>
                          {puede("usuarios.editar") && verRoles && <AccionFila icono={Pencil} etiqueta={`Editar a ${nombre}`} onClick={() => setAbierto({ que: "editar", usuario: u })} />}
                          {verRoles && <AccionFila icono={KeyRound} etiqueta={`Excepciones de ${nombre}`} onClick={() => setAbierto({ que: "excepciones", usuario: u })} />}
                          {yo?.esSuperadmin && !soyYo && (
                            <AccionFila icono={Power} etiqueta={`${u.activo ? "Desactivar" : "Activar"} la cuenta de ${nombre}`} onClick={() => setAbierto({ que: "estado", usuario: u })} />
                          )}
                          {puede("usuarios.eliminar") && !soyYo && (
                            <AccionFila icono={UserMinus} tono="peligro" etiqueta={`Quitar a ${nombre} de la empresa`} onClick={() => setAbierto({ que: "quitar", usuario: u })} />
                          )}
                            </>
                          )}
                        </CeldaAcciones>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {abierto?.que === "editar" && <UsuarioModal usuario={abierto.usuario} roles={roles} onCerrar={cerrar} onGuardado={carga.recargar} />}
            {abierto?.que === "excepciones" && (
              <ExcepcionesModal usuario={abierto.usuario} rol={roles.find((r) => r.idrol === abierto.usuario.idrol)} onCerrar={cerrar} />
            )}
            {abierto?.que === "quitar" && (
              <ConfirmarModal
                titulo="¿Quitar de la empresa?"
                descripcion={`${abierto.usuario.nombreCompleto || abierto.usuario.nmusuario} deja de entrar a ${empresaActiva?.nmempresa}. La cuenta y sus otras empresas no cambian.`}
                textoConfirmar="Quitar"
                onCerrar={cerrar}
                onConfirmar={async () => {
                  await quitarUsuario(abierto.usuario.idusuario);
                  carga.recargar();
                }}
              />
            )}
            {abierto?.que === "estado" && (
              <ConfirmarModal
                titulo={abierto.usuario.activo ? "¿Desactivar la cuenta?" : "¿Activar la cuenta?"}
                descripcion={
                  abierto.usuario.activo
                    ? "La persona no va a poder ingresar a ninguna de sus empresas."
                    : "La persona vuelve a poder ingresar a sus empresas."
                }
                textoConfirmar={abierto.usuario.activo ? "Desactivar" : "Activar"}
                peligro={abierto.usuario.activo}
                onCerrar={cerrar}
                onConfirmar={async () => {
                  await cambiarEstadoCuenta(abierto.usuario.idusuario, !abierto.usuario.activo);
                  carga.recargar();
                }}
              />
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}
