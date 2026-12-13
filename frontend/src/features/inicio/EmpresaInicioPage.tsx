import { Link } from "react-router-dom";
import { PANTALLAS } from "@/app/pantallas";
import { useAcceso } from "@/app/useAcceso";
import { useAuth } from "@/contexts/AuthContext";
import { Aviso } from "@/components/ui/aviso";

export default function EmpresaInicioPage() {
  const { usuario, empresaActiva } = useAuth();
  const permitido = useAcceso();
  const accesos = PANTALLAS.filter((p) => p.ruta !== "/" && p.ruta !== "/empresa" && !p.oculta && permitido(p));

  return (
    <>
      <p className="text-sm text-text-secondary">
        Hola, <strong className="text-text-primary">{usuario?.nombreCompleto || usuario?.nmusuario}</strong>.
        {empresaActiva && (
          <>
            {" "}
            Estás en <strong className="text-text-primary">{empresaActiva.nmempresa}</strong>
            {empresaActiva.nmgrupo && ` (${empresaActiva.nmgrupo})`}.
          </>
        )}
      </p>
      {accesos.length === 0 ? (
        <Aviso tono="info">Todavía no tenés pantallas habilitadas en esta empresa. Pedile a quien administra que revise tu rol y los módulos habilitados.</Aviso>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accesos.map(({ ruta, titulo, descripcion, icono: Icono, componente }) => (
            <li key={ruta}>
              <Link to={ruta} className="card tarjeta-navegable flex h-full items-start gap-3 p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-chip-bg text-brand-primary">
                  <Icono className="size-5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold text-text-primary">
                    {titulo}
                    {!componente && <span className="ml-2 text-xs font-medium text-text-3">Próximamente</span>}
                  </span>
                  <span className="text-xs text-text-secondary">{descripcion}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
