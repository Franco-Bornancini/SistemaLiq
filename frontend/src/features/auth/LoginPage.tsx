import * as React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Aviso } from "@/components/ui/aviso";
import { Isotipo } from "@/components/layout/Isotipo";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";

export function LoginPage() {
  const { usuario, login, sesionExpirada } = useAuth();
  const location = useLocation();
  const [identificador, setIdentificador] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  React.useEffect(() => {
    document.title = "VETRIA - Ingresar";
  }, []);

  if (usuario) return <Navigate to={(location.state as { desde?: string } | null)?.desde ?? "/"} replace />;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await login(identificador.trim(), password);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo iniciar sesión"));
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh bg-white">
      <div className="hidden bg-brand-navy lg:flex lg:w-[45%] lg:flex-col lg:items-center lg:justify-center lg:gap-5 lg:px-12 lg:text-center">
        <Isotipo className="size-32" />
        <div>
          <p className="text-titulo font-bold tracking-wide text-white">VETRIA</p>
          <p className="text-sm font-semibold tracking-[0.28em] text-white/70">
            HR <span className="text-brand-green">&amp;</span> PAYROLL
          </p>
        </div>
        <p className="max-w-sm text-base text-white/85">Legajos, novedades y liquidación de sueldos en un solo lugar.</p>
      </div>

      <main className="flex w-full flex-col justify-center px-6 py-12 sm:px-12 lg:w-[55%]">
        <div className="mx-auto flex w-full max-w-[360px] flex-col gap-8">
          <div className="flex flex-col gap-4">
            <img src="/logo-horizontal.png" alt="VETRIA HR & Payroll" width={720} height={173} className="h-auto w-full max-w-[260px] lg:hidden" />
            <h1 className="text-xl font-bold text-text-primary">Ingresá a tu cuenta</h1>
          </div>

          {sesionExpirada && <Aviso tono="aviso">Tu sesión expiró. Ingresá de nuevo para seguir.</Aviso>}

          <form onSubmit={enviar} className="flex flex-col gap-4">
            <Campo label="DNI o email" ayuda="El DNI, con o sin puntos.">
              {(p) => (
                <Input {...p} type="text" autoComplete="username" autoCapitalize="none" required value={identificador} onChange={(e) => setIdentificador(e.target.value)} />
              )}
            </Campo>
            <Campo label="Contraseña">
              {(p) => <Input {...p} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Campo>
            {error && <Aviso tono="mal">{error}</Aviso>}
            <Button type="submit" disabled={enviando} className="mt-2 w-full">
              {enviando ? <Loader2 className="size-4 animate-spin" aria-label="Ingresando" /> : "Ingresar"}
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
