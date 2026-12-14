import * as React from "react";
import { Briefcase, Eye, Plus, UserMinus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { listarEmpresas } from "@/features/empresas/api";
import { listarGrupos, listarModulos } from "@/features/grupos/api";
import { emailVisible, formatearFechaHora } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { useAuth } from "@/contexts/AuthContext";
import { cambiarEstadoMiembro, listarEquipo, quitarMiembro, sinCarteraDe, type MiembroEquipo } from "./api";
import { DatosMiembroModal } from "./DatosMiembroModal";
import { DetalleMiembroModal } from "./DetalleMiembroModal";
import { EquipoModal } from "./EquipoModal";

// «ver» es la ficha; desde ahí se abren los demás y al cerrarlos se vuelve a la ficha.
type Abierto =
  | { que: "ver"; id: number }
  | { que: "editar"; miembro: MiembroEquipo | null; desdeFicha?: boolean }
  | { que: "datos" | "estado"; id: number }
  | { que: "quitar"; miembro: MiembroEquipo }
  | null;

const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

export default function EquipoPage() {
  const carga = useCarga(async () => {
    const [equipo, grupos, empresas, modulos] = await Promise.all([listarEquipo(), listarGrupos(), listarEmpresas(), listarModulos()]);
    return { equipo, grupos, empresas, modulos };
  });
  const { usuario: yo } = useAuth();
  const [abierto, setAbierto] = React.useState<Abierto>(null);
  const cerrar = () => setAbierto(null);

  return (
    <EstadoCarga carga={carga}>
      {({ equipo, grupos, empresas, modulos }) => {
        const idAbierto = abierto && "id" in abierto ? abierto.id : null;
        const miembroAbierto = equipo.find((m) => m.idusuario === idAbierto);
        const volverAFicha = (id: number) => setAbierto({ que: "ver", id });
        return (
        <>
          <AccionPagina>
            <Button type="button" onClick={() => setAbierto({ que: "editar", miembro: null })}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo miembro
            </Button>
          </AccionPagina>
          <Aviso tono="info" titulo="Cómo funciona el equipo de Vetria">
            <span className="flex flex-col gap-1">
              <span>Acá están las personas de Vetria que liquidan y acompañan a los clientes. Cada una ve solo las empresas de su cartera y solo los módulos que le des.</span>
              <span>En una empresa tercerizada opera y liquida. En una de autogestión solo mira y acompaña. Cada vez que entra a una empresa queda registrado en su auditoría.</span>
            </span>
          </Aviso>
          {equipo.some(sinCarteraDe) && (
            <Aviso tono="aviso" titulo="Hay miembros sin cartera">
              Un miembro sin cartera ni módulos solo ve Inicio, Empresa activa y Grupos y módulos. Abrí su ficha (o «Asignar cartera» en la tabla) para darle las empresas y los módulos que va a atender.
            </Aviso>
          )}
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Miembro</th>
                  <th className="max-lg:hidden">Empresas que atiende</th>
                  <th className="max-xl:hidden">Qué módulos ve</th>
                  <th className="max-md:hidden">Puede dar de alta</th>
                  <th className="max-sm:hidden">Último ingreso</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {equipo.length === 0 && <FilaVacia colSpan={6} icono={UsersRound} texto="Todavía no hay nadie en el equipo. Sumá a quien liquida o acompaña a los clientes." />}
                {equipo.map((m) => (
                  <FilaNavegable key={m.idusuario} onAbrir={() => setAbierto({ que: "ver", id: m.idusuario })}>
                    <td>
                      <span className="block text-sm font-semibold text-text-primary">{m.nombreCompleto ?? m.nmusuario}</span>
                      <span className="block text-xs text-text-secondary">{emailVisible(m.email)}</span>
                      {!m.activo && <EstadoBadge tono="aviso">Cuenta inactiva</EstadoBadge>}
                      {sinCarteraDe(m) && <EstadoBadge tono="aviso">Sin cartera</EstadoBadge>}
                    </td>
                    <td className="text-sm max-lg:hidden">
                      {m.cartera.grupos.length === 0 && m.cartera.empresas.length === 0 ? (
                        <span className="flex flex-col items-start gap-1 text-text-secondary">
                          Ninguna: todavía no ve ninguna empresa
                          <Button type="button" size="sm" variant="secondary" onClick={() => setAbierto({ que: "editar", miembro: m })}>
                            <Briefcase className="size-4" aria-hidden="true" /> Asignar cartera
                          </Button>
                        </span>
                      ) : (
                        <>
                          {m.cartera.grupos.length > 0 && <span className="block">{m.cartera.grupos.map((g) => g.nmgrupo).join(", ")}</span>}
                          {m.cartera.empresas.length > 0 && <span className="block text-xs text-text-secondary">{cuenta(m.cartera.empresas.length, "empresa suelta", "empresas sueltas")}: {m.cartera.empresas.map((e) => e.nmempresa).join(", ")}</span>}
                        </>
                      )}
                    </td>
                    <td className="max-xl:hidden">
                      <span className="flex flex-wrap gap-1.5">
                        {m.modulos.length === 0 && <span className="text-xs text-text-3">Ninguno</span>}
                        {m.modulos.map((c) => (
                          <span key={c} className="rounded-md bg-chip-bg px-2 py-0.5 text-xs font-semibold text-chip-text">
                            {modulos.find((x) => x.codigo === c)?.nmmodulo ?? c}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className="text-xs text-text-secondary max-md:hidden">
                      {!m.puedeGestionarEmpresas && !m.puedeGestionarGrupos ? "Nada" : [m.puedeGestionarEmpresas && "Empresas", m.puedeGestionarGrupos && "Grupos"].filter(Boolean).join(" y ")}
                    </td>
                    <td className="text-sm whitespace-nowrap max-sm:hidden">{m.ultimoIngreso ? formatearFechaHora(m.ultimoIngreso) : "Nunca"}</td>
                    <CeldaAcciones>
                      <AccionFila icono={Eye} etiqueta={`Ver los datos de ${m.nombreCompleto ?? m.nmusuario}`} onClick={() => setAbierto({ que: "ver", id: m.idusuario })} />
                      <AccionFila icono={UserMinus} tono="peligro" etiqueta={`Sacar a ${m.nombreCompleto ?? m.nmusuario} del equipo`} onClick={() => setAbierto({ que: "quitar", miembro: m })} />
                    </CeldaAcciones>
                  </FilaNavegable>
                ))}
              </tbody>
            </table>
          </div>

          {abierto?.que === "ver" && miembroAbierto && (
            <DetalleMiembroModal
              miembro={miembroAbierto}
              modulos={modulos}
              empresas={empresas}
              esYo={miembroAbierto.idusuario === yo?.idusuario}
              onEditarDatos={() => setAbierto({ que: "datos", id: miembroAbierto.idusuario })}
              onCartera={() => setAbierto({ que: "editar", miembro: miembroAbierto, desdeFicha: true })}
              onEstado={() => setAbierto({ que: "estado", id: miembroAbierto.idusuario })}
              onCerrar={cerrar}
            />
          )}
          {abierto?.que === "editar" && (
            <EquipoModal
              miembro={abierto.miembro}
              grupos={grupos}
              empresas={empresas}
              modulos={modulos}
              onCerrar={() => (abierto.desdeFicha && abierto.miembro ? volverAFicha(abierto.miembro.idusuario) : cerrar())}
              onGuardado={carga.recargar}
            />
          )}
          {abierto?.que === "datos" && miembroAbierto && (
            <DatosMiembroModal miembro={miembroAbierto} onCerrar={() => volverAFicha(miembroAbierto.idusuario)} onGuardado={carga.recargar} />
          )}
          {abierto?.que === "estado" && miembroAbierto && (
            <ConfirmarModal
              titulo={miembroAbierto.activo ? "¿Desactivar la cuenta?" : "¿Activar la cuenta?"}
              descripcion={miembroAbierto.activo ? "La persona no va a poder ingresar a ninguna empresa." : "La persona vuelve a poder ingresar."}
              textoConfirmar={miembroAbierto.activo ? "Desactivar" : "Activar"}
              peligro={miembroAbierto.activo}
              onCerrar={() => volverAFicha(miembroAbierto.idusuario)}
              onConfirmar={async () => {
                await cambiarEstadoMiembro(miembroAbierto.idusuario, !miembroAbierto.activo);
                carga.recargar();
              }}
            />
          )}
          {abierto?.que === "quitar" && (
            <ConfirmarModal
              titulo="¿Sacar del equipo?"
              descripcion={`${abierto.miembro.nombreCompleto ?? abierto.miembro.nmusuario} deja de ver las empresas que atiende y deja de ser del equipo. Su cuenta no se borra.`}
              textoConfirmar="Sacar del equipo"
              onCerrar={cerrar}
              onConfirmar={async () => {
                await quitarMiembro(abierto.miembro.idusuario);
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
