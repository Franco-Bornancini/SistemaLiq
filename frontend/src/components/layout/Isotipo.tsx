import { cn } from "@/lib/utils";

export function Isotipo({ className }: { className?: string }) {
  return <img src="/icono.svg" alt="" className={cn("size-7 shrink-0", className)} />;
}
