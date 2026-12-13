import * as React from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { mensajeDeError } from "@/lib/api";
import { cn } from "@/lib/utils";

// Modal con formulario: encabezado fijo, cuerpo con scroll y botones abajo.
// Maneja el envío y muestra el error del backend. Se monta al abrirlo (así el
// formulario arranca limpio) y se cierra solo si guardar no falla.
export function FormModal({
  titulo,
  descripcion,
  textoGuardar = "Guardar",
  onGuardar,
  onCerrar,
  onVolver,
  children,
  className,
}: {
  titulo: string;
  descripcion: React.ReactNode;
  textoGuardar?: string;
  /** Si devuelve `false` el modal no se cierra (sirve para pasar a un paso siguiente). */
  onGuardar: () => Promise<unknown>;
  onCerrar: () => void;
  /** Con esto aparece un botón «Volver» (formularios de más de un paso). */
  onVolver?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const sigue = await onGuardar();
      if (sigue === false) setEnviando(false);
      else onCerrar();
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo guardar"));
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className={cn("gap-0 p-0 sm:max-w-[560px]", className)}>
        <form onSubmit={enviar} className="flex min-h-0 flex-1 flex-col">
          <ModalEncabezado>
            <ModalTitulo>{titulo}</ModalTitulo>
            <ModalDescripcion>{descripcion}</ModalDescripcion>
          </ModalEncabezado>
          <ModalCuerpo className="max-sm:max-h-none">{children}</ModalCuerpo>
          {error && (
            <div className="shrink-0 px-5 pb-3 sm:px-8">
              <Aviso tono="mal">{error}</Aviso>
            </div>
          )}
          <ModalPie>
            {onVolver && (
              <Button type="button" variant="secondary" onClick={onVolver} disabled={enviando}>
                Volver
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onCerrar} disabled={enviando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando}>
              {enviando ? <Loader2 className="size-4 animate-spin" aria-label="Guardando" /> : textoGuardar}
            </Button>
          </ModalPie>
        </form>
      </DialogContent>
    </Dialog>
  );
}
