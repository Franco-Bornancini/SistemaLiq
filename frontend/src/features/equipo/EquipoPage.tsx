import * as React from "react";
import { Pencil, Plus, UserMinus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { listarEmpresas } from "@/features/empresas/api";
import { listarGrupos, listarModulos } from "@/features/grupos/api";
import { emailVisible, formatearFechaHora } from "@/lib/format";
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
          <Aviso tono="info" titulo="Cómo funciona el equipo de Vetria">
            <span className="flex flex-col gap-1">
              <span>Acá están las personas de Vetria que liquidan y acompañan a los clientes. Cada una ve solo las empresas de su cartera y solo los módulos que le des.</span>
              <span>En una empresa tercerizada opera y liquida. En una de autogestión solo mira y acompaña. Cada vez que entra a una empresa queda registrado en su auditoría.</span>
            </span>
          </Aviso>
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
                  <tr key={m.idusuario}>
                    <td>
                      <span className="block text-sm font-semibold text-text-primary">{m.nombreCompleto ?? m.nmusuario}</span>
                      <span className="block text-xs text-text-secondary">{emailVisible(m.email)}</span>
                      {!m.activo && <EstadoBadge tono="aviso">Cuenta inactiva</EstadoBadge>}
                    </td>
                    <td className="text-sm max-lg:hidden">
                      {m.cartera.grupos.length === 0 && m.cartera.empresas.length === 0 ? (
                        <span className="text-text-3">Ninguna: todavía no ve ninguna empresa</span>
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
      )}
    </EstadoCarga>
  );
}
