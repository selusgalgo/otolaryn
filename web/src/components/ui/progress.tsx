import { cn } from "@/lib/utils";

interface ProgressProps {
  value: number;
  max: number;
  className?: string;
  // "success": lo que mide es cuánto está hecho (la puesta en marcha), y lo
  // hecho va en verde. Por defecto, el azul de la marca.
  tone?: "primary" | "success";
  "aria-label"?: string;
}

const FILL = { primary: "bg-primary", success: "bg-success" };

// Plain div-based bar, not Radix's Progress primitive — this app has no
// other use for it yet, and a percentage fill doesn't need more than
// role="progressbar" + the aria value attributes for that.
export function Progress({
  value,
  max,
  className,
  tone = "primary",
  "aria-label": ariaLabel,
}: ProgressProps) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      data-tone={tone}
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-150",
          FILL[tone],
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
