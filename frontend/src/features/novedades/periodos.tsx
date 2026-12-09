import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { ApiError } from "@/lib/api";
import { abrirPeriodo, nombrePeriodo, reabrirPeriodo, type Periodo } from "./api";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export function AbrirPeriodoModal({ periodos, onCerrar, onAbierto }: { periodos: Periodo[]; onCerrar: () => void; onAbierto: (id: string) => void }) {
  // Propone el mes siguiente al último, o el actual.
  const [f, setF] = React.useState(() => {
    const ultimo = periodos[0];
    const hoy = new Date();
    if (!ultimo) return { mes: String(hoy.getMonth() + 1), anio: String(hoy.getFullYear()) };
    return ultimo.mes === 12 ? { mes: "1", anio: String(ultimo.anio + 1) } : { mes: String(ultimo.mes + 1), anio: String(ultimo.anio) };
  });
  return (
    <FormModal
      titulo="Abrir período"
      descripcion="Por ahora se liquida por mes."
      textoGuardar="Abrir"
      onCerrar={onCerrar}
      onGuardar={async () => {
        const p = await abrirPeriodo(Number(f.anio), Number(f.mes));
        onAbierto(p.idperiodo);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Mes" requerido>
          {(p) => <Selector {...p} valor={f.mes} onCambiar={(mes) => setF({ ...f, mes })} opciones={MESES.map((texto, i) => ({ valor: String(i + 1), texto }))} />}
        </Campo>
        <Campo label="Año" requerido>
          {(p) => <Input {...p} type="number" required min={2000} max={2100} value={f.anio} onChange={(e) => setF({ ...f, anio: e.target.value })} />}
        </Campo>
      </div>
    </FormModal>
  );
}

export function ReabrirModal({ periodo, onCerrar, onReabierto }: { periodo: Periodo; onCerrar: () => void; onReabierto: () => void }) {
  const [motivo, setMotivo] = React.useState("");
  return (
    <FormModal
      titulo={`Reabrir ${nombrePeriodo(periodo)}`}
      descripcion="Vuelve a permitir cambios en las novedades. El motivo queda registrado en la auditoría."
      textoGuardar="Reabrir"
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (motivo.trim().length < 5) throw new ApiError("Indicá el motivo de la reapertura (5 caracteres o más)", 400);
        await reabrirPeriodo(periodo.idperiodo, motivo.trim());
        onReabierto();
      }}
    >
      <Campo label="Motivo" requerido>
        {(p) => <Input {...p} required minLength={5} autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
      </Campo>
    </FormModal>
  );
}
