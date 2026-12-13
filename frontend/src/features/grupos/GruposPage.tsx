import * as React from "react";
import { Boxes, Pencil, Plus, Puzzle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/campo";
import { Switch } from "@/components/ui/switch";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { FormModal } from "@/components/ui/form-modal";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { listarEmpresas } from "@/features/empresas/api";
import { crearGrupo, editarGrupo, listarGrupos, type Grupo } from "./api";
import { ModulosModal } from "./ModulosModal";

function GrupoModal({ grupo, onCerrar, onGuardado }: { grupo: Grupo | null; onCerrar: () => void; onGuardado: () => void }) {
  const [nombre, setNombre] = React.useState(grupo?.nmgrupo ?? "");
  const [activo, setActivo] = React.useState(grupo?.activo ?? true);
  return (
    <FormModal
      titulo={grupo ? "Editar grupo" : "Nuevo grupo"}
      descripcion={grupo ? "La cuenta que contrata VETRIA. Puede tener una o varias empresas." : "La cuenta que contrata VETRIA. Se crea con los datos de abajo y después se le suman empresas; los módulos se habilitan al dar de alta cada empresa."}
      textoGuardar={grupo ? "Guardar" : "Crear grupo"}
      onGuardar={async () => {
        if (grupo) await editarGrupo(grupo.idgrupo, { nmgrupo: nombre.trim(), activo });
        else await crearGrupo(nombre.trim());
        onGuardado();
      }}
      onCerrar={onCerrar}
    >
      <Campo label="Nombre" requerido>
        {(p) => <Input {...p} required value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      </Campo>
      {grupo && (
        <label className="flex items-center gap-3 text-sm font-semibold text-text-primary">
          <Switch size="lg" checked={activo} onCheckedChange={setActivo} />
          Grupo activo
        </label>
      )}
    </FormModal>
  );
}

type Abierto = { que: "editar"; grupo: Grupo | null } | { que: "modulos"; grupo: Grupo } | null;

export default function GruposPage() {
  const { recargarSesion, usuario } = useAuth();
  // El equipo con permiso de altas crea y edita grupos; los módulos de cada grupo son solo del superadmin.
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  const carga = useCarga(async () => {
    const [grupos, empresas] = await Promise.all([listarGrupos(), listarEmpresas()]);
    return { grupos, empresas };
  });
  const [abierto, setAbierto] = React.useState<Abierto>(null);
  const cerrar = () => setAbierto(null);

  return (
    <EstadoCarga carga={carga}>
      {({ grupos, empresas }) => (
        <>
          <AccionPagina>
            <Button type="button" onClick={() => setAbierto({ que: "editar", grupo: null })}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo grupo
            </Button>
          </AccionPagina>
          <div className="card overflow-x-auto">
            <table className="tabla-lista w-full">
              <thead>
                <tr>
                  <th>Grupo</th>
                  <th className="max-sm:hidden">Empresas</th>
                  <th>Estado</th>
                  <ThAcciones />
                </tr>
              </thead>
              <tbody>
                {grupos.length === 0 && <FilaVacia colSpan={4} icono={Boxes} texto="Todavía no hay grupos." />}
                {grupos.map((g) => {
                  const suyas = empresas.filter((e) => e.idgrupo === g.idgrupo);
                  return (
                    <tr key={g.idgrupo}>
                      <td className="text-sm font-semibold text-text-primary">{g.nmgrupo}</td>
                      <td className="text-sm max-sm:hidden">{suyas.length === 0 ? "Sin empresas" : suyas.map((e) => e.nmempresa).join(", ")}</td>
                      <td>
                        <EstadoBadge tono={g.activo ? "ok" : "neutro"}>{g.activo ? "Activo" : "Inactivo"}</EstadoBadge>
                      </td>
                      <CeldaAcciones>
                        <AccionFila icono={Pencil} etiqueta={`Editar ${g.nmgrupo}`} onClick={() => setAbierto({ que: "editar", grupo: g })} />
                        {esSuperadmin && <AccionFila icono={Puzzle} etiqueta={`Módulos de ${g.nmgrupo}`} onClick={() => setAbierto({ que: "modulos", grupo: g })} />}
                      </CeldaAcciones>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {abierto?.que === "editar" && (
            <GrupoModal
              grupo={abierto.grupo}
              onCerrar={cerrar}
              onGuardado={() => {
                carga.recargar();
                recargarSesion();
              }}
            />
          )}
          {abierto?.que === "modulos" && <ModulosModal idgrupo={abierto.grupo.idgrupo} nombre={abierto.grupo.nmgrupo} onCerrar={cerrar} onCambio={recargarSesion} />}
        </>
      )}
    </EstadoCarga>
  );
}
