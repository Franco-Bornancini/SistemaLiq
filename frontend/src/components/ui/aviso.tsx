import * as React from "react";
import { cn } from "@/lib/utils";
import { TONO_CLASES, type TonoEstado } from "@/components/ui/tonos";
import { ICONO_TONO } from "@/components/ui/estado-badge";

// Aviso en pantalla: ok / aviso / mal / info, con ícono y texto. «mal» se
// anuncia como alerta; el resto, como estado.
export function Aviso({
  tono = "info",
  titulo,
  children,
  accion,
  className,
}: {
  tono?: TonoEstado;
  titulo?: React.ReactNode;
  children?: React.ReactNode;
  accion?: React.ReactNode;
  className?: string;
}) {
  const t = TONO_CLASES[tono];
  const Icono = ICONO_TONO[tono];
  return (
    <div
      role={tono === "mal" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-lg border px-4 py-3 text-sm", t.fondo, t.texto, t.borde, className)}
    >
      <Icono className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {titulo && <p className="font-semibold">{titulo}</p>}
        {children && <div>{children}</div>}
      </div>
      {accion && <div className="shrink-0">{accion}</div>}
    </div>
  );
}
