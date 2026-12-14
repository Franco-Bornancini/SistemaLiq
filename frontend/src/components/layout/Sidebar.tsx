import * as React from "react";
import { NavLink } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { PANTALLAS } from "@/app/pantallas";
import { seccionesDeMenu } from "@/app/menu";
import { useAuth } from "@/contexts/AuthContext";
import { useAcceso } from "@/app/useAcceso";
import { Isotipo } from "@/components/layout/Isotipo";

const COLAPSADO_KEY = "vetria:sidebarColapsado";

interface SidebarProps {
  // Menos de 768 px: el menú es un cajón que se abre desde la barra de arriba.
  abiertoMobile?: boolean;
  onCerrarMobile?: () => void;
}

export function Sidebar({ abiertoMobile = false, onCerrarMobile }: SidebarProps) {
  const permitido = useAcceso();
  const { esEquipo, empresaActiva } = useAuth();
  const [colapsado, setColapsado] = React.useState(() => {
    try {
      return localStorage.getItem(COLAPSADO_KEY) === "1";
    } catch {
      return false;
    }
  });

  function toggleColapsado() {
    const siguiente = !colapsado;
    setColapsado(siguiente);
    try {
      localStorage.setItem(COLAPSADO_KEY, siguiente ? "1" : "0");
    } catch {
      // Sin localStorage la preferencia no persiste.
    }
  }

  const visibles = PANTALLAS.filter((p) => !p.oculta && permitido(p));
  const secciones = seccionesDeMenu(visibles, esEquipo, empresaActiva?.nmempresa ?? null);

  return (
    <>
      {abiertoMobile && <div className="fixed inset-0 z-40 bg-[rgba(32,38,58,0.45)] md:hidden" onClick={onCerrarMobile} aria-hidden="true" />}
      <aside
        data-menu="marino"
        className={cn(
          "sidebar-raiz fixed inset-y-0 left-0 z-50 flex w-[248px] shrink-0 flex-col border-r border-sidebar-borde bg-sidebar-bg px-3.5 py-[22px] transition-transform duration-200",
          "md:visible md:relative md:inset-y-auto md:z-auto md:translate-x-0 md:transition-[width] md:duration-150",
          // invisible: cerrado en el celular, sus links no reciben el foco.
          abiertoMobile ? "translate-x-0" : "invisible -translate-x-full",
          colapsado ? "md:w-[68px] md:px-2" : "md:w-[248px] md:px-3.5"
        )}
      >
        <div className={cn("mb-8 flex items-center justify-between gap-2.5 px-1", colapsado && "md:flex-col md:gap-3")}>
          <div className="flex items-center gap-2.5">
            <Isotipo />
            <span className={cn("flex flex-col leading-none", colapsado && "md:hidden")}>
              <span className="text-base leading-none font-bold tracking-wide text-sidebar-fuerte">VETRIA</span>
              <span className="mt-1 text-[0.625rem] leading-none font-semibold tracking-[0.18em] whitespace-nowrap text-sidebar-label">
                HR <span className="text-brand-green">&amp;</span> PAYROLL
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={toggleColapsado}
            title={colapsado ? "Expandir menú" : "Colapsar menú"}
            aria-label={colapsado ? "Expandir menú" : "Colapsar menú"}
            className="hidden size-6 shrink-0 items-center justify-center rounded-lg text-sidebar-texto transition hover:bg-sidebar-hover hover:text-sidebar-fuerte md:flex"
          >
            {colapsado ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
          </button>
          <button
            type="button"
            onClick={onCerrarMobile}
            title="Cerrar menú"
            aria-label="Cerrar menú"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-sidebar-texto transition hover:bg-sidebar-hover hover:text-sidebar-fuerte md:hidden"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav aria-label="Principal" className="sidebar-scroll flex flex-1 flex-col gap-6 overflow-y-auto overflow-x-hidden">
          {secciones.map(({ clave, titulo: tituloSeccion, nota, items }) => {
            if (items.length === 0) return null;
            return (
              <div key={clave} className="flex flex-col gap-1">
                <p className={cn("px-3 pb-1 text-xs font-semibold tracking-[0.08em] text-sidebar-label uppercase", colapsado && "md:hidden")}>
                  {tituloSeccion}
                  {nota && <span className="block truncate text-[0.6875rem] font-normal tracking-normal normal-case">{nota}</span>}
                </p>
                {items.map(({ ruta, titulo, icono: Icono, componente }) => (
                  <NavLink
                    key={ruta}
                    to={ruta}
                    end={ruta === "/"}
                    title={colapsado ? titulo : undefined}
                    onClick={onCerrarMobile}
                    className={({ isActive }) =>
                      cn(
                        "relative flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 py-2 transition-colors",
                        colapsado && "md:justify-center md:px-0",
                        isActive ? "bg-sidebar-activo font-semibold text-sidebar-activo-texto" : "text-sidebar-texto hover:bg-sidebar-hover hover:text-sidebar-fuerte"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute top-1/2 left-0 h-[60%] w-[3px] -translate-y-1/2 rounded-r-full bg-sidebar-barra" />}
                        <Icono className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className={cn("min-w-0 flex-1 text-sm", colapsado && "md:sr-only")}>{titulo}</span>
                        {!componente && <span className={cn("text-xs text-sidebar-label", colapsado && "md:hidden")}>Pronto</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
