import { EstadoBadge } from "@/components/ui/estado-badge";
import { ALCANCES, type Alcance } from "./api";

export function BadgeAlcance({ alcance }: { alcance: Alcance }) {
  return <EstadoBadge tono={alcance === "EMPRESA" ? "info" : "neutro"}>{ALCANCES[alcance]}</EstadoBadge>;
}
