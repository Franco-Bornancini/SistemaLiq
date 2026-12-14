import * as React from "react";
import { AyudaPanel } from "@/ayuda/AyudaModulo";
import { Building2, CircleHelp, KeyRound, LogOut, Menu, UserRound } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { ModalidadBadge } from "@/components/ui/modalidad-badge";
import { Isotipo } from "@/components/layout/Isotipo";
import { useAuth } from "@/contexts/AuthContext";
import { MODALIDADES, type EmpresaAcceso } from "@/types/api";
import { emailVisible, iniciales } from "@/lib/format";
import { CambiarPasswordModal, MiCuentaModal } from "@/features/auth/MiCuentaModal";

/** Cómo se entra a la empresa: como miembro de ella o por la cartera del equipo de Vetria. */
function etiquetaAcceso(e: EmpresaAcceso, esSuperadmin: boolean) {
  if (e.acceso === "membresia") return "Miembro";
  return esSuperadmin ? "Superadmin" : "Equipo de Vetria";
}

export function Topbar({ onAbrirMenu }: { onAbrirMenu: () => void }) {
  const { usuario, empresas, empresaActiva, empresaActivaId, setEmpresaActivaId, logout } = useAuth();
  const [confirmarSalida, setConfirmarSalida] = React.useState(false);
  const [dialogo, setDialogo] = React.useState<"cuenta" | "password" | null>(null);
  const [ayudaCuenta, setAyudaCuenta] = React.useState(false);

  if (!usuario) return null;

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
                    <span className="ml-1 text-xs font-normal text-text-secondary">
                      · {MODALIDADES[e.modalidad]?.texto} · {etiquetaAcceso(e, usuario.esSuperadmin)}
                    </span>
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
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {empresaActiva && (
          <span className="hidden rounded-lg bg-chip-bg px-2.5 py-1 text-xs font-bold text-chip-text sm:inline-block">
            {usuario.esSuperadmin ? "Superadmin" : empresaActiva.acceso === "equipo" ? `Equipo de Vetria · ${empresaActiva.nmrol}` : empresaActiva.nmrol}
          </span>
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
