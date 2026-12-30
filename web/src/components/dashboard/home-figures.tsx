import {
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  PencilSquareIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { TINTS, type Tint } from "@/components/ui/card";
import type { DayFigure, DayFigureKey } from "@/lib/home-day";
import { cn } from "@/lib/utils";

// El icono y el tinte de cada cifra. Decorativos: qué es lo dice su etiqueta.
const LOOKS: Record<
  DayFigureKey,
  { icon: typeof CalendarDaysIcon; tint: Tint }
> = {
  today: { icon: CalendarDaysIcon, tint: "blue" },
  waiting: { icon: UsersIcon, tint: "sky" },
  drafts: { icon: PencilSquareIcon, tint: "lilac" },
  whatsapp: { icon: ChatBubbleLeftRightIcon, tint: "sand" },
};

// Las cifras del día, arriba de Inicio: la etiqueta pequeña, el número grande
// y una frase. Dos por fila en el móvil y todas en una en el ordenador. Con una
// sola no se pinta: ya está en «pendiente». Qué se cuenta, en lib/home-day.
export function HomeFigures({ figures }: { figures: DayFigure[] }) {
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
      {figures.map(({ key, label, value, hint }) => {
        const { icon: Icon, tint } = LOOKS[key];
        return (
          <li
            key={key}
            data-tint={tint}
            // En el móvil van de dos en dos: si sobra una, ocupa la fila.
            className={cn(
              "min-w-0 rounded-2xl p-(--card-spacing) last:odd:col-span-2 lg:last:odd:col-span-1",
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
        );
      })}
    </ul>
  );
}
