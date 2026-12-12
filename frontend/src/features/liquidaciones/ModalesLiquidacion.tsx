import * as React from "react";
import { Loader2 } from "lucide-react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ApiError, mensajeDeError } from "@/lib/api";
import { cerrarLiquidacion, esConflictoDeDatos, type ResultadoCierre } from "./api";

/** Reapertura y anulación: el motivo es obligatorio y queda en la auditoría. */
export function MotivoModal({
  titulo,
  descripcion,
  textoGuardar,
  onCerrar,
  onConfirmar,
}: {
  titulo: string;
  descripcion: React.ReactNode;
  textoGuardar: string;
  onCerrar: () => void;
  onConfirmar: (motivo: string) => Promise<unknown>;
}) {
  const [motivo, setMotivo] = React.useState("");
  return (
    <FormModal
      titulo={titulo}
      descripcion={descripcion}
      textoGuardar={textoGuardar}
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (motivo.trim().length < 5) throw new ApiError("Indicá el motivo (5 caracteres o más)", 400);
        await onConfirmar(motivo.trim());
      }}
    >
      <Campo label="Motivo" requerido ayuda="Queda registrado en la auditoría.">
        {(p) => <Input {...p} required minLength={5} autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
      </Campo>
    </FormModal>
  );
}

export function CerrarLiquidacionModal({
  id,
  conError,
  onCerrar,
  onCerrada,
  onRecalcular,
}: {
  id: string;
  conError: number;
  onCerrar: () => void;
  onCerrada: (r: ResultadoCierre) => void;
  /** Vuelve a calcular y cierra el modal. */
  onRecalcular: () => Promise<unknown>;
}) {
  const [omitir, setOmitir] = React.useState(false);
  const [entiendo, setEntiendo] = React.useState(false);
  const [cambio, setCambio] = React.useState(false);
  const [recalculando, setRecalculando] = React.useState(false);
  const [errorRecalculo, setErrorRecalculo] = React.useState<string | null>(null);

  async function recalcular() {
    setErrorRecalculo(null);
    setRecalculando(true);
    try {
      await onRecalcular();
      onCerrar();
    } catch (err) {
      setErrorRecalculo(mensajeDeError(err));
      setRecalculando(false);
    }
  }

  return (
    <FormModal
      titulo="Cerrar la liquidación"
      descripcion="Se congela lo que revisaste y se numeran los recibos."
      textoGuardar="Cerrar liquidación"
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (!entiendo) throw new ApiError("Confirmá que entendés que el cierre es irreversible salvo reapertura", 400);
        if (conError > 0 && !omitir) throw new ApiError(`Hay ${conError} legajo(s) con error: marcá la opción de omitirlos o volvé a calcular tras corregirlos`, 400);
        try {
          onCerrada(await cerrarLiquidacion(id, omitir));
        } catch (err) {
          if (esConflictoDeDatos(err)) setCambio(true);
          throw err;
        }
      }}
    >
      <div className="flex flex-col gap-4">
        {cambio && (
          <Aviso
            tono="aviso"
            titulo="Los datos cambiaron desde el último cálculo"
            accion={
              <Button type="button" variant="secondary" onClick={recalcular} disabled={recalculando}>
                {recalculando ? <Loader2 className="size-4 animate-spin" aria-label="Calculando" /> : "Volver a calcular"}
              </Button>
            }
          >
            Lo que se cierra tiene que ser lo que revisaste. Volvé a calcular, revisá los cambios y cerrá de nuevo.
            {errorRecalculo && <span className="mt-1 block font-semibold">{errorRecalculo}</span>}
          </Aviso>
        )}
        <ul className="list-disc space-y-1 pl-5 text-sm text-text-secondary">
          <li>El período tiene que estar cerrado antes (así las novedades quedan congeladas).</li>
          <li>Se vuelve a calcular en memoria y se compara con lo guardado.</li>
          <li>Cada legajo calculado recibe su número de recibo.</li>
        </ul>
        {conError > 0 && (
          <label className="flex items-start gap-3 text-sm">
            <Checkbox className="mt-0.5" checked={omitir} onCheckedChange={(v) => setOmitir(v === true)} />
            <span>
              <strong>Omitir los {conError} legajo(s) con error.</strong> Quedan excluidos de esta liquidación y sin recibo.
            </span>
          </label>
        )}
        <label className="flex items-start gap-3 text-sm">
          <Checkbox className="mt-0.5" checked={entiendo} onCheckedChange={(v) => setEntiendo(v === true)} />
          <span>
            <strong>Entiendo que el cierre es irreversible salvo reapertura.</strong> Después no se puede modificar: para cambiar algo hay que reabrirla indicando un motivo.
          </span>
        </label>
      </div>
    </FormModal>
  );
}
