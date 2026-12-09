import * as React from "react";
import { Columns3, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { FormModal } from "@/components/ui/form-modal";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import type { TipoNovedad } from "@/features/legajos/api";
import { IDENTIFICADORES, eliminarMapeo, guardarMapeo, reglasDe, type Identificador, type Mapeo } from "./api";

function MapeoModal({ mapeo, tipos, onCerrar, onGuardado }: { mapeo: Mapeo | null; tipos: TipoNovedad[]; onCerrar: () => void; onGuardado: () => void }) {
  const reglas = mapeo ? reglasDe(mapeo) : null;
  const [f, setF] = React.useState({
    nmmapeo: mapeo?.nmmapeo ?? "",
    formato: mapeo?.formato ?? ("XLSX" as const),
    hoja: mapeo?.hoja ?? "",
    filaEncabezado: String(mapeo?.filaEncabezado ?? 1),
    legajoPor: reglas?.legajoPor ?? ("nrolegajo" as Identificador),
    columnaLegajo: reglas?.columnaLegajo ?? "Legajo",
    columnaDesde: reglas?.columnaDesde ?? "",
    columnaHasta: reglas?.columnaHasta ?? "",
  });
  // `clave` identifica cada renglón aunque se quite uno del medio.
  const [columnas, setColumnas] = React.useState(() => (reglas?.columnas ?? [{ encabezado: "", tipo: "" }]).map((c, clave) => ({ ...c, clave })));
  const campo = (k: "nmmapeo" | "hoja" | "filaEncabezado" | "columnaLegajo" | "columnaDesde" | "columnaHasta") => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }),
  });
  const cambiar = (clave: number, cambio: Partial<{ encabezado: string; tipo: string }>) => setColumnas(columnas.map((c) => (c.clave === clave ? { ...c, ...cambio } : c)));
  const necesitaRango = columnas.some((c) => tipos.find((t) => t.codigo === c.tipo)?.requiereRango);

  return (
    <FormModal
      titulo={mapeo ? "Editar mapeo" : "Nuevo mapeo"}
      descripcion="Qué dice cada columna de la planilla que te mandan. Los nombres tienen que ser los del encabezado."
      className="sm:max-w-[680px]"
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (columnas.some((c) => !c.tipo)) throw new ApiError("Elegí el tipo de novedad de cada columna", 400);
        await guardarMapeo(
          {
            nmmapeo: f.nmmapeo.trim(),
            formato: f.formato,
            hoja: (f.formato === "XLSX" && f.hoja.trim()) || null,
            filaEncabezado: Number(f.filaEncabezado) || 1,
            mapeo: {
              legajoPor: f.legajoPor,
              columnaLegajo: f.columnaLegajo.trim(),
              columnas: columnas.map((c) => ({ encabezado: c.encabezado.trim(), tipo: c.tipo })),
              columnaDesde: f.columnaDesde.trim() || null,
              columnaHasta: f.columnaHasta.trim() || null,
            },
          },
          mapeo?.idimportacionmapeo
        );
        onGuardado();
      }}
    >
      {mapeo && !reglas && <Aviso tono="aviso">Este mapeo se guardó con un formato que ya no se usa: completalo de nuevo.</Aviso>}
      <Campo label="Nombre del mapeo" requerido>
        {(p) => <Input {...p} required maxLength={120} autoComplete="off" {...campo("nmmapeo")} />}
      </Campo>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo label="Formato">
          {(p) => (
            <Selector
              {...p}
              valor={f.formato}
              onCambiar={(v) => setF({ ...f, formato: v as "XLSX" | "CSV" })}
              opciones={[
                { valor: "XLSX", texto: "Excel (.xlsx)" },
                { valor: "CSV", texto: "CSV" },
              ]}
            />
          )}
        </Campo>
        {f.formato === "XLSX" && (
          <Campo label="Hoja" ayuda="Vacío = la primera.">
            {(p) => <Input {...p} autoComplete="off" {...campo("hoja")} />}
          </Campo>
        )}
        <Campo label="Fila del encabezado">{(p) => <Input {...p} type="number" min={1} max={50} required {...campo("filaEncabezado")} />}</Campo>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="El legajo se identifica por">
          {(p) => (
            <Selector
              {...p}
              valor={f.legajoPor}
              onCambiar={(v) => setF({ ...f, legajoPor: v as Identificador })}
              opciones={Object.entries(IDENTIFICADORES).map(([valor, texto]) => ({ valor, texto }))}
            />
          )}
        </Campo>
        <Campo label="Columna del legajo" requerido>
          {(p) => <Input {...p} required autoComplete="off" {...campo("columnaLegajo")} />}
        </Campo>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="pb-2 text-sm font-bold text-brand-navy">Columnas con novedades</legend>
        {columnas.map((c, i) => (
          <div key={c.clave} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input aria-label={`Encabezado de la columna ${i + 1}`} placeholder="Encabezado, por ejemplo Hs 50%" required autoComplete="off" value={c.encabezado} onChange={(e) => cambiar(c.clave, { encabezado: e.target.value })} />
            <Selector
              aria-label={`Tipo de novedad de la columna ${i + 1}`}
              placeholder="Tipo de novedad"
              valor={c.tipo}
              onCambiar={(tipo) => cambiar(c.clave, { tipo })}
              opciones={tipos.map((t) => ({ valor: t.codigo, texto: t.nmtiponovedad }))}
            />
            <Button type="button" variant="ghost" size="icon" className="self-end sm:self-auto" aria-label={`Quitar la columna ${i + 1}`} disabled={columnas.length === 1} onClick={() => setColumnas(columnas.filter((x) => x.clave !== c.clave))}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="secondary" className="self-start" disabled={columnas.length >= 40} onClick={() => setColumnas([...columnas, { encabezado: "", tipo: "", clave: Math.max(...columnas.map((c) => c.clave)) + 1 }])}>
          <Plus className="size-4" aria-hidden="true" /> Agregar columna
        </Button>
      </fieldset>

      {(necesitaRango || f.columnaDesde || f.columnaHasta) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Columna «desde»" requerido={necesitaRango} ayuda="Para licencias y otros tipos con fechas.">
            {(p) => <Input {...p} required={necesitaRango} autoComplete="off" {...campo("columnaDesde")} />}
          </Campo>
          <Campo label="Columna «hasta»" requerido={necesitaRango}>
            {(p) => <Input {...p} required={necesitaRango} autoComplete="off" {...campo("columnaHasta")} />}
          </Campo>
        </div>
      )}
    </FormModal>
  );
}

export function MapeosPanel({ mapeos, tipos, onCambio }: { mapeos: Mapeo[]; tipos: TipoNovedad[]; onCambio: () => void }) {
  const { puede } = useAuth();
  const administra = puede("importaciones.mapeos");
  const [abierto, setAbierto] = React.useState<{ que: "editar"; mapeo: Mapeo | null } | { que: "borrar"; mapeo: Mapeo } | null>(null);
  const cerrar = () => setAbierto(null);
  const nombreTipo = (codigo: string) => tipos.find((t) => t.codigo === codigo)?.nmtiponovedad ?? codigo;

  return (
    <>
      {administra && (
        <Button type="button" className="self-start max-sm:self-stretch" disabled={tipos.length === 0} onClick={() => setAbierto({ que: "editar", mapeo: null })}>
          <Plus className="size-4" aria-hidden="true" /> Nuevo mapeo
        </Button>
      )}
      <div className="card overflow-x-auto">
        <table className="tabla-lista w-full">
          <thead>
            <tr>
              <th>Mapeo</th>
              <th className="max-sm:hidden">Formato</th>
              <ThAcciones />
            </tr>
          </thead>
          <tbody>
            {mapeos.length === 0 && <FilaVacia colSpan={3} icono={Columns3} texto="Todavía no hay mapeos. Hace falta uno para importar." />}
            {mapeos.map((m) => {
              const reglas = reglasDe(m);
              return (
                <tr key={m.idimportacionmapeo}>
                  <td>
                    <span className="block text-sm font-semibold">{m.nmmapeo}</span>
                    <span className="block text-xs text-text-secondary">
                      {reglas
                        ? `${reglas.columnaLegajo} (${IDENTIFICADORES[reglas.legajoPor]}) · ${reglas.columnas.map((c) => `${c.encabezado} → ${nombreTipo(c.tipo)}`).join(" · ")}`
                        : "Formato antiguo: editalo para poder usarlo."}
                    </span>
                  </td>
                  <td className="text-sm max-sm:hidden">{m.formato}</td>
                  <CeldaAcciones>
                    {administra && <AccionFila icono={Pencil} etiqueta={`Editar ${m.nmmapeo}`} disabled={tipos.length === 0} onClick={() => setAbierto({ que: "editar", mapeo: m })} />}
                    {administra && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Borrar ${m.nmmapeo}`} onClick={() => setAbierto({ que: "borrar", mapeo: m })} />}
                  </CeldaAcciones>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {abierto?.que === "editar" && <MapeoModal mapeo={abierto.mapeo} tipos={tipos} onCerrar={cerrar} onGuardado={onCambio} />}
      {abierto?.que === "borrar" && (
        <ConfirmarModal
          titulo="¿Borrar el mapeo?"
          descripcion={`"${abierto.mapeo.nmmapeo}" deja de estar disponible. Las importaciones hechas con él no cambian.`}
          textoConfirmar="Borrar"
          onCerrar={cerrar}
          onConfirmar={async () => {
            await eliminarMapeo(abierto.mapeo.idimportacionmapeo);
            onCambio();
          }}
        />
      )}
    </>
  );
}
