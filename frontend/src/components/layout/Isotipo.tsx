import { cn } from "@/lib/utils";

export function Isotipo({ className }: { className?: string }) {
  return <img src="/isotipo.png" alt="" className={cn("size-8 shrink-0 object-contain", className)} />;
}
