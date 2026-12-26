import {
  dayLabel,
  DayHalves,
  monthTitle,
  RosterLegend,
  RosterMonthNav,
  weekdayOf,
} from "@/components/appointments/roster-grid";
import { WEEKDAYS } from "@/lib/calendar-grid";
import { closuresOn, describeDay } from "@/lib/roster";
import type { Roster } from "@/lib/types";
import { cn } from "@/lib/utils";

// «Mi horario» en Mi cuenta: el mes de quien pasa consulta, de lunes a
// domingo, con sus turnos de mañana y tarde, sus ausencias y los festivos.
// Solo lectura: lo cambia la administración de la clínica.
export function MySchedule({
  roster,
  todayKey,
}: {
  roster: Roster;
  todayKey: string;
}) {
  const days = roster.practitioners[0]?.days ?? [];
  const leading = days.length > 0 ? weekdayOf(days[0].date) : 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Lo organiza la administración de la clínica. Si algo no está bien,
          díselo a ella.
        </p>
        <RosterMonthNav month={roster.month} basePath="/account" />
      </div>
      <div className="space-y-1">
        <div aria-hidden="true" className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((name) => (
            <span
              key={name}
              className="text-center text-xs font-medium text-muted-foreground uppercase"
            >
              {name}
            </span>
          ))}
        </div>
        <ol
          aria-label={`Mi horario de ${monthTitle(roster.month)}`}
          className="grid grid-cols-7 gap-1"
        >
          {Array.from({ length: leading }, (_, i) => (
            <li key={`hueco-${i}`} aria-hidden="true" />
          ))}
          {days.map((day) => {
            const closures = closuresOn(roster, day.date);
            const description = describeDay(day, closures);
            return (
              <li
                key={day.date}
                title={`${dayLabel(day.date)}: ${description}`}
                aria-current={day.date === todayKey ? "date" : undefined}
                className={cn(
                  "flex flex-col gap-1 rounded-md border p-1",
                  day.date === todayKey && "ring-2 ring-primary",
                )}
              >
                <span aria-hidden="true" className="text-xs font-medium">
                  {Number(day.date.slice(8))}
                </span>
                <DayHalves day={day} closures={closures} className="h-7" />
                <span className="sr-only">
                  {dayLabel(day.date)}: {description}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <RosterLegend />
    </div>
  );
}
