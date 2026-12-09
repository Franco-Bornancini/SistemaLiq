import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Tabla base: la cabecera, los números tabulares y la alineación a la derecha
// se definen una sola vez. Las cifras (cantidades, montos, km, fechas) van
// alineadas a la derecha y en cifras tabulares para que se lean en columna.
export const thClass = "px-4 py-3 text-left text-xs font-semibold text-text-secondary";
// Cabecera de una columna numérica.
export const thNumClass = `${thClass} text-right`;
// Celda de una columna numérica.
export const tdNumClass = "font-tabular px-4 py-3 text-right text-sm whitespace-nowrap text-text-primary";

/* ─────────────────────────────────────────────────────────────────────────────
   Filas navegables (patrón compartido de listados)

   Toda fila que abre un registro (una pantalla de detalle o un modal) se arma con:
   - <FilaNavegable href|onAbrir>: la fila entera responde al clic.
   - <CeldaPrincipal>: nombre destacado + dato secundario. Adentro lleva el
     control real (un <Link> o un <button>), que es lo que recibe el foco del
     teclado, se anuncia en lectores de pantalla y permite Ctrl+clic.
   - <CeldaAcciones ir>: botones de fila (<AccionFila>) y, si la fila lleva a
     otra pantalla, el chevron de navegación al final.
   - <TarjetaNavegable>: lo mismo para las tarjetas de mobile.

   Los clics que salen de un control interno (a, button, input…, o algo con
   data-sin-fila) no abren el registro: editar o dar de baja no navegan, sin
   stopPropagation en cada botón. Tampoco abre si el usuario está seleccionando
   texto. Los estilos viven en index.css (.tabla-lista [data-navegable]).
   ───────────────────────────────────────────────────────────────────────────── */

const CONTROLES =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="checkbox"], [data-sin-fila]';

type Destino = { href: string; onAbrir?: never } | { href?: never; onAbrir: () => void };

function useAbrirRegistro({ href, onAbrir }: { href?: string; onAbrir?: () => void }) {
  const navigate = useNavigate();

  const debeIgnorar = (e: React.MouseEvent<HTMLElement>) => {
    const objetivo = e.target as Element;
    // Clics que llegan por el árbol de React desde un portal (menús, modales)
    // no pertenecen a la fila.
    if (!e.currentTarget.contains(objetivo)) return true;
    const control = objetivo.closest(CONTROLES);
    if (control && control !== e.currentTarget && e.currentTarget.contains(control)) return true;
    if (window.getSelection()?.toString()) return true;
    return false;
  };

  const onClick = (e: React.MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.button !== 0 || debeIgnorar(e)) return;
    if (href) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) window.open(href, "_blank", "noopener");
      else navigate(href);
    } else {
      onAbrir?.();
    }
  };

  // Botón del medio: abre en otra pestaña, como un link.
  const onAuxClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!href || e.button !== 1 || debeIgnorar(e)) return;
    window.open(href, "_blank", "noopener");
  };

  return { onClick, onAuxClick };
}

// Sin href ni onAbrir (por ejemplo, cuando el usuario no tiene permiso para abrir el registro)
// la fila se comporta como una fila común: sin cursor, sin hover de navegación, sin clic.
type FilaNavegableProps = { href?: string; onAbrir?: () => void } &
  Omit<React.HTMLAttributes<HTMLTableRowElement>, "onClick">;

// Destino de la fila, para que <CeldaAcciones ir> arme su botón sin repetirlo.
const DestinoFila = React.createContext<{ href?: string; onAbrir?: () => void } | null>(null);

export function FilaNavegable({ href, onAbrir, className, children, ...rest }: FilaNavegableProps) {
  const handlers = useAbrirRegistro({ href, onAbrir });
  const destino = React.useMemo(() => ({ href, onAbrir }), [href, onAbrir]);
  const navegable = Boolean(href || onAbrir);
  return (
    <DestinoFila.Provider value={destino}>
      <tr data-navegable={navegable ? "" : undefined} className={className} {...(navegable ? handlers : {})} {...rest}>
        {children}
      </tr>
    </DestinoFila.Provider>
  );
}

type TarjetaNavegableProps = Destino & Omit<React.HTMLAttributes<HTMLElement>, "onClick">;

export function TarjetaNavegable({ href, onAbrir, className, children, ...rest }: TarjetaNavegableProps) {
  const handlers = useAbrirRegistro({ href, onAbrir });
  return (
    <article data-navegable="" className={cn("card tarjeta-navegable flex flex-col gap-3 p-4", className)} {...handlers} {...rest}>
      {children}
    </article>
  );
}

type CeldaPrincipalProps = Destino & {
  titulo: React.ReactNode;
  subtitulo?: React.ReactNode;
  /** Miniatura o ícono a la izquierda del nombre. */
  media?: React.ReactNode;
  /** Atributo data-ayuda del control (lo usa la ayuda guiada). */
  ayuda?: string;
  className?: string;
};

/** Contenido de la celda principal; sirve también suelto (por ejemplo, en la tarjeta de mobile). */
export function CeldaPrincipal({ href, onAbrir, titulo, subtitulo, media, ayuda, className }: CeldaPrincipalProps) {
  const contenido = (
    <>
      {media}
      <span className="flex min-w-0 flex-col">
        <span className="fila-titulo truncate text-sm font-semibold text-text-primary">{titulo}</span>
        {subtitulo != null && <span className="truncate text-xs text-text-secondary">{subtitulo}</span>}
      </span>
    </>
  );
  const clases = cn("fila-principal flex min-w-0 items-center gap-3 text-left", className);
  return href ? (
    <Link to={href} data-ayuda={ayuda} className={clases}>
      {contenido}
    </Link>
  ) : (
    <button type="button" onClick={onAbrir} data-ayuda={ayuda} className={clases}>
      {contenido}
    </button>
  );
}

/** Miniatura cuadrada para la celda principal: foto si hay, si no un ícono. */
export function MediaFila({ src, icono: Icono }: { src?: string; icono: LucideIcon }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-header-bg">
      {src ? <img src={src} alt="" className="size-full object-cover" /> : <Icono className="size-4 text-text-muted" aria-hidden="true" />}
    </span>
  );
}

/** Chevron de «lleva a otra pantalla». Solo en filas con pantalla de detalle, no en las que abren un modal. */
export function IndicadorIr({ className }: { className?: string }) {
  return <ChevronRight aria-hidden="true" className={cn("fila-ir size-4 shrink-0", className)} />;
}

/**
 * Última celda: acciones de la fila y, si `ir`, el chevron de navegación.
 * Con `etiqueta` (y dentro de una FilaNavegable con `onAbrir`), el chevron es un
 * botón real: es el que recibe el foco del teclado en las filas que abren un
 * modal y no tienen una <CeldaPrincipal>. Ej.: etiqueta={`Abrir entrada N° ${nro}`}.
 */
export function CeldaAcciones({ children, ir = false, etiqueta }: { children?: React.ReactNode; ir?: boolean; etiqueta?: string }) {
  const destino = React.useContext(DestinoFila);
  const comoBoton = ir && etiqueta && destino?.onAbrir;
  return (
    <td className="celda-acciones">
      <div className="flex items-center justify-end gap-1">
        {children}
        {comoBoton ? (
          <button type="button" aria-label={etiqueta} onClick={destino.onAbrir} className="fila-principal accion-ir">
            <IndicadorIr />
          </button>
        ) : (
          ir && <IndicadorIr className="ml-1" />
        )}
      </div>
    </td>
  );
}

/** Cabecera de la columna de acciones: vacía a la vista, con nombre para lectores de pantalla. */
export function ThAcciones({ className, etiqueta = "Acciones" }: { className?: string; etiqueta?: string }) {
  return (
    <th className={cn("w-px", className)}>
      <span className="sr-only">{etiqueta}</span>
    </th>
  );
}

type AccionFilaProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  icono: LucideIcon;
  /** Texto del tooltip y nombre accesible. */
  etiqueta: string;
  tono?: "neutro" | "peligro";
};

/** Botón de ícono de una fila: discreto en reposo, toma color al pasar el cursor. */
export function AccionFila({ icono: Icono, etiqueta, tono = "neutro", className, ...rest }: AccionFilaProps) {
  return (
    <button
      type="button"
      title={etiqueta}
      aria-label={etiqueta}
      data-tono={tono}
      className={cn("accion-fila", className)}
      {...rest}
    >
      <Icono className="size-4" aria-hidden="true" />
    </button>
  );
}
