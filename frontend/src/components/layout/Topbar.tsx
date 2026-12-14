import * as React from "react";
import { AyudaPanel } from "@/ayuda/AyudaModulo";
import { Building2, ChevronRight, CircleHelp, KeyRound, LayoutDashboard, LogOut, Menu, UserRound } from "lucide-react";
import { Link, useLocation, matchPath, useNavigate } from "react-router-dom";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { ModalidadBadge } from "@/components/ui/modalidad-badge";
import { Isotipo } from "@/components/layout/Isotipo";
import { useAuth } from "@/contexts/AuthContext";
import { MODALIDADES, type EmpresaAcceso } from "@/types/api";
import { emailVisible, iniciales } from "@/lib/format";
import { etiquetaRolUsuario } from "@/lib/roles";
import { ambitoDe } from "@/app/menu";
import { PANTALLAS } from "@/app/pantallas";
import { cn } from "@/lib/utils";
import { CambiarPasswordModal, MiCuentaModal } from "@/features/auth/MiCuentaModal";

/** Qué detalle va junto al nombre de la empresa en el selector. */
function detalleEmpresa(e: EmpresaAcceso, esEquipo: boolean) {
  const partes = [MODALIDADES[e.modalidad]?.texto];
  if (esEquipo && e.acceso === "equipo") partes.push(e.fueraDeCartera ? "fuera de tu cartera" : "en tu cartera");
  return partes.filter(Boolean).join(" · ");
}

/**
 * Contexto del equipo de Vetria: deja claro si está en la PLATAFORMA (administración, no es una empresa) o
 * OPERANDO una empresa cliente. Las empresas «internas» de Vetria (de pruebas) se listan aparte.
 */
function ContextoEquipo({
  enPlataforma,
  empresas,
  empresaActivaId,
  onElegir,
}: {
  enPlataforma: boolean;
  empresas: EmpresaAcceso[];
  empresaActivaId: number | null;
  onElegir: (id: number) => void;
}) {
  const clientes = empresas.filter((e) => !e.interna);
  const internas = empresas.filter((e) => e.interna);
  const activa = empresas.find((e) => e.idempresa === empresaActivaId) ?? null;
  const item = (e: EmpresaAcceso) => (
    <SelectItem
      key={e.idempresa}
      value={String(e.idempresa)}
      className="min-h-10"
      detalle={<span className="ml-1 text-xs font-normal text-text-secondary">· {detalleEmpresa(e, true)}</span>}
    >
      {e.nmempresa}
      {!e.activa && " (suspendida)"}
    </SelectItem>
  );
  return (
    <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
      <Link
        to="/"
        title="La plataforma es el sistema de Vetria: desde acá se administran las empresas cliente, el equipo y el catálogo."
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold transition",
          enPlataforma ? "bg-brand-primary text-white" : "bg-chip-bg text-chip-text hover:bg-chip-bg/70"
        )}
      >
        <LayoutDashboard className="size-4" aria-hidden="true" />
        <span className="max-sm:sr-only">Plataforma Vetria</span>
      </Link>
      <ChevronRight className="size-4 shrink-0 text-text-3" aria-hidden="true" />
      {empresas.length === 0 ? (
        <span className="truncate text-sm text-text-secondary">Sin empresas asignadas</span>
      ) : (
        <>
          <span className="hidden shrink-0 text-xs text-text-secondary lg:inline">{enPlataforma ? "Operar una empresa:" : "Operando:"}</span>
          <Select value={activa ? String(activa.idempresa) : undefined} onValueChange={(v) => onElegir(Number(v))}>
            <SelectTrigger aria-label="Empresa cliente que operás" className={cn("max-w-[200px] min-w-0 font-semibold sm:max-w-[300px]", enPlataforma && "font-normal text-text-secondary")}>
              <Building2 className="size-4 text-text-secondary max-sm:hidden" aria-hidden="true" />
              <SelectValue placeholder="Elegí una empresa" />
            </SelectTrigger>
            <SelectContent position="popper">
              {clientes.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Empresas cliente</SelectLabel>
                  {clientes.map(item)}
                </SelectGroup>
              )}
              {internas.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Internas de Vetria (pruebas, no son clientes)</SelectLabel>
                  {internas.map(item)}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
          {!enPlataforma && activa && <ModalidadBadge modalidad={activa.modalidad} compacta className="shrink-0" />}
        </>
      )}
    </div>
  );
}

export function Topbar({ onAbrirMenu }: { onAbrirMenu: () => void }) {
  const { usuario, empresas, empresaActiva, empresaActivaId, setEmpresaActivaId, esEquipo, logout } = useAuth();
  const [confirmarSalida, setConfirmarSalida] = React.useState(false);
  const [dialogo, setDialogo] = React.useState<"cuenta" | "password" | null>(null);
  const [ayudaCuenta, setAyudaCuenta] = React.useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  if (!usuario) return null;

  // Del equipo de Vetria el rol es el del equipo (no cambia al elegir empresa); de una empresa, el rol de esa empresa.
  const rol = etiquetaRolUsuario({
    esSuperadmin: usuario.esSuperadmin,
    nmrolEquipo: usuario.equipo?.nmrol,
    nmrolEmpresa: empresaActiva?.nmrol,
  });
  const pantalla = PANTALLAS.find((p) => matchPath(p.ruta, pathname));
  const enPlataforma = esEquipo && ambitoDe(pantalla?.ruta ?? pathname, true) !== "empresa";

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-surface-border bg-white px-4 sm:px-6 lg:px-10">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onAbrirMenu}
          title="Abrir menú"
          aria-label="Abrir menú"
          className="flex size-10 shrink-0 items-center justify-center rounded-lg text-text-secondary transition hover:bg-header-bg md:hidden"
        >
          <Menu className="size-5" />
        </button>
        <Isotipo className="max-sm:hidden md:hidden" />
        {esEquipo ? (
          <ContextoEquipo
            enPlataforma={enPlataforma}
            empresas={empresas}
            empresaActivaId={empresaActivaId}
            onElegir={(id) => {
              setEmpresaActivaId(id);
              // Elegir una empresa desde una pantalla de la plataforma es «entrar a operarla».
              if (enPlataforma) navigate("/empresa");
            }}
          />
        ) : (
          <>
        {empresas.length > 1 ? (
          <Select value={empresaActivaId ? String(empresaActivaId) : undefined} onValueChange={(v) => setEmpresaActivaId(Number(v))}>
            <SelectTrigger aria-label="Empresa activa" className="max-w-[230px] min-w-0 font-semibold sm:max-w-[320px]">
              <Building2 className="size-4 text-text-secondary max-sm:hidden" aria-hidden="true" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {empresas.map((e) => (
                <SelectItem
                  key={e.idempresa}
                  value={String(e.idempresa)}
                  className="min-h-10"
                  detalle={
                    <span className="ml-1 text-xs font-normal text-text-secondary">· {detalleEmpresa(e, false)}</span>
                  }
                >
                  {e.nmempresa}
                  {!e.activa && " (suspendida)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="truncate text-sm font-semibold text-text-primary">{empresaActiva?.nmempresa ?? "Sin empresa"}</span>
        )}
            <ModalidadBadge modalidad={empresaActiva?.modalidad} compacta className="shrink-0" />
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {rol && (
          <span className="hidden rounded-lg bg-chip-bg px-2.5 py-1 text-xs font-bold text-chip-text sm:inline-block">{rol}</span>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Cuenta"
              aria-label="Menú de cuenta"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white transition hover:bg-brand-hover"
            >
              {iniciales(usuario.nombreCompleto, usuario.nmusuario)}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              {usuario.nombreCompleto || usuario.nmusuario}
              <span className="block text-xs font-normal text-text-secondary">{emailVisible(usuario.email)}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-10" onSelect={() => setDialogo("cuenta")}>
              <UserRound className="size-4" />
              Mi cuenta
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-10" onSelect={() => setDialogo("password")}>
              <KeyRound className="size-4" />
              Cambiar contraseña
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-10" onSelect={() => setAyudaCuenta(true)}>
              <CircleHelp className="size-4" />
              Ayuda sobre mi cuenta
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-10 text-destructive data-highlighted:bg-destructive/10" onSelect={() => setConfirmarSalida(true)}>
              <LogOut className="size-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AyudaPanel clave="mi-cuenta" abierto={ayudaCuenta} onCambiar={setAyudaCuenta} />
      {dialogo === "cuenta" &&<MiCuentaModal onCerrar={() => setDialogo(null)} />}
      {dialogo === "password" && <CambiarPasswordModal onCerrar={() => setDialogo(null)} />}
      {confirmarSalida && (
        <ConfirmarModal
          titulo="¿Cerrar sesión?"
          descripcion="Vas a tener que volver a ingresar para seguir usando VETRIA."
          textoConfirmar="Cerrar sesión"
          onCerrar={() => setConfirmarSalida(false)}
          onConfirmar={logout}
        />
      )}
    </header>
  );
}
