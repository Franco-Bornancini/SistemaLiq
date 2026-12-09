import * as React from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { fechaParaInput, formatearFecha } from "@/lib/format";
import { PARENTESCOS, eliminarFamiliar, guardarFamiliar, type Familiar, type Legajo, type Parentesco } from "./api";

function FamiliarModal({ idlegajo, familiar, onCerrar, onGuardado }: { idlegajo: string; familiar: Familiar | null; onCerrar: () => void; onGuardado: () => void }) {
  const [f, setF] = React.useState({
    parentesco: familiar?.parentesco ?? ("HIJO" as Parentesco),
    apellido: familiar?.apellido ?? "",
    nombre: familiar?.nombre ?? "",
    nroDocumento: familiar?.nroDocumento ?? "",
    cuil: familiar?.cuil ?? "",
    fechaNacimiento: fechaParaInput(familiar?.fechaNacimiento),
    discapacidad: familiar?.discapacidad ?? false,
    aCargo: familiar?.aCargo ?? false,
    aCargoDesde: fechaParaInput(familiar?.aCargoDesde),
    aCargoHasta: fechaParaInput(familiar?.aCargoHasta),
  });
  const campo = (k: "apellido" | "nombre" | "nroDocumento" | "cuil" | "fechaNacimiento" | "aCargoDesde" | "aCargoHasta") => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }),
  });
  const casilla = (k: "discapacidad" | "aCargo", texto: string) => (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <Checkbox checked={f[k]} onCheckedChange={(v) => setF({ ...f, [k]: v === true })} />
      {texto}
    </label>
  );

  return (
    <FormModal
      titulo={familiar ? "Editar familiar" : "Nuevo familiar"}
      descripcion="Grupo familiar del legajo."
      onCerrar={onCerrar}
      onGuardar={async () => {
        await guardarFamiliar(
          idlegajo,
          {
            parentesco: f.parentesco,
            apellido: f.apellido.trim(),
            nombre: f.nombre.trim(),
            nroDocumento: f.nroDocumento.trim() || null,
            cuil: f.cuil.trim() || null,
            fechaNacimiento: f.fechaNacimiento || null,
            discapacidad: f.discapacidad,
            aCargo: f.aCargo,
            aCargoDesde: (f.aCargo && f.aCargoDesde) || null,
            aCargoHasta: (f.aCargo && f.aCargoHasta) || null,
          },
          familiar?.idlegajofamiliar
        );
        onGuardado();
      }}
    >
      <Campo label="Parentesco" requerido>
        {(p) => (
          <Selector
            {...p}
            valor={f.parentesco}
            onCambiar={(v) => setF({ ...f, parentesco: v as Parentesco })}
            opciones={Object.entries(PARENTESCOS).map(([valor, texto]) => ({ valor, texto }))}
          />
        )}
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Apellido" requerido>
          {(p) => <Input {...p} required autoComplete="off" {...campo("apellido")} />}
        </Campo>
        <Campo label="Nombre" requerido>
          {(p) => <Input {...p} required autoComplete="off" {...campo("nombre")} />}
        </Campo>
        <Campo label="Documento">{(p) => <Input {...p} autoComplete="off" {...campo("nroDocumento")} />}</Campo>
        <Campo label="CUIL">{(p) => <Input {...p} inputMode="numeric" maxLength={13} autoComplete="off" {...campo("cuil")} />}</Campo>
        <Campo label="Fecha de nacimiento">{(p) => <Input {...p} type="date" {...campo("fechaNacimiento")} />}</Campo>
      </div>
      {casilla("discapacidad", "Tiene discapacidad")}
      {casilla("aCargo", "Está a cargo")}
      {f.aCargo && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="A cargo desde">{(p) => <Input {...p} type="date" {...campo("aCargoDesde")} />}</Campo>
          <Campo label="A cargo hasta">{(p) => <Input {...p} type="date" {...campo("aCargoHasta")} />}</Campo>
        </div>
      )}
    </FormModal>
  );
}

export function FamiliaresPanel({ legajo, onGuardado }: { legajo: Legajo; onGuardado: () => void }) {
  const { puede } = useAuth();
  const edita = puede("legajos.editar");
  const [abierto, setAbierto] = React.useState<{ que: "editar"; familiar: Familiar | null } | { que: "borrar"; familiar: Familiar } | null>(null);
  const cerrar = () => setAbierto(null);

  return (
    <>
      {edita && (
        <Button type="button" variant="secondary" className="self-start max-sm:self-stretch" onClick={() => setAbierto({ que: "editar", familiar: null })}>
          <Plus className="size-4" aria-hidden="true" /> Agregar familiar
        </Button>
      )}
      <div className="card overflow-x-auto">
        <table className="tabla-lista w-full">
          <thead>
            <tr>
              <th>Familiar</th>
              <th className="max-sm:hidden">Nacimiento</th>
              <th className="max-sm:hidden">A cargo</th>
              <ThAcciones />
            </tr>
          </thead>
          <tbody>
            {legajo.familiares.length === 0 && <FilaVacia colSpan={4} icono={Users} texto="No hay familiares cargados." />}
            {legajo.familiares.map((x) => {
              const nombre = `${x.apellido}, ${x.nombre}`;
              return (
                <tr key={x.idlegajofamiliar}>
                  <td>
                    <span className="block text-sm font-semibold">{nombre}</span>
                    <span className="block text-xs text-text-secondary">
                      {PARENTESCOS[x.parentesco]}
                      {x.discapacidad && " · con discapacidad"}
                      {x.aCargo && <span className="sm:hidden"> · a cargo</span>}
                    </span>
                  </td>
                  <td className="text-sm max-sm:hidden">{x.fechaNacimiento ? formatearFecha(x.fechaNacimiento) : "—"}</td>
                  <td className="max-sm:hidden">
                    <EstadoBadge tono={x.aCargo ? "ok" : "neutro"}>
                      {x.aCargo ? (x.aCargoDesde ? `Desde ${formatearFecha(x.aCargoDesde)}` : "Sí") : "No"}
                    </EstadoBadge>
                  </td>
                  <CeldaAcciones>
                    {edita && <AccionFila icono={Pencil} etiqueta={`Editar a ${nombre}`} onClick={() => setAbierto({ que: "editar", familiar: x })} />}
                    {edita && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Quitar a ${nombre}`} onClick={() => setAbierto({ que: "borrar", familiar: x })} />}
                  </CeldaAcciones>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {abierto?.que === "editar" && <FamiliarModal idlegajo={legajo.idlegajo} familiar={abierto.familiar} onCerrar={cerrar} onGuardado={onGuardado} />}
      {abierto?.que === "borrar" && (
        <ConfirmarModal
          titulo="¿Quitar familiar?"
          descripcion={`${abierto.familiar.apellido}, ${abierto.familiar.nombre} deja de figurar en el legajo.`}
          textoConfirmar="Quitar"
          onCerrar={cerrar}
          onConfirmar={async () => {
            await eliminarFamiliar(legajo.idlegajo, abierto.familiar.idlegajofamiliar);
            onGuardado();
          }}
        />
      )}
    </>
  );
}
