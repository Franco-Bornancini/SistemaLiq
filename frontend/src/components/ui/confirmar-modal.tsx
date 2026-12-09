import * as React from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { mensajeDeError } from "@/lib/api";

// Confirmación de una acción (bajas, cerrar sesión). Se monta cuando hace falta;
// muestra el error del backend (por ejemplo, un rol en uso) sin cerrarse.
export function ConfirmarModal({
  titulo,
  descripcion,
  textoConfirmar = "Confirmar",
  peligro = true,
  onConfirmar,
  onCerrar,
}: {
  titulo: string;
  descripcion: React.ReactNode;
  textoConfirmar?: string;
  peligro?: boolean;
  onConfirmar: () => Promise<unknown>;
  onCerrar: () => void;
}) {
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function confirmar() {
    setError(null);
    setEnviando(true);
    try {
      await onConfirmar();
      onCerrar();
    } catch (err) {
      setError(mensajeDeError(err));
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
        <div className="flex flex-col gap-2 px-6 pt-7 pr-14 pb-5">
          <DialogTitle className="text-lg font-bold text-brand-navy">{titulo}</DialogTitle>
          <DialogDescription className="text-sm text-text-secondary">{descripcion}</DialogDescription>
          {error && <Aviso tono="mal">{error}</Aviso>}
        </div>
        <div className="flex justify-end gap-2 border-t border-divider px-6 py-4 max-sm:mt-auto">
          <Button type="button" variant="secondary" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="button" onClick={confirmar} disabled={enviando} className={peligro ? "bg-destructive hover:bg-destructive/90" : undefined}>
            {enviando ? <Loader2 className="size-4 animate-spin" aria-label="Enviando" /> : textoConfirmar}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
