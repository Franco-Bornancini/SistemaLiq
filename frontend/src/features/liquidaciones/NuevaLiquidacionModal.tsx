import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { fechaParaInput } from "@/lib/format";
import { nombrePeriodo, type Periodo } from "@/features/novedades/api";
import { MOTIVO_TIPO_NO_DISPONIBLE, TIPOS_IMPLEMENTADOS, TIPOS_LIQUIDACION, crearLiquidacion, type TipoLiquidacion } from "./api";

export function NuevaLiquidacionModal({
  periodos,
  idperiodoInicial,
  onCerrar,
  onCreada,
}: {
  periodos: Periodo[];
  idperiodoInicial?: string;
  onCerrar: () => void;
  onCreada: (id: string) => void;
}) {
  const [idperiodo, setIdperiodo] = React.useState(idperiodoInicial ?? periodos[0]?.idperiodo ?? "");
  const [tipo, setTipo] = React.useState<TipoLiquidacion>("ORDINARIA");
  const [fechaPago, setFechaPago] = React.useState("");
  const [fechaReglas, setFechaReglas] = React.useState("");
  const [descripcion, setDescripcion] = React.useState("");
  const periodo = periodos.find((p) => p.idperiodo === idperiodo);
  const sinAprobar = periodo ? (periodo.novedades.PENDIENTE ?? 0) + (periodo.novedades.CARGADA ?? 0) + (periodo.novedades.OBSERVADA ?? 0) : 0;

  return (
    <FormModal
      titulo="Nueva liquidación"
      descripcion="Se crea vacía: después se calcula, se revisa y se cierra."
      textoGuardar="Crear"
      onCerrar={onCerrar}
      onGuardar={async () => {
        const l = await crearLiquidacion({
          idperiodo,
          tipo,
          ...(fechaPago ? { fechaPago } : {}),
          ...(fechaReglas ? { fechaReglas } : {}),
          ...(descripcion.trim() ? { descripcion: descripcion.trim() } : {}),
        });
        onCreada(l.idliquidacion);
      }}
    >
      <div className="flex flex-col gap-4">
        <Campo label="Período" requerido>
          {(p) => (
            <Selector
              {...p}
              valor={idperiodo}
              onCambiar={setIdperiodo}
              placeholder="Elegí un período"
              opciones={periodos.map((x) => ({ valor: x.idperiodo, texto: `${nombrePeriodo(x)}${x.estado === "CERRADO" ? " (cerrado)" : " (abierto)"}` }))}
            />
          )}
        </Campo>
        {periodo && sinAprobar > 0 && (
          <Aviso tono="aviso">
            Hay {sinAprobar} novedad(es) sin aprobar en {nombrePeriodo(periodo)}. Se puede crear igual, pero para calcular tienen que estar todas aprobadas.
          </Aviso>
        )}
        <Campo label="Tipo" requerido>
          {(p) => (
            <Selector
              {...p}
              valor={tipo}
              onCambiar={(v) => setTipo(v as TipoLiquidacion)}
              opciones={(Object.keys(TIPOS_LIQUIDACION) as TipoLiquidacion[]).map((t) => ({
                valor: t,
                texto: TIPOS_IMPLEMENTADOS.includes(t) ? TIPOS_LIQUIDACION[t] : `${TIPOS_LIQUIDACION[t]} (no disponible)`,
                deshabilitada: !TIPOS_IMPLEMENTADOS.includes(t),
              }))}
            />
          )}
        </Campo>
        <p className="-mt-2 text-xs text-text-3">{MOTIVO_TIPO_NO_DISPONIBLE}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Fecha de pago" ayuda="Opcional. Sale en el recibo.">
            {(p) => <Input {...p} type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} />}
          </Campo>
          <Campo
            label="Fecha de reglas"
            ayuda={periodo ? `Opcional, dentro del período. Si no, el ${fechaParaInput(periodo.fechaHasta).split("-").reverse().join("/")}.` : "Opcional, dentro del período."}
          >
            {(p) => (
              <Input
                {...p}
                type="date"
                min={periodo ? fechaParaInput(periodo.fechaDesde) : undefined}
                max={periodo ? fechaParaInput(periodo.fechaHasta) : undefined}
                value={fechaReglas}
                onChange={(e) => setFechaReglas(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <Campo label="Descripción" ayuda="Opcional, hasta 200 caracteres.">
          {(p) => <Input {...p} maxLength={200} autoComplete="off" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />}
        </Campo>
      </div>
    </FormModal>
  );
}
