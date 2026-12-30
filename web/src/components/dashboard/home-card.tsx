import type { ComponentProps, ReactNode } from "react";
import { Card, TINTS, type Tint } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Las tarjetas de Inicio llevan más aire (20 px) y esquinas más redondas que
// las del resto de la aplicación. Solo aquí.
export const HOME_CARD = "rounded-2xl [--card-spacing:--spacing(5)]";

export function HomeCard({ className, ...props }: ComponentProps<typeof Card>) {
  return <Card className={cn(HOME_CARD, className)} {...props} />;
}

// Las dos columnas de Inicio. En el ordenador, lo destacado va arriba a la
// derecha y lo de hoy a la izquierda; en el móvil, lo destacado es lo primero.
// El orden de lectura es siempre ese: destacado, lo de hoy y el resto. La
// primera fila mide lo que lo destacado y la segunda se lleva el resto: sin
// eso, la columna de hoy (que ocupa las dos) abriría un hueco a la derecha.
export const HOME_GRID =
  "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]";
export const HOME_SPOT = "min-w-0 lg:col-start-2";
export const HOME_MAIN =
  "grid min-w-0 gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1";
export const HOME_ASIDE = "grid min-w-0 gap-4 lg:col-start-2";

// El icono de una fila, en un cuadrado con su tinte. Es decorativo.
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

// Una fila de Inicio que lleva a algún sitio: toda ella se pulsa (44 px o
// más de alto) y enseña el foco.
export const HOME_ROW =
  "-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring";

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
