import * as React from "react";

import { cn } from "@/lib/utils";

// Una tarjeta es un panel de tono claro: el título va sobre el panel y el
// contenido (CardContent), dentro, en un recuadro blanco. `plain` es la
// tarjeta blanca con borde, para lo que ya es una lista o una tabla entera.
function Card({
  className,
  size = "default",
  tone = "panel",
  ...props
}: React.ComponentProps<"div"> & {
  size?: "default" | "sm";
  tone?: "panel" | "plain";
}) {
  return (
    <div
      data-slot="card"
      data-size={size}
      data-tone={tone}
      className={cn(
        "group/card flex flex-col text-sm text-card-foreground [--card-spacing:--spacing(4)] data-[size=sm]:[--card-spacing:--spacing(3)]",
        tone === "panel"
          ? "gap-2 rounded-2xl bg-panel p-2"
          : "gap-(--card-spacing) overflow-hidden rounded-xl border border-border/60 bg-card py-(--card-spacing) shadow-sm",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 px-2 pt-1 group-data-[tone=plain]/card:px-(--card-spacing) group-data-[tone=plain]/card:py-0 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto]",
        className,
      )}
      {...props}
    />
  );
}

export type CardAccent = "blue" | "teal" | "violet" | "slate" | "warning";

const ACCENTS: Record<CardAccent, string> = {
  blue: "bg-mark-blue-soft text-mark-blue",
  teal: "bg-mark-teal-soft text-mark-teal",
  violet: "bg-mark-violet-soft text-mark-violet",
  slate: "bg-mark-slate-soft text-mark-slate",
  // Solo para lo que está pendiente de hacer.
  warning: "bg-warning-soft text-warning ring-1 ring-inset ring-warning-line",
};

// Con `icon`, el título lleva delante el icono del bloque en su color: es lo
// único que distingue una sección de otra, la tarjeta no cambia de color.
function CardTitle({
  className,
  icon: Icon,
  accent = "blue",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ComponentType<{ className?: string }>;
  accent?: CardAccent;
}) {
  if (Icon) {
    children = (
      <>
        <span
          aria-hidden
          data-slot="card-icon"
          data-accent={accent}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg",
            ACCENTS[accent],
          )}
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0">{children}</span>
      </>
    );
  }
  return (
    <div
      data-slot="card-title"
      className={cn(
        Icon && "flex items-center gap-2",
        "font-heading text-base leading-snug font-semibold tracking-tight group-data-[size=sm]/card:text-sm",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className,
      )}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn(
        "rounded-xl bg-card p-(--card-spacing) shadow-xs group-data-[tone=plain]/card:rounded-none group-data-[tone=plain]/card:bg-transparent group-data-[tone=plain]/card:py-0 group-data-[tone=plain]/card:shadow-none",
        className,
      )}
      {...props}
    />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center px-2 py-1 group-data-[tone=plain]/card:rounded-b-xl group-data-[tone=plain]/card:border-t group-data-[tone=plain]/card:bg-muted/50 group-data-[tone=plain]/card:p-(--card-spacing)",
        className,
      )}
      {...props}
    />
  );
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
};
