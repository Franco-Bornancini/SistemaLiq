import { ArrowRight, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalidadBadge } from "@/components/ui/modalidad-badge";
import { useAuth } from "@/contexts/AuthContext";

/**
 * El equipo de Vetria no arranca dentro de una empresa: elige en cuál trabajar. `compacto` es el aviso corto que va
 * en Inicio (donde ya está la cartera para elegir); sin él es la lista completa que reemplaza a una pantalla de empresa.
 */
export function ElegirEmpresa({ compacto = false }: { compacto?: boolean }) {
  const { empresas, empresaActiva, ultimaEmpresa, setEmpresaActivaId } = useAuth();
  const clientes = empresas.filter((e) => !e.interna && e.activa);
  const internas = empresas.filter((e) => e.interna && e.activa);

  if (compacto) {
    if (empresaActiva) return null;
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-text-secondary">
          <strong className="text-text-primary">Todavía no elegiste una empresa.</strong> Elegila acá abajo o en el selector de arriba para empezar a trabajar.
        </p>
        {ultimaEmpresa && (
          <Button type="button" variant="secondary" onClick={() => setEmpresaActivaId(ultimaEmpresa.idempresa)}>
            Seguir en {ultimaEmpresa.nmempresa} <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    );
  }

  const fila = (e: (typeof empresas)[number]) => (
    <li key={e.idempresa}>
      <button
        type="button"
        onClick={() => setEmpresaActivaId(e.idempresa)}
        className="card tarjeta-navegable flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-chip-bg text-brand-primary">
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold text-text-primary">{e.nmempresa}</span>
            {e.nmgrupo && <span className="truncate text-xs text-text-secondary">{e.nmgrupo}</span>}
          </span>
        </span>
        <ModalidadBadge modalidad={e.modalidad} compacta className="shrink-0" />
      </button>
    </li>
  );

  return (
    <section className="flex flex-col gap-4" aria-labelledby="titulo-elegir-empresa">
      <div>
        <h2 id="titulo-elegir-empresa" className="text-lg font-semibold text-text-primary">
          Elegí en qué empresa trabajar
        </h2>
        <p className="text-sm text-text-secondary">Esta pantalla trabaja con los datos de una sola empresa. También podés cambiarla cuando quieras desde el selector de arriba.</p>
      </div>
      {ultimaEmpresa && (
        <Button type="button" className="self-start" onClick={() => setEmpresaActivaId(ultimaEmpresa.idempresa)}>
          Seguir en {ultimaEmpresa.nmempresa} <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{clientes.map(fila)}</ul>
      {internas.length > 0 && (
        <>
          <h3 className="text-sm font-semibold text-text-secondary">Internas de Vetria (pruebas, no son clientes)</h3>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{internas.map(fila)}</ul>
        </>
      )}
    </section>
  );
}
