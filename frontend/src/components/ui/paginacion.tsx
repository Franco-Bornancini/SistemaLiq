import { Button } from "@/components/ui/button";

// Pie de un listado paginado por el backend.
export function Paginacion({
  pagina,
  limite,
  total,
  onCambiar,
  cargando,
  nombre,
}: {
  pagina: number;
  limite: number;
  total: number;
  onCambiar: (pagina: number) => void;
  cargando?: boolean;
  /** En plural: "legajos". */
  nombre: string;
}) {
  const paginas = Math.max(1, Math.ceil(total / limite));
  if (total === 0 && pagina === 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-text-secondary" role="status">
        {cargando ? "Cargando…" : `Total de ${nombre}: ${total} · página ${pagina} de ${paginas}`}
      </p>
      {(paginas > 1 || pagina > 1) && (
        <div className="flex gap-2">
          <Button type="button" variant="secondary" disabled={cargando || pagina <= 1} onClick={() => onCambiar(pagina - 1)}>
            Anterior
          </Button>
          <Button type="button" variant="secondary" disabled={cargando || pagina >= paginas} onClick={() => onCambiar(pagina + 1)}>
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
