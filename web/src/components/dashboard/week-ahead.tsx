import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { agendaHref } from "@/lib/agenda-period";
import { parseDateKey } from "@/lib/calendar-grid";
import type { DayAhead } from "@/lib/home-day";
import { cn } from "@/lib/utils";

function dayLabel(dateKey: string, isToday: boolean): string {
  if (isToday) return "Hoy";
  const label = parseDateKey(dateKey)
    .toLocaleDateString("es-ES", { weekday: "short", day: "numeric" })
    .replace(",", "");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Los próximos días de un vistazo; cada uno abre el suyo en la Agenda. El mes
// entero está allí: a final de mes, aquí casi todo eran días pasados.
export function WeekAhead({
  days,
  practitionerId,
}: {
  days: DayAhead[];
  // Para que la Agenda se abra solo con sus citas.
  practitionerId?: string;
}) {
  const busiest = Math.max(1, ...days.map((day) => day.count));
  return (
    <HomeCard>
      <CardHeader>
        <CardTitle icon={CalendarDaysIcon} accent="sky">
          <h2 className="text-base">Próximos 7 días</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <ul className="-mx-2">
          {days.map((day, i) => (
            <li key={day.dateKey}>
              <Link
                href={agendaHref(day.dateKey, practitionerId, "day")}
                className="grid min-h-11 grid-cols-[4rem_minmax(0,1fr)_4rem] items-center gap-2 rounded-lg px-2 text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring lg:min-h-9"
              >
                <span className="font-medium">
                  {dayLabel(day.dateKey, i === 0)}
                </span>{" "}
                {day.closed ? (
                  <span className="col-span-2 truncate text-right text-muted-foreground">
                    {day.closed}
                  </span>
                ) : (
                  <>
                    <span
                      aria-hidden
                      className="h-2 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${(day.count / busiest) * 100}%` }}
                      />
                    </span>
                    <span
                      className={cn(
                        "text-right whitespace-nowrap tabular-nums",
                        day.count === 0 && "text-muted-foreground",
                      )}
                    >
                      {day.count === 1 ? "1 cita" : `${day.count} citas`}
                    </span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={agendaHref(days[0].dateKey, practitionerId)}
          className="inline-block text-sm font-medium underline"
        >
          Ver el mes en la Agenda
        </Link>
      </CardContent>
    </HomeCard>
  );
}
