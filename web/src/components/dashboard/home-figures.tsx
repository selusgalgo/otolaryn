import { TINTS, type Tint } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface HomeFigure {
  key: string;
  label: string;
  value: number;
  // Una frase corta con un dato que ya se tiene. Nada comparativo.
  hint?: string;
  tint: Tint;
  icon: React.ComponentType<{ className?: string }>;
}

// Las cifras del día, arriba de Inicio: la etiqueta pequeña, el número grande
// y una frase. Dos por fila en el móvil y todas en una en el ordenador. Con una
// sola no se pinta: ya está en «pendiente».
export function HomeFigures({ figures }: { figures: HomeFigure[] }) {
  if (figures.length < 2) return null;
  return (
    <ul
      aria-label="Resumen de hoy"
      className={cn(
        "grid grid-cols-2 gap-4",
        figures.length === 3 && "lg:grid-cols-3",
        figures.length >= 4 && "lg:grid-cols-4",
      )}
    >
      {figures.map(({ key, label, value, hint, tint, icon: Icon }) => (
        <li
          key={key}
          data-tint={tint}
          // En el móvil van de dos en dos: si sobra una, ocupa la fila.
          className={cn(
            "min-w-0 rounded-2xl p-5 last:odd:col-span-2 lg:last:odd:col-span-1",
            TINTS[tint],
          )}
        >
          <p className="flex items-center gap-2 text-xs font-medium">
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-lg bg-background/70"
            >
              <Icon className="size-4" />
            </span>
            {label}
          </p>
          <p className="mt-2 text-figure text-foreground tabular-nums">
            {value}
          </p>
          {hint && <p className="text-xs">{hint}</p>}
        </li>
      ))}
    </ul>
  );
}
