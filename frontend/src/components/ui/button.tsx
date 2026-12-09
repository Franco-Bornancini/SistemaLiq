import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

// Sistema de botones VETRIA (paleta A):
// - primary: LA acción principal de la pantalla. Relleno sólido del color de acción (--color-action)
//   texto blanco. Una sola vez por pantalla.
// - secondary: acciones secundarias. Fondo blanco, borde y texto azul de marca.
// - link: texto azul sin fondo; se subraya al pasar el mouse.
// - ghost: solo para botones ícono (cerrar, editar) — borde suave sin relleno.
// Alto mínimo de 44 px en todos (área táctil cómoda). Nada de efecto
// «presionado» ni de píldoras.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors outline-none select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-none bg-action font-semibold text-action-fg hover:bg-action-hover",
        secondary: "border border-brand-primary bg-white font-semibold text-brand-primary hover:bg-tint",
        link: "min-h-0 border-none bg-transparent p-0 font-semibold text-brand-primary underline-offset-2 hover:text-brand-hover hover:underline",
        ghost: "border border-border-soft bg-transparent text-text-secondary hover:bg-tint",
      },
      size: {
        // 44 px: min-h-11 con el padding vertical de cada tamaño.
        default: "min-h-11 px-[18px] py-2.5 text-sm",
        sm: "min-h-11 px-3.5 py-2 text-sm",
        icon: "size-11 p-0",
      },
    },
    compoundVariants: [{ variant: "link", className: "min-h-0 px-0 py-0" }],
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
