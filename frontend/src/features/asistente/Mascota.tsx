import { cn } from "@/lib/utils";
import imagenCompleta from "./assets/mascota-completa.webp";
import imagenCabeza from "./assets/mascota-cabeza.webp";

export type EstadoMascota = "reposo" | "pensando";

// Mascota oficial del asistente (arte de Vetria). El arte es una ilustración con volumen y degradés que no se
// redibuja fiel como vector liviano, así que el SVG incrusta la imagen optimizada (webp con fondo transparente:
// 420 px ≈ 32 KB para el cuerpo entero, 270 px ≈ 14 KB para la cabeza) y le suma encima capas vectoriales
// animadas: parpadeo, flotación y, al «pensar», párpados entornados, puntitos en la boca y visor que late.
// Original sin tocar: assets/mascota-original.webp. Coordenadas = las de la imagen original (1261 × 1247).

const ESTILO = `
.mx-p{fill:#031220}
.mx-t{fill:#1fe6df}
.mx-l{fill:none;stroke:#1fe6df;stroke-linecap:round}
.mx-glow,.mx-pts{opacity:0}
.mx-lid{transform-box:fill-box;transform-origin:50% 0;transform:scaleY(0)}
.mx-boca{opacity:0}
.mx-pensando .mx-boca{opacity:1}
.mx-pensando .mx-pts{opacity:1}
.mx-pensando .mx-lid{transform:scaleY(.34)}
.mx-pensando .mx-glow{opacity:.55}
@media (prefers-reduced-motion:no-preference){
 .mx-flota{animation:mx-flota 3.6s ease-in-out infinite alternate}
 .mx-pensando .mx-flota{animation-duration:1.8s}
 .mx-lid{animation:mx-parpadeo 4.4s infinite}
 .mx-lid.b{animation-delay:.03s}
 .mx-pensando .mx-lid{animation:mx-pensar 2.2s ease-in-out infinite}
 .mx-pensando .mx-glow{animation:mx-late 1.4s ease-in-out infinite}
 .mx-pts circle{animation:mx-punto 1.1s ease-in-out infinite}
 .mx-pts circle:nth-child(2){animation-delay:.18s}
 .mx-pts circle:nth-child(3){animation-delay:.36s}
}
@keyframes mx-flota{to{transform:translateY(-14px)}}
@keyframes mx-parpadeo{0%,93%,100%{transform:scaleY(0)}96%{transform:scaleY(1)}}
@keyframes mx-pensar{0%,100%{transform:scaleY(.34)}45%,60%{transform:scaleY(.5)}}
@keyframes mx-late{0%,100%{opacity:.15}50%{opacity:.8}}
@keyframes mx-punto{0%,100%{transform:translateY(0);opacity:.45}50%{transform:translateY(-14px);opacity:1}}
.mx-pts circle{transform-box:fill-box;transform-origin:center}
`;

// Párpado de un ojo: óvalo del color del visor que baja desde arriba + borde turquesa.
function Parpado({ cx, cy, clase }: { cx: number; cy: number; clase?: string }) {
  return (
    <g className={cn("mx-lid", clase)}>
      <ellipse className="mx-p" cx={cx} cy={cy} rx={82} ry={82} />
      <path className="mx-l" strokeWidth={9} d={`M ${cx - 56} ${cy + 66} Q ${cx} ${cy + 86} ${cx + 56} ${cy + 66}`} />
    </g>
  );
}

/**
 * `variante="cabeza"`: solo el rostro con auriculares, para tamaños chicos (el botón flotante).
 * `variante="completa"`: el robot entero saludando con el brazo extendido y el logo en el pecho.
 * Decorativa por defecto; con `etiqueta` se anuncia como imagen.
 */
export function Mascota({ estado = "reposo", variante = "cabeza", etiqueta, className }: { estado?: EstadoMascota; variante?: "cabeza" | "completa"; etiqueta?: string; className?: string }) {
  const cabeza = variante === "cabeza";
  return (
    <svg
      viewBox={cabeza ? "230 0 890 630" : "0 0 1261 1247"}
      role={etiqueta ? "img" : undefined}
      aria-label={etiqueta}
      aria-hidden={etiqueta ? undefined : true}
      focusable="false"
      className={cn(estado === "pensando" && "mx-pensando", "h-auto shrink-0 overflow-visible", cabeza ? "w-12" : "w-32", className)}
    >
      <style>{ESTILO}</style>
      <g className="mx-flota">
        {cabeza ? <image href={imagenCabeza} x={230} y={0} width={890} height={630} /> : <image href={imagenCompleta} x={0} y={0} width={1261} height={1247} />}
        {/* ojos */}
        <Parpado cx={552} cy={412} />
        <Parpado cx={843} cy={414} clase="b" />
        {/* visor que late al pensar */}
        <rect className="mx-glow mx-l" x={400} y={206} width={586} height={384} rx={150} strokeWidth={14} />
        {/* boca: se tapa la sonrisa y aparecen los puntitos */}
        <ellipse className="mx-p mx-boca" cx={695} cy={497} rx={64} ry={30} />
        <g className="mx-pts">
          <circle className="mx-t" cx={650} cy={497} r={11} />
          <circle className="mx-t" cx={695} cy={497} r={11} />
          <circle className="mx-t" cx={740} cy={497} r={11} />
        </g>
      </g>
    </svg>
  );
}
