import { useAuth } from "@/contexts/AuthContext";
import CarteraPage from "@/features/cartera/CarteraPage";
import EmpresaInicioPage from "./EmpresaInicioPage";
import TableroInicio from "./tablero/TableroInicio";

// El equipo de Vetria y el superadmin arrancan en un tablero de métricas de su cartera y, debajo, la lista de
// empresas para entrar a cada una; el resto, en los accesos de su empresa.
export default function InicioPage() {
  const { esEquipo } = useAuth();
  if (!esEquipo) return <EmpresaInicioPage />;
  return (
    <div className="flex flex-col gap-8">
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
