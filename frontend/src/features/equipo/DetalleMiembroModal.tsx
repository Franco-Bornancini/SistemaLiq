import { Briefcase, Pencil, Power } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { Dato, Ficha, Vacio } from "@/components/ui/ficha";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import type { Empresa } from "@/features/empresas/api";
import type { Modulo } from "@/features/grupos/api";
import { emailVisible, formatearFecha, formatearFechaHora } from "@/lib/format";
import { sinCarteraDe, type MiembroEquipo } from "./api";
import { ResumenAcceso } from "./ResumenAcceso";

interface Props {
  miembro: MiembroEquipo;
  modulos: Modulo[];
  empresas: Empresa[];
  esYo: boolean;
  onEditarDatos: () => void;
  onCartera: () => void;
  onEstado: () => void;
  onCerrar: () => void;
}

// Ficha completa de un miembro del equipo, con acceso a editar sus datos, su cartera y su estado.
export function DetalleMiembroModal({ miembro: m, modulos, empresas, esYo, onEditarDatos, onCartera, onEstado, onCerrar }: Props) {
  const nombre = m.nombreCompleto ?? m.nmusuario;
  const nombreModulo = (c: string) => modulos.find((x) => x.codigo === c)?.nmmodulo ?? c;
  const altas = [m.puedeGestionarEmpresas && "Empresas", m.puedeGestionarGrupos && "Grupos"].filter(Boolean).join(" y ");

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
        <ModalEncabezado>
          <ModalTitulo>{nombre}</ModalTitulo>
          <ModalDescripcion>Miembro del equipo de Vetria</ModalDescripcion>
        </ModalEncabezado>
        <ModalCuerpo className="max-sm:max-h-none">
          {sinCarteraDe(m) && (
            <Aviso tono="aviso" titulo="Todavía no tiene cartera">
              <span className="flex flex-col items-start gap-2">
                <span>No ve ninguna empresa: solo ve Inicio, Empresa activa y Grupos y módulos. Asignale las empresas o grupos que va a atender{m.modulos.length === 0 ? " y los módulos que puede usar" : ""}.</span>
                <Button type="button" size="sm" onClick={onCartera}>
                  <Briefcase className="size-4" aria-hidden="true" /> Asignar cartera y módulos
                </Button>
              </span>
            </Aviso>
          )}
          <ResumenAcceso
            modulos={m.modulos}
            idsGrupos={m.cartera.grupos.map((g) => g.idgrupo)}
            idsEmpresas={m.cartera.empresas.map((e) => e.idempresa)}
            alcance={m.alcanceEmpresas}
            catalogo={m.catalogo}
            gestionaEmpresas={m.puedeGestionarEmpresas}
            gestionaGrupos={m.puedeGestionarGrupos}
            catalogoModulos={modulos}
          />
          <Ficha>
            <Dato etiqueta="Nombre completo">{nombre}</Dato>
            <Dato etiqueta="Nombre de usuario">{m.nmusuario}</Dato>
            <Dato etiqueta="DNI">{m.dni ?? <Vacio />}</Dato>
            <Dato etiqueta="Email">{emailVisible(m.email)}</Dato>
            <Dato etiqueta="Teléfono">{m.telefono || <Vacio />}</Dato>
            <Dato etiqueta="Estado de la cuenta">
              <EstadoBadge tono={m.activo ? "ok" : "neutro"}>{m.activo ? "Activa" : "Desactivada"}</EstadoBadge>
            </Dato>
            <Dato etiqueta="Rol">{m.nmrol}</Dato>
            <Dato etiqueta="Puede dar de alta">{altas || "Nada"}</Dato>
            <Dato etiqueta="Alcance de empresas">{m.alcanceEmpresas === "TODAS_LECTURA" ? "Todas las empresas" : "Solo su cartera"}</Dato>
            <Dato etiqueta="Seguimiento de la cartera">{m.vistaSeguimiento === "TODAS" ? "Todas las empresas" : m.vistaSeguimiento === "ASIGNADAS" ? "Solo las empresas de su cartera" : "No ve el seguimiento"}</Dato>
            <Dato etiqueta="Catálogo general">{m.catalogo === "EDITAR" ? "Puede verlo, cargarlo y mantenerlo" : m.catalogo === "VER" ? "Puede verlo (sin cargar)" : "Sin acceso propio"}</Dato>
            <Dato etiqueta="Último ingreso">{m.ultimoIngreso ? formatearFechaHora(m.ultimoIngreso) : "Nunca ingresó"}</Dato>
            <Dato etiqueta="Fecha de alta">{formatearFecha(m.alta)}</Dato>
            <Dato etiqueta="Grupos que atiende (con todas sus empresas)" ancho>
              {m.cartera.grupos.length === 0
                ? <Vacio />
                : m.cartera.grupos.map((g) => {
                    const n = empresas.filter((e) => e.idgrupo === g.idgrupo).length;
                    return (
                      <span key={g.idgrupo} className="block">
                        {g.nmgrupo} <span className="text-xs text-text-secondary">({n === 1 ? "1 empresa" : `${n} empresas`})</span>
                      </span>
                    );
                  })}
            </Dato>
            <Dato etiqueta="Empresas sueltas" ancho>
              {m.cartera.empresas.length === 0 ? <Vacio /> : m.cartera.empresas.map((e) => <span key={e.idempresa} className="block">{e.nmempresa}</span>)}
            </Dato>
            <Dato etiqueta="Módulos asignados" ancho>
              {m.modulos.length === 0 ? (
                "Ninguno"
              ) : (
                <span className="flex flex-wrap gap-1.5">
                  {m.modulos.map((c) => (
                    <span key={c} className="rounded-md bg-chip-bg px-2 py-0.5 text-xs font-semibold text-chip-text">
                      {nombreModulo(c)}
                    </span>
                  ))}
                </span>
              )}
            </Dato>
          </Ficha>
        </ModalCuerpo>
        <ModalPie>
          {!esYo && (
            <Button type="button" variant="secondary" onClick={onEstado}>
              <Power className="size-4" aria-hidden="true" /> {m.activo ? "Desactivar cuenta" : "Activar cuenta"}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={onEditarDatos}>
            <Pencil className="size-4" aria-hidden="true" /> Editar datos
          </Button>
          <Button type="button" onClick={onCartera}>
            <Briefcase className="size-4" aria-hidden="true" /> Cartera y módulos
          </Button>
        </ModalPie>
      </DialogContent>
    </Dialog>
  );
}
