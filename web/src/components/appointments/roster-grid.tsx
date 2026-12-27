import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { formatMonthLabel, parseDateKey, WEEKDAYS } from "@/lib/calendar-grid";
import { ScrollX } from "@/components/ui/scroll-x";
import { withHonorific } from "@/lib/doctor-name";
import {
  closuresOn,
  describeDay,
  HALF_STYLES,
  halfState,
  type HalfState,
  shiftMonth,
} from "@/lib/roster";
import type { Roster, RosterPractitionerDay } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";

export function monthTitle(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return formatMonthLabel(year, number - 1);
}

export function dayLabel(date: string): string {
  return parseDateKey(date).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function weekdayOf(date: string): number {
  return (parseDateKey(date).getDay() + 6) % 7;
}

// Mes anterior y siguiente, por enlaces: funciona sin JavaScript y se puede
// guardar o compartir la dirección.
export function RosterMonthNav({
  month,
  basePath,
}: {
  month: string;
  basePath: string;
}) {
  const href = (delta: number) =>
    `${basePath}?month=${shiftMonth(month, delta)}`;
  return (
    <nav
      aria-label="Cambiar de mes"
      className="inline-flex items-center gap-1 rounded-lg border bg-background p-1"
    >
      <Link
        href={href(-1)}
        aria-label="Mes anterior"
        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ChevronLeftIcon className="size-4" />
      </Link>
      <span className="min-w-32 text-center text-sm font-medium">
        {monthTitle(month)}
      </span>
      <Link
        href={href(1)}
        aria-label="Mes siguiente"
        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ChevronRightIcon className="size-4" />
      </Link>
    </nav>
  );
}

function Swatch({ state }: { state: Exclude<HalfState, "off"> }) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-3 rounded-sm", HALF_STYLES[state].className)}
    />
  );
}

export function RosterLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-4 w-3 flex-col divide-y overflow-hidden rounded-sm border"
        >
          <span className="flex-1 bg-chart-3" />
          <span className="flex-1 bg-background" />
        </span>
        Arriba, la mañana; abajo, la tarde (desde las 15:00)
      </span>
      {(Object.keys(HALF_STYLES) as (keyof typeof HALF_STYLES)[]).map(
        (state) => (
          <span key={state} className="flex items-center gap-2">
            <Swatch state={state} />
            {HALF_STYLES[state].label}
          </span>
        ),
      )}
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="size-3 rounded-sm border border-foreground ring-1 ring-foreground/40"
        />
        Turno por fechas
      </span>
    </div>
  );
}

// Las dos mitades de un día: arriba la mañana, abajo la tarde. Lo que dicen
// va en texto aparte (oculto y al pasar el ratón), no solo en el color.
export function DayHalves({
  day,
  closures,
  className,
}: {
  day: RosterPractitionerDay;
  closures: Roster["days"][number]["closures"];
  className?: string;
}) {
  const half = (which: "morning" | "afternoon") => {
    const state = halfState(day, closures, which);
    return (
      <span
        className={cn(
          "flex-1",
          state === "off" ? "bg-background" : HALF_STYLES[state].className,
        )}
      />
    );
  };
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex flex-col divide-y overflow-hidden rounded-sm border",
        day.period && "border-foreground ring-1 ring-foreground/40",
        className,
      )}
    >
      {half("morning")}
      {half("afternoon")}
    </span>
  );
}

// Una fila por profesional y una columna por día del mes. La columna del
// nombre se queda fija al desplazarse en horizontal (móvil, meses de 31 días).
export function RosterGrid({
  roster,
  todayKey,
}: {
  roster: Roster;
  todayKey: string;
}) {
  if (roster.practitioners.length === 0) {
    return (
      <EmptyState title="Todavía no hay profesionales que pasen consulta.">
        Quien administra la clínica lo indica en Usuarios, con «Pasa consulta».
      </EmptyState>
    );
  }
  return (
    <ScrollX
      label="Cuadrante del mes"
      className="rounded-lg border bg-background"
    >
      <table className="w-full border-collapse text-xs">
        <caption className="sr-only">
          Cuadrante de {monthTitle(roster.month)}: arriba la mañana y abajo la
          tarde de cada día
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-36 border-b bg-background px-3 py-2 text-left font-medium text-muted-foreground"
            >
              Profesional
            </th>
            {roster.days.map(({ date }) => {
              const weekday = weekdayOf(date);
              return (
                <th
                  key={date}
                  scope="col"
                  className={cn(
                    "min-w-7 border-b py-1 text-center font-medium",
                    weekday >= 5 && "bg-muted/50 text-muted-foreground",
                  )}
                >
                  <abbr title={dayLabel(date)} className="no-underline">
                    <span className="block uppercase">
                      {WEEKDAYS[weekday].charAt(0)}
                    </span>
                    <span
                      className={cn(
                        "inline-flex size-5 items-center justify-center rounded-full",
                        date === todayKey &&
                          "bg-primary text-primary-foreground",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                  </abbr>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {roster.practitioners.map((p) => (
            <tr key={p.practitionerId} className="border-b last:border-b-0">
              <th
                scope="row"
                className="sticky left-0 z-10 max-w-44 truncate bg-background px-3 py-2 text-left text-sm font-medium"
              >
                {withHonorific(`${p.firstName} ${p.lastName}`, p.honorific)}
              </th>
              {p.days.map((day) => {
                const closures = closuresOn(roster, day.date);
                const description = describeDay(day, closures);
                return (
                  <td
                    key={day.date}
                    title={`${dayLabel(day.date)}: ${description}`}
                    className={cn(
                      "py-1",
                      weekdayOf(day.date) >= 5 && "bg-muted/50",
                    )}
                  >
                    <DayHalves
                      day={day}
                      closures={closures}
                      className="mx-auto h-8 w-6"
                    />
                    <span className="sr-only">
                      {dayLabel(day.date)}: {description}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollX>
  );
}
