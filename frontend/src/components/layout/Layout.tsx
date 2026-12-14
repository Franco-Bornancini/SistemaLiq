import * as React from "react";
import { Eye, Info } from "lucide-react";
import { matchPath, Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { EncabezadoPagina, ProveedorAccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { useAuth } from "@/contexts/AuthContext";
import { PANTALLAS } from "@/app/pantallas";
import { ambitoDe, quienUsa } from "@/app/menu";
import { AyudaModulo } from "@/ayuda/AyudaModulo";
import { ProveedorAyuda } from "@/ayuda/contexto";
import { Asistente } from "@/features/asistente/Asistente";

export function Layout() {
  const { pathname } = useLocation();
  const { empresaActiva, empresaActivaId, usuario, soloLectura, esEquipo } = useAuth();
  const [navAbierto, setNavAbierto] = React.useState(false);
  const [slotAccion, setSlotAccion] = React.useState<HTMLDivElement | null>(null);
  const pantalla = PANTALLAS.find((p) => matchPath(p.ruta, pathname));
  const titulo = pantalla?.titulo ?? "Página no encontrada";
  const ambito = pantalla ? ambitoDe(pantalla.ruta, esEquipo) : "empresa";
  // El aviso de solo lectura habla de UNA empresa: solo corresponde en pantallas de empresa, no en las de la plataforma.
  const avisoSoloLectura = soloLectura && ambito === "empresa";

  React.useEffect(() => {
    document.title = `VETRIA - ${titulo}`;
  }, [titulo]);

  React.useEffect(() => {
    setNavAbierto(false);
  }, [pathname]);

  return (
    // fixed inset-0 + overflow-clip: solo scrollea el contenido, nunca el menú.
    <div className="fixed inset-0 flex overflow-clip bg-page-bg">
      <Sidebar abiertoMobile={navAbierto} onCerrarMobile={() => setNavAbierto(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar onAbrirMenu={() => setNavAbierto(true)} />
        <main className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10 [&>*]:shrink-0">
          <ProveedorAyuda>
          <ProveedorAccionPagina slot={slotAccion}>
            <EncabezadoPagina titulo={titulo} apoyo={pantalla?.descripcion} slotRef={setSlotAccion} ayuda={pantalla && <AyudaModulo clave={pantalla.ruta} />} />
            {esEquipo && pantalla && (
              <p className="flex items-start gap-2 text-sm text-text-secondary">
                <Info className="mt-0.5 size-4 shrink-0 text-text-3" aria-hidden="true" />
                <span>
                  {ambito === "empresa" && empresaActiva ? (
                    <>
                      Estás operando la empresa <strong className="font-semibold text-text-primary">{empresaActiva.nmempresa}</strong>. {quienUsa(ambito)}
                    </>
                  ) : (
                    quienUsa(ambito)
                  )}
                </span>
              </p>
            )}
            {avisoSoloLectura && empresaActiva && (
              <p role="status" className="flex items-start gap-2 rounded-lg bg-info-bg px-4 py-3 text-sm text-info">
                <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">Solo podés mirar esta empresa.</strong>{" "}
                  {empresaActiva.fueraDeCartera
                    ? `${empresaActiva.nmempresa} no está en tu cartera: con tu alcance «todas las empresas en solo lectura» la podés ver, pero no modificar. Tu entrada queda registrada en su auditoría.`
                    : `${empresaActiva.nmempresa} liquida por su cuenta (autogestión): el equipo de Vetria acompaña y mira, pero no modifica sus datos.`}
                </span>
              </p>
            )}
            {empresaActiva && !empresaActiva.activa && !usuario?.esSuperadmin && (
              <p className="rounded-lg bg-warn-bg px-4 py-3 text-sm text-warn">Esta empresa está suspendida: no vas a poder operar en ella.</p>
            )}
            {/* La key vuelve a montar la pantalla al cambiar de empresa: así nunca
                quedan a la vista datos ni formularios de la empresa anterior. */}
            <div key={`${empresaActivaId}:${pathname}`} className="flex flex-col gap-6">
              <React.Suspense fallback={<EstadoPantalla estado="cargando" />}>
                <Outlet />
              </React.Suspense>
            </div>
          </ProveedorAccionPagina>
          </ProveedorAyuda>
        </main>
      </div>
      <Asistente />
    </div>
  );
}
