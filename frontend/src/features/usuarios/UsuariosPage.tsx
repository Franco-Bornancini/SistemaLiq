import { emailVisible } from "@/lib/format";
import * as React from "react";
import { Building2, KeyRound, Lock, Eye, Pencil, Plus, Power, UserMinus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Aviso } from "@/components/ui/aviso";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { listarRoles } from "@/features/roles/api";
import { cambiarEstadoCuenta, listarUsuarios, quitarUsuario, type Usuario } from "./api";
import { UsuarioModal } from "./UsuarioModal";
import { DetalleUsuarioModal } from "./DetalleUsuarioModal";
import { ExcepcionesModal } from "./ExcepcionesModal";

// Cómo se muestra cada origen: las cuentas de la empresa se administran acá; las otras dos solo se miran.
const ORIGENES = {
  empresa: { etiqueta: "Cuenta de la empresa", tono: "neutro" as const },
  grupo: { etiqueta: "Cuenta del grupo", tono: "aviso" as const },
  equipo: { etiqueta: "Equipo de Vetria", tono: "info" as const },
};

type Abierto = { que: "editar"; usuario: Usuario | null } | { que: "ver" | "excepciones" | "quitar" | "estado"; usuario: Usuario } | null;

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
            <Aviso tono="info" titulo="Quiénes entran a esta empresa">
              <span className="flex flex-col gap-1">
                <span>
                  <strong>Cuenta de la empresa:</strong> personas de {empresaActiva?.nmempresa}. Las creás y editás desde acá.
                </span>
                <span>
                  <strong>Cuenta del grupo:</strong> administran todas las empresas del grupo. Se manejan desde el grupo, no desde esta empresa.
                </span>
                <span>
                  <strong>Equipo de Vetria:</strong> personal de Vetria que acompaña a la empresa (en una tercerizada liquida; en autogestión solo mira). Cada ingreso queda en la auditoría.
                </span>
              </span>
            </Aviso>
            <Input type="search" className="max-w-sm" placeholder="Buscar por nombre, email o rol" aria-label="Buscar usuarios" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

            <div className="card overflow-x-auto">
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th className="max-sm:hidden">Rol</th>
                    <th className="max-md:hidden">Origen</th>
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
                    const ajena = u.origen !== "empresa";
                    const origen = ORIGENES[u.origen];
                    const textoOrigen = u.origen === "grupo" ? `Cuenta del grupo${u.nmgrupo ? ` ${u.nmgrupo}` : ""}` : origen.etiqueta;
                    return (
                      <FilaNavegable key={u.idusuario} onAbrir={() => setAbierto({ que: "ver", usuario: u })} className={ajena ? "bg-header-bg/60" : undefined}>
                        <td>
                          <span className="block text-sm font-semibold text-text-primary">
                            {nombre}
                            {soyYo && <span className="ml-2 text-xs font-medium text-text-3">(vos)</span>}
                          </span>
                          <span className="block text-xs break-all text-text-secondary">{emailVisible(u.email)}</span>
                          <span className="mt-1 block text-xs text-text-3 sm:hidden">
                            {u.nmrol}
                          </span>
                          <span className="mt-1 block md:hidden">
                            <EstadoBadge tono={origen.tono} icono={ajena ? Lock : Building2}>
                              {textoOrigen}
                            </EstadoBadge>
                          </span>
                        </td>
                        <td className="text-sm max-sm:hidden">{u.nmrol}</td>
                        <td className="max-md:hidden">
                          <EstadoBadge tono={origen.tono} icono={ajena ? Lock : Building2}>
                            {textoOrigen}
                          </EstadoBadge>
                          {ajena && (
                            <span className="mt-1 block text-xs text-text-secondary">
                              {u.origen === "grupo" ? "Administra todo el grupo" : "Acompaña a la empresa"}
                            </span>
                          )}
                        </td>
                        <td className="max-sm:hidden">
                          <EstadoBadge tono={u.activo ? "ok" : "neutro"}>{u.activo ? "Activa" : "Desactivada"}</EstadoBadge>
                        </td>
                        <CeldaAcciones>
                          <AccionFila icono={Eye} etiqueta={`Ver los datos de ${nombre}`} onClick={() => setAbierto({ que: "ver", usuario: u })} />
                          {ajena ? (
                            <AccionFila
                              icono={Lock}
                              etiqueta={
                                u.origen === "grupo"
                                  ? `${nombre} entra por la cuenta del grupo: no se edita ni se quita desde la empresa`
                                  : `${nombre} es del equipo de Vetria: lo administra el superadmin de Vetria, no la empresa`
                              }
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
                      </FilaNavegable>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {abierto?.que === "ver" && (
              <DetalleUsuarioModal
                usuario={abierto.usuario}
                onEditar={() => setAbierto({ que: "editar", usuario: abierto.usuario })}
                onExcepciones={() => setAbierto({ que: "excepciones", usuario: abierto.usuario })}
                onEstado={() => setAbierto({ que: "estado", usuario: abierto.usuario })}
                onCerrar={cerrar}
              />
            )}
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
