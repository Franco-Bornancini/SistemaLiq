import * as React from "react"

import { cn } from "@/lib/utils"

// Input único: 44 px de alto, borde de control (3,5:1 sobre blanco) y estado de
// error con aria-invalid (usalo junto con el mensaje de <Campo error=…>, que
// agrega el ícono: el borde rojo solo no alcanza).
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-lg border border-ctl bg-white px-3 text-sm text-text-primary transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-placeholder focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-border-soft disabled:bg-pill-bg disabled:text-text-tenue aria-invalid:border-bad aria-invalid:ring-3 aria-invalid:ring-bad/20",
        className
      )}
      {...props}
    />
  )
}

export { Input }
