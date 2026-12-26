import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Los cinco significados de color de la aplicación, los mismos en etiquetas
// (Badge) y avisos (Notice). «neutral» es para lo que solo informa.
export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const BADGE_TONES: Record<Tone, string> = {
  neutral: "bg-muted text-foreground",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning ring-1 ring-inset ring-warning-line",
  danger: "bg-destructive-soft text-destructive",
};

// La única etiqueta de la aplicación: un texto corto con su significado. El
// color acompaña al texto, nunca lo sustituye.
export function Badge({
  tone = "neutral",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      data-slot="badge"
      data-tone={tone}
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs leading-4 font-medium whitespace-nowrap",
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}
