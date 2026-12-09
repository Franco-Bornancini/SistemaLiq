import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { ApiError, mensajeDeError } from "@/lib/api";
import { fechaParaInput, normalizarDecimal } from "@/lib/format";
import { listarLegajos, type LegajoListado, type TipoNovedad } from "@/features/legajos/api";
import { UNIDADES, crearNovedad, editarNovedad, nombrePeriodo, type Novedad, type Periodo } from "./api";

function BuscadorLegajo({ elegido, onElegir }: { elegido: LegajoListado | null; onElegir: (l: LegajoListado | null) => void }) {
  const [texto, setTexto] = React.useState("");
  const [resultado, setResultado] = React.useState<{ q: string; items: LegajoListado[]; error?: string } | null>(null);
  const q = texto.trim();

  React.useEffect(() => {
    if (!q) return;
    let vigente = true;
    const t = setTimeout(() => {
      // Incluye egresados: una persona que se fue durante el período todavía tiene novedades.
      listarLegajos({ q, estado: "todos", limite: 8 }).then(
        (r) => vigente && setResultado({ q, items: r.items }),
        (err) => vigente && setResultado({ q, items: [], error: mensajeDeError(err) })
      );
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q]);

  const nombre = (l: LegajoListado) => `${l.persona.apellido}, ${l.persona.nombre} (legajo ${l.nrolegajo})`;

  if (elegido) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold">Legajo</p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-soft px-3 py-2">
          <span className="text-sm">{nombre(elegido)}</span>
          <button type="button" className="min-h-11 text-sm font-semibold text-brand-primary" onClick={() => onElegir(null)}>
            Cambiar
          </button>
        </div>
      </div>
    );
  }

  const buscando = q !== "" && resultado?.q !== q;
  return (
    <div className="flex flex-col gap-2">
      <Campo label="Legajo" requerido ayuda="Buscá por apellido, documento, CUIL o número y elegilo de la lista.">
        {(p) => <Input {...p} type="search" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} />}
      </Campo>
      {buscando && <p className="text-xs text-text-secondary">Buscando…</p>}
      {q && !buscando && resultado?.error && <Aviso tono="mal">{resultado.error}</Aviso>}
      {q && !buscando && !resultado?.error && resultado?.items.length === 0 && <p className="text-xs text-text-secondary">Ningún legajo coincide.</p>}
      {q && !buscando && !!resultado?.items.length && (
        <ul className="flex flex-col divide-y divide-divider rounded-lg border border-border-soft">
          {resultado.items.map((l) => (
            <li key={l.idlegajo}>
              <button type="button" className="min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-tint" onClick={() => onElegir(l)}>
                {nombre(l)}
                {l.fechaEgreso && <span className="text-text-3"> · egresado</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NovedadModal({
  novedad,
  periodo,
  tipos,
  onCerrar,
  onGuardado,
}: {
  /** null = alta. */
  novedad: Novedad | null;
  periodo: Periodo;
  tipos: TipoNovedad[];
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [legajo, setLegajo] = React.useState<LegajoListado | null>(null);
  const [f, setF] = React.useState({
    idtiponovedad: novedad ? String(novedad.idtiponovedad) : "",
    valor: (novedad?.cantidad ?? novedad?.importe ?? "").replace(".", ","),
    fechaDesde: fechaParaInput(novedad?.fechaDesde),
    fechaHasta: fechaParaInput(novedad?.fechaHasta),
    observacion: novedad?.observacion ?? "",
    borrador: novedad?.estado === "PENDIENTE",
    corregida: true,
  });

  // El tipo actual puede ser propio de la empresa y no venir en el catálogo global.
  const todos = React.useMemo(() => {
    if (!novedad || tipos.some((t) => t.idtiponovedad === novedad.idtiponovedad)) return tipos;
    return [...tipos, { idtiponovedad: novedad.idtiponovedad, ...novedad.tipoNovedad, requiereRango: Boolean(novedad.fechaDesde) }];
  }, [tipos, novedad]);

  const tipo = todos.find((t) => String(t.idtiponovedad) === f.idtiponovedad);
  const porImporte = tipo?.unidad === "IMPORTE";
  const conFechas = Boolean(tipo?.requiereRango || novedad?.fechaDesde || novedad?.fechaHasta);
  const limites = { min: fechaParaInput(periodo.fechaDesde), max: fechaParaInput(periodo.fechaHasta) };

  async function guardar() {
    if (!novedad && !legajo) throw new ApiError("Elegí un legajo de la lista", 400);
    if (!tipo) throw new ApiError("Elegí el tipo de novedad", 400);
    const valor = normalizarDecimal(f.valor);
    const datos = {
      idtiponovedad: tipo.idtiponovedad,
      cantidad: porImporte ? null : valor,
      importe: porImporte ? valor : null,
      fechaDesde: (conFechas && f.fechaDesde) || null,
      fechaHasta: (conFechas && f.fechaHasta) || null,
      observacion: f.observacion.trim() || null,
    };
    if (novedad) {
      // Sin `estado` el backend conserva "observada"; se manda solo si cambia.
      const estado = f.borrador ? "PENDIENTE" : novedad.estado === "OBSERVADA" && f.corregida ? "CARGADA" : undefined;
      await editarNovedad(novedad.idnovedad, { ...datos, estado });
    } else {
      await crearNovedad({ ...datos, estado: f.borrador ? "PENDIENTE" : "CARGADA", idperiodo: periodo.idperiodo, idlegajo: legajo!.idlegajo });
    }
    onGuardado();
  }

  return (
    <FormModal
      titulo={novedad ? "Editar novedad" : "Nueva novedad"}
      descripcion={
        novedad
          ? `${novedad.legajo.persona.apellido}, ${novedad.legajo.persona.nombre} (legajo ${novedad.legajo.nrolegajo}) · período ${nombrePeriodo(periodo)}`
          : `Período ${nombrePeriodo(periodo)}`
      }
      onCerrar={onCerrar}
      onGuardar={guardar}
    >
      {novedad?.estado === "APROBADA" && <Aviso tono="aviso">Está aprobada: al editarla vuelve a «Cargada» y hay que aprobarla de nuevo.</Aviso>}
      {!novedad && <BuscadorLegajo elegido={legajo} onElegir={setLegajo} />}
      <Campo label="Tipo de novedad" requerido>
        {(p) => (
          <Selector
            {...p}
            valor={f.idtiponovedad}
            onCambiar={(idtiponovedad) => setF({ ...f, idtiponovedad })}
            opciones={todos.map((t) => ({ valor: String(t.idtiponovedad), texto: `${t.nmtiponovedad} (${UNIDADES[t.unidad]})` }))}
          />
        )}
      </Campo>
      {tipo && (
        <Campo label={porImporte ? "Importe" : `Cantidad (${UNIDADES[tipo.unidad]})`} requerido={!f.borrador}>
          {(p) => <Input {...p} inputMode="decimal" autoComplete="off" required={!f.borrador} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />}
        </Campo>
      )}
      {conFechas && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Desde" requerido={tipo?.requiereRango && !f.borrador}>
            {(p) => <Input {...p} type="date" {...limites} required={tipo?.requiereRango && !f.borrador} value={f.fechaDesde} onChange={(e) => setF({ ...f, fechaDesde: e.target.value })} />}
          </Campo>
          <Campo label="Hasta" requerido={tipo?.requiereRango && !f.borrador}>
            {(p) => <Input {...p} type="date" {...limites} required={tipo?.requiereRango && !f.borrador} value={f.fechaHasta} onChange={(e) => setF({ ...f, fechaHasta: e.target.value })} />}
          </Campo>
        </div>
      )}
      <Campo label="Observación">{(p) => <Input {...p} autoComplete="off" value={f.observacion} onChange={(e) => setF({ ...f, observacion: e.target.value })} />}</Campo>
      {(!novedad || novedad.estado === "PENDIENTE") && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox checked={f.borrador} onCheckedChange={(v) => setF({ ...f, borrador: v === true })} />
          Guardar como pendiente (todavía incompleta)
        </label>
      )}
      {novedad?.estado === "OBSERVADA" && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox checked={f.corregida} onCheckedChange={(v) => setF({ ...f, corregida: v === true })} />
          Ya está corregida: pasa a «Cargada»
        </label>
      )}
    </FormModal>
  );
}
