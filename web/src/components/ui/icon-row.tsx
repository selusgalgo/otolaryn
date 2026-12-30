import type { ReactNode } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { TINTS, type Tint } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Una fila que lleva a algún sitio: icono tintado, texto y una flecha. Toda
// ella se pulsa (44 px o más de alto) y enseña el foco. Se usa en un <Link> o
// en un <button>.
export const ROW_LINK =
  "row-bleed flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring";

// El icono de una fila, en un cuadrado de 40 px con su tinte. Es decorativo.
export function TintIcon({
  icon: Icon,
  tint,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tint: Tint;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-slot="tint-icon"
      data-tint={tint}
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-lg",
        TINTS[tint],
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

// El texto de una fila: lo principal y, debajo, el detalle.
export function RowText({
  title,
  detail,
}: {
  title: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-medium">{title}</span>{" "}
      {detail && (
        <span className="block text-xs text-muted-foreground">{detail}</span>
      )}
    </span>
  );
}

// La flecha del final de la fila. Decorativa: a dónde lleva lo dice el texto.
export function RowChevron() {
  return (
    <ChevronRightIcon
      aria-hidden
      className="size-5 shrink-0 text-muted-foreground"
    />
  );
}
