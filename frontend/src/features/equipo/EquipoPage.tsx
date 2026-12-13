import * as React from "react";
import { Pencil, Plus, UserMinus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { listarEmpresas } from "@/features/empresas/api";
import { listarGrupos, listarModulos } from "@/features/grupos/api";
import { formatearFechaHora } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { listarEquipo, quitarMiembro, type MiembroEquipo } from "./api";
import { EquipoModal } from "./EquipoModal";

type Abierto = { que: "editar"; miembro: MiembroEquipo | null } | { que: "quitar"; miembro: MiembroEquipo } | null;

const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

export default function EquipoPage() {
  const carga = useCarga(async () => {
    const [equipo, grupos, empresas, modulos] = await Promise.all([listarEquipo(), listarGrupos(), listarEmpresas(), listarModulos()]);
    return { equipo, grupos, empresas, modulos };
  });
  const [abierto, setAbierto] = React.useState<Abierto>(null);
  const cerrar = () => setAbierto(null);

  return (
    <EstadoCarga carga={carga}>
      {({ equipo, grupos, empresas, modulos }) => (
        <>
          <AccionPagina>
            <Button type="button" onClick={() => setAbierto({ que: "editar", miembro: null })}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo miembro
            </Button>
          </AccionPagina>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Miembro</th>
                  <th className="max-lg:hidden">Cartera</th>
                  <th className="max-xl:hidden">Módulos</th>
                  <th className="max-md:hidden">Altas</th>
                  <th className="max-sm:hidden">Último ingreso</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {equipo.length === 0 && <FilaVacia colSpan={6} icono={UsersRound} texto="Todavía no hay miembros del equipo. Sumá a quien liquida o acompaña a los clientes." />}
                {equipo.map((m) => (
                  <tr key={m.idusuario}>
                    <td>
                      <span className="block text-sm font-semibold text-text-primary">{m.nombreCompleto ?? m.nmusuario}</span>
                      <span className="block text-xs text-text-secondary">{m.email}</span>
                      {!m.activo && <EstadoBadge tono="aviso">Cuenta inactiva</EstadoBadge>}
                    </td>
                    <td className="text-sm max-lg:hidden">
                      {m.cartera.grupos.length === 0 && m.cartera.empresas.length === 0 ? (
                        <span className="text-text-3">Sin cartera</span>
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
                            {c}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className="text-xs text-text-secondary max-md:hidden">
                      {!m.puedeGestionarEmpresas && !m.puedeGestionarGrupos ? "—" : [m.puedeGestionarEmpresas && "Empresas", m.puedeGestionarGrupos && "Grupos"].filter(Boolean).join(" y ")}
                    </td>
                    <td className="text-sm whitespace-nowrap max-sm:hidden">{m.ultimoIngreso ? formatearFechaHora(m.ultimoIngreso) : "Nunca"}</td>
                    <CeldaAcciones>
                      <AccionFila icono={Pencil} etiqueta={`Editar ${m.nombreCompleto ?? m.nmusuario}`} onClick={() => setAbierto({ que: "editar", miembro: m })} />
                      <AccionFila icono={UserMinus} tono="peligro" etiqueta={`Sacar a ${m.nombreCompleto ?? m.nmusuario} del equipo`} onClick={() => setAbierto({ que: "quitar", miembro: m })} />
                    </CeldaAcciones>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {abierto?.que === "editar" && <EquipoModal miembro={abierto.miembro} grupos={grupos} empresas={empresas} modulos={modulos} onCerrar={cerrar} onGuardado={carga.recargar} />}
          {abierto?.que === "quitar" && (
            <ConfirmarModal
              titulo="¿Sacar del equipo?"
              descripcion={`${abierto.miembro.nombreCompleto ?? abierto.miembro.nmusuario} deja de ver su cartera y sus módulos. Su usuario no se borra.`}
              textoConfirmar="Sacar del equipo"
              onCerrar={cerrar}
              onConfirmar={async () => {
                await quitarMiembro(abierto.miembro.idusuario);
                carga.recargar();
              }}
            />
          )}
        </>
      )}
    </EstadoCarga>
  );
}
