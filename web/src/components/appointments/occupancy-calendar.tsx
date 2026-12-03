"use client";

import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Card, CardContent } from "@/components/ui/card";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { DayAppointmentList } from "@/components/appointments/day-appointment-list";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { periodHref, shiftAnchor } from "@/lib/agenda-period";
import {
  WEEKDAYS,
  buildGrid,
  formatMonthLabel,
  parseDateKey,
  toDateKey,
} from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import {
  OCCUPANCY_LEGEND,
  OCCUPANCY_STYLES,
  computeDayOccupancy,
} from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

interface OccupancyCalendarProps {
  year: number;
  month: number; // 0-indexed, JS Date convention
  // Las citas del mes del profesional filtrado (o de todos, con "Todos"):
  // colorean el calendario y llenan la lista del día.
  appointments: Appointment[];
  // Always every profesional's appointments for the month, regardless of
  // practitionerId below — `appointments` itself is scoped to whichever
  // profesional is currently selected (or everyone, under "Todos"), which
  // is exactly right for the calendar's own day coloring but wrong for the
  // per-profesional dots in the filter: those need to judge each
  // profesional on their own appointments even while the main view is
  // filtered down to just one other person.
  allAppointments: Appointment[];
  schedule: Schedule;
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
  canDelete: boolean;
}

function formatLongDate(date: Date): string {
  return date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function groupByDay(appointments: Appointment[]): Map<string, Appointment[]> {
  const byDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = byDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      byDay.set(key, [appointment]);
    }
  }
  return byDay;
}

// El día activo vive en la URL (?date=) para sobrevivir a recargar, a volver
// atrás desde una cita y a cambiar de vista o de profesional. Cambiarlo no
// necesita al servidor —las citas del mes ya están cargadas—, así que se
// reescribe con history.replaceState, que Next sincroniza con
// useSearchParams, y todo lo que depende del día se vuelve a pintar al
// instante.
function selectDay(dateKey: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("date", dateKey);
  window.history.replaceState(null, "", url.pathname + url.search);
}

// Calendario de la Agenda en Mes: la misma rejilla navegable que el
// AgendaCalendar de Escritorio, pero cada día se colorea según lo lleno que
// esté (frente al horario de la clínica). Cada día es un único botón que lo
// marca como activo y enseña al lado sus citas; los días de meses vecinos
// llevan a ese mes con ese día activo. Debajo, el filtro de profesionales.
export function OccupancyCalendar({
  year,
  month,
  appointments,
  allAppointments,
  schedule,
  practitioners,
  practitionerId,
  canDelete,
}: OccupancyCalendarProps) {
  // Derived from the clinic's own calendar day, not the viewer's/process's
  // — see clinic-time.ts. This can render server-side during SSR on a
  // server in UTC, where reading the date directly off `new Date()` would be wrong
  // right around midnight Madrid time.
  const todayKey = clinicDateInputValue(new Date().toISOString());
  // Date-only, local midnight — comparing against cell.date (also local
  // midnight, see buildGrid) so "today" itself never counts as past.
  const todayStart = parseDateKey(todayKey);
  const activeKey = useAgendaAnchor("month", todayKey);
  const activeDate = parseDateKey(activeKey);
  // "" = Todos los profesionales.
  const selectedPractitionerId = practitionerId ?? "";
  // Only meaningful for the "Todos" aggregate view — computeDayOccupancy
  // uses it to treat each practitioner as their own parallel calendar
  // instead of one shared one (see occupancy.ts). Once a
  // specific practitioner is selected, `appointments` is already scoped to
  // just them, so there's nothing to union.
  const allPractitionerIds =
    selectedPractitionerId === "" ? practitioners?.map((p) => p.id) : undefined;

  const grid = buildGrid(year, month);
  const appointmentsByDay = groupByDay(appointments);
  // Backs only the filter's per-profesional dots — everything else in this
  // component keeps using appointmentsByDay above, which is correctly
  // scoped to whatever the current filter is.
  const allAppointmentsByDay = groupByDay(allAppointments);

  const monthLabel = formatMonthLabel(year, month);
  const previousMonthHref = periodHref(
    "month",
    shiftAnchor("month", activeKey, -1),
    practitionerId,
  );
  const nextMonthHref = periodHref(
    "month",
    shiftAnchor("month", activeKey, 1),
    practitionerId,
  );
  const activeDayAppointments = appointmentsByDay.get(activeKey) ?? [];
  const activeDayIsClosed =
    computeDayOccupancy(activeDate, [], schedule) === "closed";

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
      <Card className="lg:col-start-1 lg:row-start-1">
        <CardContent className="px-3">
          <div className="mb-2 flex items-center justify-between">
            <Link
              href={previousMonthHref}
              aria-label="Mes anterior"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <ChevronLeftIcon className="size-4" />
            </Link>
            <span className="text-sm font-medium">{monthLabel}</span>
            <Link
              href={nextMonthHref}
              aria-label="Mes siguiente"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <ChevronRightIcon className="size-4" />
            </Link>
          </div>
          <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((cell) => {
              const key = toDateKey(cell.date);

              // Un día de otro mes no se puede marcar aquí: lleva a ese mes
              // con ese día activo.
              if (!cell.inMonth) {
                return (
                  <Link
                    key={key}
                    href={periodHref("month", key, practitionerId)}
                    className="flex min-h-8 w-full items-center justify-center rounded-md py-1.5 text-sm text-muted-foreground/40 transition-colors hover:bg-muted"
                  >
                    {cell.date.getDate()}
                  </Link>
                );
              }

              const isActive = key === activeKey;
              const isToday = key === todayKey;
              const isPast = cell.date < todayStart;
              // Past days read muted, without occupancy color — a day
              // that's already happened isn't "libre"/"completo" en ningún
              // sentido accionable, así que colorearlo solo añade ruido
              // visual.
              const showOccupancy = !isPast;
              const dayAppointments = appointmentsByDay.get(key) ?? [];
              const occupancy = computeDayOccupancy(
                cell.date,
                dayAppointments,
                schedule,
                allPractitionerIds,
              );
              const dayAppointmentCount = dayAppointments.filter(
                (a) => a.status !== "cancelled",
              ).length;
              const occupancyLabel = OCCUPANCY_LEGEND.find(
                (l) => l.key === occupancy,
              )?.label;
              const countLabel =
                dayAppointmentCount === 0
                  ? "Sin citas"
                  : `${dayAppointmentCount} ${dayAppointmentCount === 1 ? "cita" : "citas"}`;
              const stateLabel = !showOccupancy
                ? undefined
                : occupancy === "closed"
                  ? "La clínica no atiende este día"
                  : occupancyLabel;

              // The whole cell is one button: the day number and, below it,
              // the cita count as plain text. Today's ring is the thin
              // faded one, the active day's the thick solid one (today is
              // also bold, so it still shows when it is the active day).
              return (
                <button
                  key={key}
                  type="button"
                  title={showOccupancy ? occupancyLabel : undefined}
                  aria-label={[
                    formatLongDate(cell.date),
                    stateLabel,
                    countLabel,
                  ]
                    .filter(Boolean)
                    .join(". ")}
                  aria-pressed={isActive}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => selectDay(key)}
                  className={cn(
                    "flex min-h-8 w-full flex-col items-center justify-center rounded-md py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    !showOccupancy && "text-muted-foreground hover:bg-muted",
                    showOccupancy && OCCUPANCY_STYLES[occupancy],
                    isToday && "font-bold",
                    isActive && "ring-2 ring-inset ring-primary",
                    !isActive && isToday && "ring-1 ring-inset ring-primary/60",
                  )}
                >
                  <span>{cell.date.getDate()}</span>
                  {dayAppointmentCount > 0 && (
                    <span className="whitespace-nowrap text-[10px] leading-none">
                      {countLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {OCCUPANCY_LEGEND.map((item) => (
              <span key={item.key} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-full", item.swatch)} />
                {item.label}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <DayAppointmentList
          dateKey={activeKey}
          appointments={activeDayAppointments}
          isClosed={activeDayIsClosed}
          practitioners={practitioners}
          practitionerId={practitionerId}
          canDelete={canDelete}
        />
      </div>

      {/* admin/recepcion only — a profesional has no one else to filter by,
          and is already looking at just their own appointments. Free hours
          are always specific to one profesional (two people's schedules
          don't add up into a single "who's free" answer), so switching this
          navigates to a new filter, keeping the active day. Each
          profesional's dot is that same computeDayOccupancy the grid itself
          uses, just scoped to their own appointments alone, for the active
          day — never "partial", since a single person's agenda is either
          free or full, that state only exists in aggregate. A wrapping row
          under the calendar instead of a column: with many profesionales a
          column would push the day's list down the page. */}
      {practitioners != null && (
        <Card className="h-fit lg:col-start-1 lg:row-start-2">
          <CardContent className="flex flex-wrap gap-1.5 p-3">
            <Link
              href={periodHref("month", activeKey)}
              className={cn(
                "flex min-h-8 items-center rounded-lg border px-3 py-1.5 text-sm transition-colors",
                selectedPractitionerId === ""
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-input bg-background text-muted-foreground hover:bg-muted",
              )}
            >
              Todos los profesionales
            </Link>
            {practitioners.map((p) => {
              const { firstName, lastName } = p;
              const active = selectedPractitionerId === p.id;
              const dotStatus = computeDayOccupancy(
                activeDate,
                (allAppointmentsByDay.get(activeKey) ?? []).filter(
                  (a) => a.practitionerId === p.id,
                ),
                schedule,
              );
              const dot = OCCUPANCY_LEGEND.find((l) => l.key === dotStatus);
              return (
                <Link
                  key={p.id}
                  href={periodHref("month", activeKey, p.id)}
                  className={cn(
                    "flex min-h-8 items-center gap-2 rounded-lg border py-1 pr-3 pl-1.5 text-sm transition-colors",
                    active
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-input bg-background hover:bg-muted",
                  )}
                >
                  <InitialsAvatar
                    firstName={firstName}
                    lastName={lastName}
                    size="sm"
                    variant="doctor"
                  />
                  <span className="truncate">{p.label}</span>
                  <span
                    title={dot?.label}
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      dot?.swatch,
                    )}
                  />
                </Link>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
