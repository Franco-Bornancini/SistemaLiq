import { CalendarClock, CircleCheck, History } from "lucide-react";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { estadoVigencia } from "./vigencias";

// Vigencias: extremos inclusive y `vigenteHasta: null` = sin fin. Las fechas DATE
// llegan como medianoche UTC: se comparan como texto aaaa-mm-dd, sin pasar por Date.

export function VigenciaBadge({ desde, hasta, fecha }: { desde: string; hasta: string | null; fecha?: string }) {
  const e = estadoVigencia(desde, hasta, fecha);
  if (e === "vigente") return <EstadoBadge tono="ok" icono={CircleCheck}>{fecha ? "Rige en esa fecha" : "Rige hoy"}</EstadoBadge>;
  if (e === "futura") return <EstadoBadge tono="info" icono={CalendarClock}>Futura</EstadoBadge>;
  return <EstadoBadge tono="neutro" icono={History}>Anterior</EstadoBadge>;
}


/** Fecha de inicio (fija al corregir un tramo) y de fin (opcional) del formulario de un tramo. */
export function CamposVigencia({
  desde,
  hasta,
  onDesde,
  onHasta,
  desdeFijo,
}: {
  desde: string;
  hasta: string;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
  desdeFijo?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo
        label="Vigente desde"
        requerido
        ayuda={desdeFijo ? "El inicio de un tramo no se cambia: para otra fecha, cargá un tramo nuevo." : undefined}
      >
        {(p) => <Input {...p} type="date" required disabled={desdeFijo} value={desde} onChange={(e) => onDesde(e.target.value)} />}
      </Campo>
      <Campo label="Vigente hasta" ayuda="Vacío = sin fecha de fin.">
        {(p) => <Input {...p} type="date" min={desde || undefined} value={hasta} onChange={(e) => onHasta(e.target.value)} />}
      </Campo>
    </div>
  );
}
