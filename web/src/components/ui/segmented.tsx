import { cn } from "@/lib/utils";

// El selector entre varias vistas de lo mismo (Día / Semana / Mes, Todo /
// Consultas / Citas): una caja con las opciones y la elegida en azul. Las
// opciones son enlaces o botones, según cambien de página o no.
export const SEGMENTED = "inline-flex rounded-lg border bg-background p-1";

export function segmentClass(active: boolean): string {
  return cn(
    "inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-muted hover:text-foreground",
  );
}
