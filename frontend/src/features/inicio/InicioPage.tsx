import { useAuth } from "@/contexts/AuthContext";
import { ElegirEmpresa } from "@/components/layout/ElegirEmpresa";
import CarteraPage from "@/features/cartera/CarteraPage";
import EmpresaInicioPage from "./EmpresaInicioPage";
import TableroInicio from "./tablero/TableroInicio";

// El equipo de Vetria y el superadmin arrancan en un tablero de métricas de su cartera y, debajo, la lista de
// empresas para entrar a cada una; el resto, en los accesos de su empresa.
export default function InicioPage() {
  const { esEquipo, puedeSeguimiento } = useAuth();
  if (!esEquipo) return <EmpresaInicioPage />;
  // Sin el permiso de seguimiento no ve el tablero ni el panel de las empresas: solo elige dónde trabajar.
  if (!puedeSeguimiento) return <ElegirEmpresa />;
  return (
    <div className="flex flex-col gap-8">
      <ElegirEmpresa compacto />
      <TableroInicio />
      <section className="flex flex-col gap-4" aria-labelledby="titulo-cartera">
        <h2 id="titulo-cartera" className="text-lg font-semibold text-text-primary">
          Tu cartera
        </h2>
        <CarteraPage />
      </section>
    </div>
  );
}
