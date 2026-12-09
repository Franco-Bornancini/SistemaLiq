import * as React from "react";
import { Building2, Pause, Pencil, Play, Plus, Puzzle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { useAuth } from "@/contexts/AuthContext";
import { formatearCuit } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { listarGrupos } from "@/features/grupos/api";
import { ModulosModal } from "@/features/grupos/ModulosModal";
import { cambiarEstadoEmpresa, eliminarEmpresa, listarEmpresas, type Empresa } from "./api";
import { EmpresaModal } from "./EmpresaModal";

type Abierto = { que: "editar"; empresa: Empresa | null } | { que: "modulos" | "estado" | "baja"; empresa: Empresa } | null;

export default function EmpresasPage() {
  const { recargarSesion } = useAuth();
  const carga = useCarga(async () => {
    const [empresas, grupos] = await Promise.all([listarEmpresas(), listarGrupos()]);
    return { empresas, grupos };
  });
  const [abierto, setAbierto] = React.useState<Abierto>(null);
  const cerrar = () => setAbierto(null);
  // El selector de empresa de arriba sale de la sesión: hay que refrescarlo.
  const actualizar = () => {
    carga.recargar();
    recargarSesion();
  };

  return (
    <EstadoCarga carga={carga}>
      {({ empresas, grupos }) => (
        <>
          <AccionPagina>
            <Button type="button" onClick={() => setAbierto({ que: "editar", empresa: null })}>
              <Plus className="size-4" aria-hidden="true" /> Nueva empresa
            </Button>
          </AccionPagina>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th className="max-lg:hidden">CUIT</th>
                  <th className="max-sm:hidden">Grupo</th>
                  <th className="max-sm:hidden">Estado</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {empresas.length === 0 && <FilaVacia colSpan={5} icono={Building2} texto="Todavía no hay empresas. Primero creá un grupo y después la empresa." />}
                {empresas.map((e) => (
                  <tr key={e.idempresa}>
                    <td>
                      <span className="block text-sm font-semibold text-text-primary">{e.nmempresa}</span>
                      <span className="block text-xs text-text-secondary">{e.razonSocial}</span>
                      {!e.activa && <span className="mt-1 block text-xs font-semibold text-text-primary sm:hidden">Suspendida</span>}
                    </td>
                    <td className="font-tabular text-sm whitespace-nowrap max-lg:hidden">{formatearCuit(e.cuit)}</td>
                    <td className="text-sm max-sm:hidden">{e.grupo.nmgrupo}</td>
                    <td className="max-sm:hidden">
                      <EstadoBadge tono={e.activa ? "ok" : "aviso"}>{e.activa ? "Activa" : "Suspendida"}</EstadoBadge>
                    </td>
                    <CeldaAcciones>
                      <AccionFila icono={Pencil} etiqueta={`Editar ${e.nmempresa}`} onClick={() => setAbierto({ que: "editar", empresa: e })} />
                      <AccionFila icono={Puzzle} etiqueta={`Módulos de ${e.nmempresa}`} onClick={() => setAbierto({ que: "modulos", empresa: e })} />
                      <AccionFila icono={e.activa ? Pause : Play} etiqueta={`${e.activa ? "Suspender" : "Reactivar"} ${e.nmempresa}`} onClick={() => setAbierto({ que: "estado", empresa: e })} />
                      <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja ${e.nmempresa}`} onClick={() => setAbierto({ que: "baja", empresa: e })} />
                    </CeldaAcciones>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {abierto?.que === "editar" && <EmpresaModal empresa={abierto.empresa} grupos={grupos} onCerrar={cerrar} onGuardado={actualizar} />}
          {abierto?.que === "modulos" && (
            <ModulosModal idgrupo={abierto.empresa.idgrupo} idempresa={abierto.empresa.idempresa} nombre={abierto.empresa.nmempresa} onCerrar={cerrar} onCambio={recargarSesion} />
          )}
          {abierto?.que === "estado" && (
            <ConfirmarModal
              titulo={abierto.empresa.activa ? "¿Suspender la empresa?" : "¿Reactivar la empresa?"}
              descripcion={
                abierto.empresa.activa
                  ? `Nadie, salvo un superadmin, va a poder operar en ${abierto.empresa.nmempresa}. No se borra nada.`
                  : `Las personas de ${abierto.empresa.nmempresa} vuelven a poder operar.`
              }
              textoConfirmar={abierto.empresa.activa ? "Suspender" : "Reactivar"}
              peligro={abierto.empresa.activa}
              onCerrar={cerrar}
              onConfirmar={async () => {
                await cambiarEstadoEmpresa(abierto.empresa.idempresa, !abierto.empresa.activa);
                actualizar();
              }}
            />
          )}
          {abierto?.que === "baja" && (
            <ConfirmarModal
              titulo="¿Dar de baja la empresa?"
              descripcion={`${abierto.empresa.nmempresa} deja de aparecer en el sistema. No se puede si tiene legajos activos.`}
              textoConfirmar="Dar de baja"
              onCerrar={cerrar}
              onConfirmar={async () => {
                await eliminarEmpresa(abierto.empresa.idempresa);
                actualizar();
              }}
            />
          )}
        </>
      )}
    </EstadoCarga>
  );
}
