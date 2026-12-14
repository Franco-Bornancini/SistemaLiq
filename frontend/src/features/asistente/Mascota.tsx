import { cn } from "@/lib/utils";

export type EstadoMascota = "reposo" | "pensando";

/** Mascota del asistente: cabeza redondeada con antena. «Pensando» mira hacia arriba y la antena late (solo si la persona acepta animaciones). */
export function Mascota({ estado = "reposo", className }: { estado?: EstadoMascota; className?: string }) {
  const pensando = estado === "pensando";
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className={cn("size-8 shrink-0", className)}>
      <line x1="24" y1="9" x2="24" y2="14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="24" cy="7" r="3.5" className={cn("fill-brand-green", pensando && "motion-safe:animate-pulse")} />
      <rect x="6" y="14" width="36" height="28" rx="12" fill="currentColor" />
      <rect x="11" y="19" width="26" height="18" rx="8" fill="#ffffff" />
      <g className="fill-brand-navy" style={{ transform: pensando ? "translate(1.5px,-1.5px)" : undefined, transition: "transform 160ms" }}>
        <circle cx="19" cy="27" r="2.6" />
        <circle cx="29" cy="27" r="2.6" />
      </g>
      {pensando ? (
        <line x1="21" y1="33.5" x2="27" y2="33.5" className="stroke-brand-navy" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M20 32.5 Q24 36 28 32.5" className="fill-none stroke-brand-navy" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}
