import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ChevronDown, CircleHelp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePestanaAyuda } from "@/ayuda/contexto";
import { AYUDAS, type Ayuda, type ClaveAyuda } from "@/ayuda/contenidos";
import { ambitoDe, quienUsa } from "@/app/menu";
import { useAuth } from "@/contexts/AuthContext";

// Botón «Ayuda» + panel lateral (pantalla completa en celular). El texto sale
// de ayuda/contenidos.ts: ahí se edita, este archivo no hace falta tocarlo.

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-heading text-sm font-bold tracking-wide text-brand-navy uppercase">{titulo}</h3>
      {children}
    </section>
  );
}

function Contenido({ ayuda, quien }: { ayuda: Ayuda; quien?: string }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-base text-text-primary">{ayuda.resumen}</p>
      {quien && (
        <Seccion titulo="Quién la usa">
          <p className="text-sm text-text-secondary">{quien}</p>
        </Seccion>
      )}
      {ayuda.paraQueSirve && (
        <Seccion titulo="Para qué sirve">
          <p className="text-sm text-text-secondary">{ayuda.paraQueSirve}</p>
        </Seccion>
      )}
      {ayuda.pasos && ayuda.pasos.length > 0 && (
        <Seccion titulo="Cómo se usa">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-text-secondary marker:font-semibold marker:text-brand-primary">
            {ayuda.pasos.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        </Seccion>
      )}
      {ayuda.botones && ayuda.botones.length > 0 && (
        <Seccion titulo="Botones y campos">
          <dl className="flex flex-col gap-2.5 text-sm">
            {ayuda.botones.map((b) => (
              <div key={b.nombre}>
                <dt className="font-semibold text-text-primary">{b.nombre}</dt>
                <dd className="text-text-secondary">{b.detalle}</dd>
              </div>
            ))}
          </dl>
        </Seccion>
      )}
      {(ayuda.quienPuede || ayuda.modalidad) && (
        <Seccion titulo="Quién puede y en qué modalidad">
          <ul className="flex flex-col gap-1.5 text-sm text-text-secondary">
            {ayuda.quienPuede && (
              <li>
                <strong className="font-semibold text-text-primary">Permisos: </strong>
                {ayuda.quienPuede}
              </li>
            )}
            {ayuda.modalidad && (
              <li>
                <strong className="font-semibold text-text-primary">Modalidad: </strong>
                {ayuda.modalidad}
              </li>
            )}
          </ul>
        </Seccion>
      )}
      {ayuda.dudas && ayuda.dudas.length > 0 && (
        <Seccion titulo="Dudas frecuentes">
          <div className="flex flex-col divide-y divide-divider rounded-lg border border-surface-border">
            {ayuda.dudas.map((d) => (
              <details key={d.pregunta} className="group px-3 py-2.5">
                <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 rounded text-sm font-semibold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-brand-primary [&::-webkit-details-marker]:hidden">
                  {d.pregunta}
                  <ChevronDown className="size-4 shrink-0 text-text-secondary transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-1.5 pb-1 text-sm text-text-secondary">{d.respuesta}</p>
              </details>
            ))}
          </div>
        </Seccion>
      )}
    </div>
  );
}

/** Panel de ayuda de una pantalla. Se puede usar controlado (abierto/onCambiar) desde cualquier lado. */
export function AyudaPanel({ clave, abierto, onCambiar }: { clave: ClaveAyuda; abierto: boolean; onCambiar: (v: boolean) => void }) {
  const pestanaActiva = usePestanaAyuda();
  const { esEquipo } = useAuth();
  const modulo = AYUDAS[clave];
  const dePestana = modulo?.pestanas && pestanaActiva ? modulo.pestanas[pestanaActiva] : undefined;
  const [vista, setVista] = React.useState<"pestana" | "pantalla">("pestana");

  React.useEffect(() => {
    if (abierto) setVista("pestana");
  }, [abierto]);

  if (!modulo) return null;
  const mostrandoPestana = Boolean(dePestana) && vista === "pestana";
  const ayuda = mostrandoPestana && dePestana ? dePestana : modulo;

  return (
    <DialogPrimitive.Root open={abierto} onOpenChange={onCambiar}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(32,38,58,0.45)] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-y-0 right-0 z-50 flex h-dvh w-full flex-col bg-white shadow-[0_24px_60px_rgba(32,38,58,0.3)] outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:max-w-md"
          aria-describedby={undefined}
        >
          <header className="flex items-start justify-between gap-3 border-b border-surface-border px-5 py-4">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-primary">
                <CircleHelp className="size-4" aria-hidden="true" /> Ayuda
              </p>
              <DialogPrimitive.Title className="font-heading mt-0.5 text-lg font-bold text-brand-navy">{mostrandoPestana && dePestana?.titulo ? dePestana.titulo : modulo.titulo}</DialogPrimitive.Title>
            </div>
            <DialogPrimitive.Close
              aria-label="Cerrar ayuda"
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none"
            >
              <X className="size-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </header>
          {dePestana && (
            <div role="group" aria-label="Qué ayuda ver" className="flex gap-1 border-b border-surface-border px-5 py-2">
              {(
                [
                  ["pestana", "Esta pestaña"],
                  ["pantalla", "Toda la pantalla"],
                ] as const
              ).map(([id, texto]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={vista === id}
                  onClick={() => setVista(id)}
                  className={cn(
                    "min-h-9 rounded-lg px-3 text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none",
                    vista === id ? "bg-chip-bg text-chip-text" : "text-text-secondary hover:bg-header-bg"
                  )}
                >
                  {texto}
                </button>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
            <Contenido ayuda={ayuda} quien={clave.startsWith("/") ? quienUsa(ambitoDe(clave, esEquipo), esEquipo) : undefined} />
          </div>
          <footer className="border-t border-surface-border px-5 py-3 text-xs text-text-secondary">¿Sigue la duda? Consultá a tu contacto de VETRIA.</footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Botón «Ayuda» de la cabecera de cada pantalla. `clave` = ruta de la pantalla (como figura en app/pantallas.ts). */
export function AyudaModulo({ clave, className }: { clave: ClaveAyuda; className?: string }) {
  const [abierto, setAbierto] = React.useState(false);
  if (!AYUDAS[clave]) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        title="Ayuda sobre esta pantalla"
        aria-label="Ayuda sobre esta pantalla"
        className={cn(
          "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 text-sm font-semibold text-brand-primary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none",
          className
        )}
      >
        <CircleHelp className="size-4" aria-hidden="true" />
        Ayuda
      </button>
      <AyudaPanel clave={clave} abierto={abierto} onCambiar={setAbierto} />
    </>
  );
}
