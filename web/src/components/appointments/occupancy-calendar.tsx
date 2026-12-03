"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Card, CardContent } from "@/components/ui/card";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import type { CalendarAppointment } from "@/lib/actions/appointments";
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
import type { Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

interface OccupancyCalendarProps {
  year: number;
  month: number; // 0-indexed, JS Date convention
  appointments: CalendarAppointment[];
  // Always every profesional's appointments for the month, regardless of
  // practitionerId below — `appointments` itself is server-scoped to
  // whichever profesional is currently selected (or everyone, under
  // "Todos"), which is exactly right for the calendar's own day coloring
  // but wrong for the per-profesional dots in the side panel: those need
  // to judge each profesional on their own appointments even while the
  // main view is filtered down to just one other person.
  allAppointments: CalendarAppointment[];
  schedule: Schedule;
  selectedDateKey?: string;
  practitioners?: PractitionerOption[] | null;
  // Current filter, mirrored from the URL (see appointments/page.tsx) — the
  // calendar itself *is* the filter: switching month or clicking a day
  // navigates to a new from/to instead of only redrawing this component.
  from: string;
  to?: string;
  practitionerId?: string;
}

function formatLongDate(date: Date): string {
  return date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// Agenda's calendar: same navigable month grid as Escritorio's
// AgendaCalendar, but each day is colored by how full it is (against the
// clinic's configured hours) instead of showing a dot, and it doubles as
// the appointments list's own filter. Today or a future in-month day opens
// "Nueva cita" with that day on click (the form lists the day's free hours
// itself); a "N citas" link inside the cell reaches the day's appointments.
// A closed day opens nothing, and a past or adjacent-month day has nothing
// to book, so it's a plain link to its appointments.
export function OccupancyCalendar({
  year,
  month,
  appointments,
  allAppointments,
  schedule,
  selectedDateKey,
  practitioners,
  from,
  to,
  practitionerId,
}: OccupancyCalendarProps) {
  // Derived from the clinic's own calendar day, not the viewer's/process's
  // — see clinic-time.ts. This can render server-side during SSR on a
  // server in UTC, where reading the date directly off `new Date()` would be wrong
  // right around midnight Madrid time.
  const todayKey = clinicDateInputValue(new Date().toISOString());
  // Date-only, local midnight — comparing against cell.date (also local
  // midnight, see buildGrid) so "today" itself never counts as past.
  const todayStart = parseDateKey(todayKey);
  // "" = Todos los profesionales.
  const selectedPractitionerId = practitionerId ?? "";
  // Only meaningful for the "Todos" aggregate view — computeDayOccupancy
  // uses it to treat each practitioner as their own parallel calendar
  // instead of one shared one (see occupancy.ts). Once a
  // specific practitioner is selected, `appointments` is already scoped to
  // just them server-side, so there's nothing to union.
  const allPractitionerIds =
    selectedPractitionerId === "" ? practitioners?.map((p) => p.id) : undefined;
  // The day whose "Nueva cita" dialog is open, if any.
  const [bookingDate, setBookingDate] = useState<string | null>(null);

  function dayHref(dayKey: string): string {
    const qs = new URLSearchParams();
    qs.set("from", dayKey);
    qs.set("to", dayKey);
    if (selectedPractitionerId)
      qs.set("practitionerId", selectedPractitionerId);
    return `/appointments?${qs.toString()}`;
  }

  function practitionerHref(id: string): string {
    const qs = new URLSearchParams();
    qs.set("from", from);
    if (to) qs.set("to", to);
    if (id) qs.set("practitionerId", id);
    return `/appointments?${qs.toString()}`;
  }

  function monthHref(delta: number): string {
    let m = month + delta;
    let y = year;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    const qs = new URLSearchParams();
    qs.set("from", toDateKey(new Date(y, m, 1)));
    qs.set("to", toDateKey(new Date(y, m + 1, 0)));
    if (selectedPractitionerId)
      qs.set("practitionerId", selectedPractitionerId);
    return `/appointments?${qs.toString()}`;
  }

  const grid = buildGrid(year, month);
  const appointmentsByDay = new Map<string, CalendarAppointment[]>();
  for (const appointment of appointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = appointmentsByDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      appointmentsByDay.set(key, [appointment]);
    }
  }

  // Backs only the side panel's per-profesional dots — everything else in
  // this component keeps using appointmentsByDay above, which is correctly
  // scoped to whatever the current filter is.
  const allAppointmentsByDay = new Map<string, CalendarAppointment[]>();
  for (const appointment of allAppointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = allAppointmentsByDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      allAppointmentsByDay.set(key, [appointment]);
    }
  }

  const monthLabel = formatMonthLabel(year, month);

  // Which day each profesional's own dot (in the side panel below) reflects
  // — whatever single day the page is already filtered to, else today. Falls
  // back to "free" for a day outside the currently displayed month
  // (appointmentsByDay simply has nothing for it), which only matters in the
  // rare case of a cross-month selectedDateKey.
  const activeDayKey = selectedDateKey ?? todayKey;
  const activeDate = parseDateKey(activeDayKey);

  return (
    <div className="grid gap-3 md:grid-cols-[1fr_320px]">
      <Card>
        <CardContent className="px-3">
          <div className="mb-2 flex items-center justify-between">
            <Link
              href={monthHref(-1)}
              aria-label="Mes anterior"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <ChevronLeftIcon className="size-4" />
            </Link>
            <span className="text-sm font-medium">{monthLabel}</span>
            <Link
              href={monthHref(1)}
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
              const isSelected = key === selectedDateKey;
              const isToday = key === todayKey;
              const isPast = cell.date < todayStart;
              // Past days read the same as adjacent-month days (muted, no
              // occupancy color) — a day that's already happened isn't
              // "libre"/"completo" en ningún sentido accionable, así que
              // colorearlo solo añade ruido visual.
              const showOccupancy = cell.inMonth && !isPast;
              const occupancy = computeDayOccupancy(
                cell.date,
                appointmentsByDay.get(key) ?? [],
                schedule,
                allPractitionerIds,
              );
              const toneClassName = cn(
                !showOccupancy && "text-muted-foreground/40",
                showOccupancy && OCCUPANCY_STYLES[occupancy],
                isSelected && "ring-2 ring-inset ring-primary",
                !isSelected && isToday && "ring-1 ring-inset ring-primary/60",
              );

              // Nothing to book on a day that's already gone or outside the
              // visible month — a click-to-filter link to its appointments.
              if (!showOccupancy) {
                return (
                  <Link
                    key={key}
                    href={dayHref(key)}
                    className={cn(
                      "flex w-full justify-center rounded-md py-1.5 text-sm transition-colors",
                      toneClassName,
                    )}
                  >
                    {cell.date.getDate()}
                  </Link>
                );
              }

              const dayAppointmentCount = (
                appointmentsByDay.get(key) ?? []
              ).filter((a) => a.status !== "cancelled").length;
              const isClosed = occupancy === "closed";
              const occupancyLabel = OCCUPANCY_LEGEND.find(
                (l) => l.key === occupancy,
              )?.label;
              const fullDate = formatLongDate(cell.date);

              // The cell is a wrapper (it carries the color) with the day
              // button and the "N citas" link as siblings: a link can't live
              // inside a button, and pressing it must not open the form.
              return (
                <div
                  key={key}
                  className={cn(
                    "flex flex-col rounded-md transition-colors",
                    toneClassName,
                  )}
                >
                  <button
                    type="button"
                    title={occupancyLabel}
                    aria-label={
                      isClosed
                        ? `${fullDate}. La clínica no atiende este día.`
                        : `Nueva cita el ${fullDate}. ${occupancyLabel}.`
                    }
                    aria-disabled={isClosed || undefined}
                    onClick={isClosed ? undefined : () => setBookingDate(key)}
                    className={cn(
                      "flex w-full flex-1 justify-center rounded-md py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      isClosed && "cursor-default",
                    )}
                  >
                    {cell.date.getDate()}
                  </button>
                  {dayAppointmentCount > 0 && (
                    <Link
                      href={dayHref(key)}
                      className="block whitespace-nowrap rounded-md pb-1 text-center text-[10px] leading-none underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      {dayAppointmentCount}{" "}
                      {dayAppointmentCount === 1 ? "cita" : "citas"}
                    </Link>
                  )}
                </div>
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

        <NewAppointmentDialog
          practitioners={practitioners}
          defaultDate={bookingDate ?? undefined}
          listDayFreeSlots
          // Only when a specific profesional is the active filter — under
          // "Todos" the day isn't free for any one profesional in
          // particular, so there's no honest default to pre-fill and
          // admin/recepcion still choose.
          defaultPractitionerId={selectedPractitionerId || undefined}
          open={bookingDate !== null}
          onOpenChange={(next) => {
            if (!next) setBookingDate(null);
          }}
          hideTrigger
        />
      </Card>

      {/* admin/recepcion only — a profesional has no one else to filter by,
          and is already looking at just their own appointments. Free hours
          are always specific to one profesional (two people's schedules
          don't add up into a single "who's free" answer), so switching this
          navigates to a new filter — re-fetching the calendar AND the
          appointments list below, both driven by the same URL. A side
          column next to the calendar (Booksy's layout) instead of a row of
          chips above it — each profesional's dot is that same
          computeDayOccupancy the grid itself uses, just scoped to their own
          appointments alone, for whichever day is "active" right now (see
          activeDayKey above) — never "partial", since a single person's
          agenda is either free or full, that state only exists in
          aggregate. */}
      {practitioners != null && (
        <Card className="h-fit">
          <CardContent className="space-y-1.5 p-3">
            <Link
              href={practitionerHref("")}
              className={cn(
                "block rounded-lg border px-3 py-2 text-sm transition-colors",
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
                (allAppointmentsByDay.get(activeDayKey) ?? []).filter(
                  (a) => a.practitionerId === p.id,
                ),
                schedule,
              );
              return (
                <Link
                  key={p.id}
                  href={practitionerHref(p.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border py-1.5 pr-3 pl-1.5 text-sm transition-colors",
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
                  <span className="flex-1 truncate">{p.label}</span>
                  <span
                    title={
                      OCCUPANCY_LEGEND.find((l) => l.key === dotStatus)?.label
                    }
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      OCCUPANCY_LEGEND.find((l) => l.key === dotStatus)?.swatch,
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
