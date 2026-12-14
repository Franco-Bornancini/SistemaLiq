import { KeyRound, Pencil, Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { Dato, Ficha, Vacio } from "@/components/ui/ficha";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import { useAuth } from "@/contexts/AuthContext";
import { emailVisible, formatearFecha, formatearFechaHora } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { obtenerUsuario, type Usuario } from "./api";

const ORIGEN = { empresa: "Cuenta de la empresa", grupo: "Cuenta del grupo", equipo: "Equipo de Vetria" };

interface Props {
  usuario: Usuario;
  onEditar: () => void;
  onExcepciones: () => void;
  onEstado: () => void;
  onCerrar: () => void;
}

// Ficha completa de una persona de la empresa activa. Solo lectura; las acciones abren sus propios modales.
export function DetalleUsuarioModal({ usuario, onEditar, onExcepciones, onEstado, onCerrar }: Props) {
  const { usuario: yo, puede } = useAuth();
  const carga = useCarga(() => obtenerUsuario(usuario.idusuario));
  const propia = usuario.origen === "empresa";
  const soyYo = usuario.idusuario === yo?.idusuario;

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[600px]">
        <ModalEncabezado>
          <ModalTitulo>{usuario.nombreCompleto || usuario.nmusuario}</ModalTitulo>
          <ModalDescripcion>{ORIGEN[usuario.origen]}</ModalDescripcion>
        </ModalEncabezado>
        <ModalCuerpo className="max-sm:max-h-none">
          <EstadoCarga carga={carga}>
            {(u) => (
              <Ficha>
                <Dato etiqueta="Nombre completo">{u.nombreCompleto || <Vacio />}</Dato>
                <Dato etiqueta="Nombre de usuario">{u.nmusuario}</Dato>
                <Dato etiqueta="DNI">{u.dni ?? <Vacio />}</Dato>
                <Dato etiqueta="Email">{emailVisible(u.email)}</Dato>
                <Dato etiqueta="Teléfono">{u.telefono || <Vacio />}</Dato>
                <Dato etiqueta="Estado de la cuenta">
                  <EstadoBadge tono={u.activo ? "ok" : "neutro"}>{u.activo ? "Activa" : "Desactivada"}</EstadoBadge>
                </Dato>
                <Dato etiqueta="Rol en esta empresa">{u.nmrol}</Dato>
                <Dato etiqueta="Origen">{u.origen === "grupo" && u.nmgrupo ? `${ORIGEN.grupo} ${u.nmgrupo}` : ORIGEN[u.origen]}</Dato>
                <Dato etiqueta="Último ingreso">{u.ultimoIngreso ? formatearFechaHora(u.ultimoIngreso) : "Nunca ingresó"}</Dato>
                <Dato etiqueta="Fecha de alta">{formatearFecha(u.alta)}</Dato>
                <Dato etiqueta="Permisos especiales (excepciones al rol)" ancho>
                  {u.excepciones.length === 0 ? (
                    "Ninguno: tiene los permisos de su rol"
                  ) : (
                    <span className="flex flex-wrap gap-1.5">
                      {u.excepciones.map((e) => (
                        <EstadoBadge key={e.clave} tono={e.tipo === "ALLOW" ? "ok" : "mal"}>
                          {e.tipo === "ALLOW" ? "Permite" : "Deniega"} {e.clave}
                        </EstadoBadge>
                      ))}
                    </span>
                  )}
                </Dato>
              </Ficha>
            )}
          </EstadoCarga>
        </ModalCuerpo>
        {propia && (
          <ModalPie>
            {yo?.esSuperadmin && !soyYo && (
              <Button type="button" variant="secondary" onClick={onEstado}>
                <Power className="size-4" aria-hidden="true" /> {usuario.activo ? "Desactivar cuenta" : "Activar cuenta"}
              </Button>
            )}
            {puede("roles.ver") && (
              <Button type="button" variant="secondary" onClick={onExcepciones}>
                <KeyRound className="size-4" aria-hidden="true" /> Excepciones
              </Button>
            )}
            {puede("usuarios.editar") && puede("roles.ver") && (
              <Button type="button" onClick={onEditar}>
                <Pencil className="size-4" aria-hidden="true" /> Editar
              </Button>
            )}
          </ModalPie>
        )}
      </DialogContent>
    </Dialog>
  );
}
