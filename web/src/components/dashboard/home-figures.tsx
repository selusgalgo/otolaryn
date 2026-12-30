import {
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  ChevronRightIcon,
  PencilSquareIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { TINTS, type Tint } from "@/components/ui/card";
import {
  showsFigures,
  type DayFigure,
  type DayFigureKey,
} from "@/lib/home-day";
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
// sola no se pinta (ver showsFigures). Qué se cuenta, en lib/home-day.
// Cada una lleva a lo que cuenta (`links`); sin nada que ver, no se pulsa.
export function HomeFigures({
  figures,
  links = {},
}: {
  figures: DayFigure[];
  links?: Partial<Record<DayFigureKey, string>>;
}) {
  if (!showsFigures(figures)) return null;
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
        const href = links[key];
        const content = (
          <>
            <span className="flex items-center gap-2 text-xs font-medium">
              <span
                aria-hidden
                className="grid size-7 shrink-0 place-items-center rounded-lg bg-background/70"
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">{label}</span>
              {href && (
                <ChevronRightIcon aria-hidden className="size-4 shrink-0" />
              )}
            </span>
            <span className="mt-2 block text-figure text-foreground tabular-nums">
              {value}
            </span>
            {hint && <span className="block text-xs">{hint}</span>}
          </>
        );
        return (
          <li
            key={key}
            data-tint={tint}
            // En el móvil van de dos en dos: si sobra una, ocupa la fila.
            className={cn(
              "min-w-0 rounded-2xl last:odd:col-span-2 lg:last:odd:col-span-1",
              TINTS[tint],
            )}
          >
            {href ? (
              <Link
                href={href}
                className="block h-full rounded-2xl p-(--card-spacing) outline-none transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {content}
              </Link>
            ) : (
              <div className="p-(--card-spacing)">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
