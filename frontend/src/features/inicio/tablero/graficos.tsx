import { cn } from "@/lib/utils";

// Gráficos mínimos en HTML/CSS (sin librería): barras apiladas por período y barras horizontales.
// Colores de los tokens de marca; los valores siempre con número visible y descripción para lector de pantalla.

export interface Serie {
  clave: string;
  nombre: string;
  /** Clase de fondo (token de marca). */
  clase: string;
}

export function Leyenda({ series }: { series: Serie[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary" aria-label="Referencias del gráfico">
      {series.map((s) => (
        <li key={s.clave} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", s.clase)} aria-hidden="true" />
          {s.nombre}
        </li>
      ))}
    </ul>
  );
}

export interface Columna {
  etiqueta: string;
  /** Valor de cada serie, en el mismo orden que `series`. */
  valores: number[];
  /** Texto del total sobre la barra. */
  total: string;
  /** Descripción completa para el tooltip y el lector de pantalla. */
  detalle: string;
}

/** Barras verticales apiladas, una por período. */
export function BarrasApiladas({ series, columnas, descripcion }: { series: Serie[]; columnas: Columna[]; descripcion: string }) {
  const maximo = Math.max(1, ...columnas.map((c) => c.valores.reduce((a, v) => a + v, 0)));
  return (
    <div role="img" aria-label={`${descripcion}. ${columnas.map((c) => `${c.etiqueta}: ${c.detalle}`).join("; ")}`}>
      <div className="flex h-44 items-end gap-2 sm:gap-3" aria-hidden="true">
        {columnas.map((c) => {
          const suma = c.valores.reduce((a, v) => a + v, 0);
          return (
            <div key={c.etiqueta} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1" title={`${c.etiqueta}: ${c.detalle}`}>
              <span className="truncate text-center text-xs font-semibold tabular-nums text-text-primary">{suma > 0 ? c.total : ""}</span>
              <div className="flex w-full flex-col-reverse overflow-hidden rounded-t-md" style={{ height: `${(suma / maximo) * 100}%`, minHeight: suma > 0 ? 3 : 0 }}>
                {c.valores.map((v, i) => (v > 0 ? <div key={series[i].clave} className={series[i].clase} style={{ flexGrow: v, flexBasis: 0 }} /> : null))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-2 border-t border-divider pt-1.5 sm:gap-3" aria-hidden="true">
        {columnas.map((c) => (
          <span key={c.etiqueta} className="min-w-0 flex-1 truncate text-center text-xs text-text-3">
            {c.etiqueta}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Barras horizontales: una fila por elemento, con el valor a la derecha. */
export function BarrasHorizontales({ filas, clase = "bg-brand-primary", descripcion }: { filas: { id: string | number; etiqueta: string; apoyo?: string; valor: number; texto?: string }[]; clase?: string; descripcion: string }) {
  const maximo = Math.max(1, ...filas.map((f) => f.valor));
  return (
    <ul className="flex flex-col gap-3" aria-label={descripcion}>
      {filas.map((f) => (
        <li key={f.id} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-text-primary" title={f.apoyo ? `${f.etiqueta} · ${f.apoyo}` : f.etiqueta}>
              {f.etiqueta}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-text-primary">{f.texto ?? f.valor}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-pill-bg" aria-hidden="true">
            <div className={cn("h-full rounded-full", clase)} style={{ width: `${(f.valor / maximo) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
