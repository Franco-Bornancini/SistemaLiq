import { Handshake, UserCog } from "lucide-react";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { cn } from "@/lib/utils";
import { MODALIDADES, type Modalidad } from "@/types/api";

// Cómo se opera la empresa: tercerizada (liquida Vetria) o autogestión (liquida
// el cliente, Vetria da soporte). Es informativa: los permisos no salen de acá.
export function ModalidadBadge({ modalidad, className, compacta }: { modalidad: Modalidad | null | undefined; className?: string; compacta?: boolean }) {
  if (!modalidad) return null;
  const esTercerizada = modalidad === "TERCERIZADA";
  return (
    <span title={MODALIDADES[modalidad].ayuda} className="inline-flex">
      <EstadoBadge tono={esTercerizada ? "info" : "neutro"} icono={esTercerizada ? Handshake : UserCog} className={cn(compacta && "max-sm:px-2", className)}>
        {/* En celular, con `compacta`, queda solo el ícono (el texto lo leen los lectores de pantalla y el tooltip). */}
        <span className={compacta ? "max-sm:sr-only" : undefined}>{MODALIDADES[modalidad].texto}</span>
      </EstadoBadge>
    </span>
  );
}
