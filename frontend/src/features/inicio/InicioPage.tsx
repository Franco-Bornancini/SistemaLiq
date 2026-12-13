import { useAuth } from "@/contexts/AuthContext";
import CarteraPage from "@/features/cartera/CarteraPage";
import EmpresaInicioPage from "./EmpresaInicioPage";

// El equipo de Vetria y el superadmin arrancan en el panel de cartera; el resto, en los accesos de su empresa.
export default function InicioPage() {
  const { esEquipo } = useAuth();
  return esEquipo ? <CarteraPage /> : <EmpresaInicioPage />;
}
