import * as React from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { PANTALLAS, type Pantalla } from "@/app/pantallas";
import { useAcceso } from "@/app/useAcceso";
import { Layout } from "@/components/layout/Layout";
import { Isotipo } from "@/components/layout/Isotipo";
import { SinPermiso } from "@/components/layout/SinPermiso";
import { ElegirEmpresa } from "@/components/layout/ElegirEmpresa";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { LoginPage } from "@/features/auth/LoginPage";
import { Proximamente } from "@/features/proximamente/Proximamente";

function PantallaCompleta({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center p-4">{children}</div>;
}

// Rutas protegidas: sin sesión se va al login (recordando a dónde se quería ir).
function ConSesion({ children }: { children: React.ReactNode }) {
  const { usuario, cargando, errorSesion, cerroSesion, recargarSesion } = useAuth();
  const location = useLocation();
  if (cargando) {
    return (
      <PantallaCompleta>
        <div className="flex flex-col items-center gap-5">
          <Isotipo className="size-20" />
          <Loader2 className="size-6 animate-spin text-brand-primary" aria-label="Cargando" />
        </div>
      </PantallaCompleta>
    );
  }
  if (!usuario && errorSesion) {
    return (
      <PantallaCompleta>
        <EstadoPantalla estado="error" titulo="No pudimos conectar con VETRIA" descripcion={errorSesion} onReintentar={recargarSesion} />
      </PantallaCompleta>
    );
  }
  if (!usuario) return <Navigate to="/login" replace state={cerroSesion ? null : { desde: location.pathname }} />;
  return <>{children}</>;
}

// Contenido de una pantalla del registro, con su control de acceso.
function Contenido({ pantalla }: { pantalla: Pantalla }) {
  const { empresaActiva, empresas, usuario, puedeVerCatalogo, esEquipo } = useAuth();
  const permitido = useAcceso();
  const requiereEmpresa = !(pantalla.catalogo && puedeVerCatalogo) && !pantalla.soloSuperadmin && !pantalla.algunPermisoGrupo && !pantalla.gestionaGrupos && pantalla.ruta !== "/";

  if (requiereEmpresa && !empresaActiva) {
    // El equipo de Vetria no arranca dentro de una empresa: elige una (no es un error ni falta de permiso).
    if (esEquipo && empresas.length > 0) return <ElegirEmpresa />;
    return <SinPermiso mensaje={usuario?.esSuperadmin ? "Todavía no hay empresas. Creá una desde Empresas." : "Tu usuario no tiene ninguna empresa asignada."} />;
  }
  // Los módulos de la empresa elegida todavía están en camino.
  if ((pantalla.modulos || pantalla.algunModulo) && empresaActiva?.modulos === null) return <EstadoPantalla estado="cargando" />;
  if (!permitido(pantalla)) {
    // Con el permiso pero sin el módulo, el motivo es la contratación y no el rol.
    const faltaModulo = Boolean(pantalla.modulos || pantalla.algunModulo) && permitido({ permiso: pantalla.permiso, soloSuperadmin: pantalla.soloSuperadmin, algunPermisoGrupo: pantalla.algunPermisoGrupo });
    return <SinPermiso mensaje={faltaModulo ? "Esta empresa no tiene activado el módulo de esta sección." : undefined} />;
  }

  const Componente = pantalla.componente;
  return Componente ? <Componente /> : <Proximamente pantalla={pantalla} />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <ConSesion>
                <Layout />
              </ConSesion>
            }
          >
            {PANTALLAS.map((p) => (
              <Route key={p.ruta} path={p.ruta} element={<Contenido pantalla={p} />} />
            ))}
            <Route path="*" element={<SinPermiso mensaje="Esa pantalla no existe." />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
