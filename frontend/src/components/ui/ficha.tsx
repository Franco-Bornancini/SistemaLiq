import * as React from "react";

// Ficha de solo lectura: pares «etiqueta / valor» para las pantallas de detalle.
export function Ficha({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>;
}

export function Dato({ etiqueta, children, ancho }: { etiqueta: string; children: React.ReactNode; ancho?: boolean }) {
  return (
    <div className={ancho ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-semibold text-text-secondary">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm break-words text-text-primary">{children}</dd>
    </div>
  );
}

export function Vacio() {
  return <span className="text-text-3">—</span>;
}
