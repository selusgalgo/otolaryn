"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { AppointmentLink } from "@/components/appointments/appointment-link";
import { FreeSlotButtons } from "@/components/appointments/free-slot-buttons";
import { useNowMinutes } from "@/components/appointments/use-now-minutes";
import { appointmentBlockClass } from "@/components/appointments/appointment-status-badge";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import { openHourSlots } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import {
  clinicDateInputValue,
  clinicMinutesOfDay,
  clinicTimeInputValue,
} from "@/lib/clinic-time";
import {
  closedDayMessage,
  practitionerDayHours,
  type MinuteRange,
} from "@/lib/occupancy";
import { ScrollX } from "@/components/ui/scroll-x";
import type { AgendaAppointment, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

// Una columna por cada profesional que pasa consulta. Sin id: el propio
// profesional, cuyo `schedule` ya es el suyo.
export interface GridColumn {
  id?: string;
  label: string;
}

// Alto de una hora, en píxeles: en media hora caben dos líneas de 13px.
const HOUR_HEIGHT = 72;
const OTHERS_ID = "__otros";

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

// Los tramos de [start, end) que no están en `open`.
function closedRanges(
  open: MinuteRange[],
  start: number,
  end: number,
): MinuteRange[] {
  const sorted = [...open].sort((a, b) => a.start - b.start);
  const closed: MinuteRange[] = [];
  let cursor = start;
  for (const range of sorted) {
    if (range.start > cursor) {
      closed.push({ start: cursor, end: Math.min(range.start, end) });
    }
    cursor = Math.max(cursor, range.end);
  }
  if (cursor < end) closed.push({ start: cursor, end });
  return closed.filter((r) => r.end > r.start);
}

const citasLabel = (count: number) =>
  count === 1 ? "1 cita" : `${count} citas`;

// La Agenda por horas: los días en vertical, uno o los siete de la semana,
// cada uno con una columna por profesional. Lo que queda fuera del horario
// de cada uno (o es festivo, o está ausente) sale sombreado. Cada cita abre su
// panel y cada hueco libre, la nueva cita. Las canceladas no se dibujan: dejan libre su hueco.
export function AgendaTimeGrid({
  days,
  columns: baseColumns,
  appointments: allAppointments,
  schedule,
  todayKey,
  dayHref,
  slotMinutes = 30,
  onPickSlot,
  onOpen,
}: {
  days: string[];
  columns: GridColumn[];
  appointments: AgendaAppointment[];
  schedule: Schedule;
  todayKey: string;
  // A dónde lleva la cabecera de un día en la vista de semana.
  dayHref?: (dateKey: string) => string;
  // Lo que dura una cita nueva: de ahí salen los huecos libres.
  slotMinutes?: number;
  // Al pulsar un hueco. Sin él, los huecos no se ofrecen.
  onPickSlot?: (
    dateKey: string,
    columnId: string | undefined,
    time: string,
  ) => void;
  // Abrir una cita en su panel.
  onOpen?: (id: string) => void;
}) {
  const now = useNowMinutes();
  // En la semana las columnas son estrechas: en el bloque va solo el nombre
  // (la hora ya la da la altura a la que está, y sigue en el título y en lo
  // que lee el lector de pantalla). Con «10:00 Ca…» no se sabía de quién era.
  const nameOnly = days.length > 1;
  const appointments = allAppointments.filter((a) => a.status !== "cancelled");
  const knownIds = new Set(baseColumns.map((c) => c.id));
  const byColumns = baseColumns.some((c) => c.id);
  // Citas de alguien que ya no pasa consulta: en una columna aparte, para que
  // no desaparezcan.
  const columns =
    byColumns && appointments.some((a) => !knownIds.has(a.practitionerId ?? ""))
      ? [...baseColumns, { id: OTHERS_ID, label: "Otros" }]
      : baseColumns;
  const columnOf = (a: AgendaAppointment) =>
    !byColumns
      ? undefined
      : knownIds.has(a.practitionerId ?? "")
        ? (a.practitionerId ?? undefined)
        : OTHERS_ID;

  const hours = (dateKey: string, column: GridColumn) =>
    column.id === OTHERS_ID
      ? { open: [], absent: [] }
      : practitionerDayHours(parseDateKey(dateKey), schedule, column.id);

  // De la primera hora en que alguien atiende (o hay una cita) a la última.
  let start = 24 * 60;
  let end = 0;
  for (const day of days) {
    for (const column of columns) {
      for (const range of hours(day, column).open) {
        start = Math.min(start, range.start);
        end = Math.max(end, range.end);
      }
    }
  }
  for (const a of appointments) {
    if (!days.includes(clinicDateInputValue(a.scheduledAt))) continue;
    const from = clinicMinutesOfDay(a.scheduledAt);
    start = Math.min(start, from);
    end = Math.max(end, from + a.durationMinutes);
  }
  if (start >= end) {
    start = 8 * 60;
    end = 20 * 60;
  }
  start = Math.floor(start / 60) * 60;
  end = Math.min(24 * 60, Math.ceil(end / 60) * 60);
  const height = ((end - start) / 60) * HOUR_HEIGHT;
  const y = (minutes: number) => ((minutes - start) / 60) * HOUR_HEIGHT;
  const hourMarks = Array.from(
    { length: (end - start) / 60 },
    (_, i) => start + i * 60,
  );

  const week = days.length > 1;
  const showColumnHeaders = columns.length > 1 || !week;
  // La semana de dos profesionales (diez columnas) cabe entera en un portátil.
  // Con más, se desplaza.
  const minWidth = week ? "5.5rem" : "10rem";
  const dayLabel = (dateKey: string, style: "short" | "long") =>
    parseDateKey(dateKey).toLocaleDateString("es-ES", {
      weekday: style,
      day: "numeric",
      ...(style === "long" ? { month: "long" } : {}),
    });

  return (
    <ScrollX
      label={week ? "Semana por horas" : "Día por horas"}
      className="rounded-xl border bg-card"
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `3.5rem repeat(${days.length * columns.length}, minmax(${minWidth}, 1fr))`,
        }}
      >
        {week && (
          <>
            <div className="sticky left-0 z-20 border-b bg-card" />
            {days.map((day) => (
              <div
                key={day}
                style={{ gridColumn: `span ${columns.length}` }}
                className={cn(
                  "border-b border-l px-2 py-2 text-center text-sm font-semibold first-letter:uppercase",
                  day === todayKey && "bg-primary/5 text-primary",
                )}
              >
                {dayHref ? (
                  <Link
                    href={dayHref(day)}
                    className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-current={day === todayKey ? "date" : undefined}
                  >
                    {dayLabel(day, "short")}
                  </Link>
                ) : (
                  dayLabel(day, "short")
                )}
              </div>
            ))}
          </>
        )}
        {showColumnHeaders && (
          <>
            <div className="sticky left-0 z-20 border-b bg-card" />
            {days.flatMap((day) =>
              columns.map((column) => (
                <div
                  key={`${day}-${column.id ?? "yo"}`}
                  className={cn(
                    "border-b border-l p-2 text-center text-xs leading-4 font-medium text-muted-foreground",
                    week && "line-clamp-2",
                  )}
                  title={column.label}
                >
                  {column.label}
                  {!week && (
                    <span className="block font-normal">
                      {citasLabel(
                        appointments.filter(
                          (a) =>
                            clinicDateInputValue(a.scheduledAt) === day &&
                            columnOf(a) === column.id,
                        ).length,
                      )}
                    </span>
                  )}
                </div>
              )),
            )}
          </>
        )}

        <div
          className="sticky left-0 z-10 bg-card"
          style={{ height }}
          aria-hidden
        >
          {hourMarks.map((minutes) => (
            <span
              key={minutes}
              className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground first:translate-y-0"
              style={{ top: y(minutes) }}
            >
              {hhmm(minutes)}
            </span>
          ))}
        </div>

        {days.flatMap((day) =>
          columns.map((column) => {
            const { open } = hours(day, column);
            const closed = closedRanges(open, start, end);
            const items = appointments
              .filter(
                (a) =>
                  clinicDateInputValue(a.scheduledAt) === day &&
                  columnOf(a) === column.id,
              )
              .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
            const free =
              onPickSlot && column.id !== OTHERS_ID
                ? openHourSlots(
                    {
                      dateKey: day,
                      appointments: items,
                      schedule,
                      practitionerIds: column.id ? [column.id] : undefined,
                    },
                    slotMinutes,
                  )
                : [];
            const closedAllDay = open.length === 0 && column.id !== OTHERS_ID;
            return (
              <section
                key={`${day}-${column.id ?? "yo"}`}
                aria-label={`${column.label}, ${dayLabel(day, "long")}`}
                className="relative border-l hour-lines"
                // La rejilla se dibuja en la hoja de estilos (hour-lines);
                // aquí solo se le dice cuánto mide una hora.
                style={
                  {
                    height,
                    "--hour-height": `${HOUR_HEIGHT}px`,
                  } as CSSProperties
                }
              >
                {closed.map((range) => (
                  <div
                    key={range.start}
                    aria-hidden
                    className="absolute inset-x-0 bg-muted/70"
                    style={{
                      top: y(range.start),
                      height: y(range.end) - y(range.start),
                    }}
                  />
                ))}
                {closedAllDay && (
                  <p className="relative px-2 pt-2 text-xs text-muted-foreground">
                    {closedDayMessage(
                      parseDateKey(day),
                      schedule,
                      column.id ? [column.id] : undefined,
                    )}
                  </p>
                )}
                {onPickSlot && (
                  <FreeSlotButtons
                    label={`Huecos libres de ${column.label}, ${dayLabel(day, "long")}`}
                    times={free}
                    top={(time) => y(minutesOf(time))}
                    height={(slotMinutes / 60) * HOUR_HEIGHT - 2}
                    onPick={(time) => onPickSlot(day, column.id, time)}
                  />
                )}
                {day === todayKey &&
                  now !== null &&
                  now >= start &&
                  now <= end && (
                    <div
                      aria-hidden
                      data-now
                      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive"
                      style={{ top: y(now) }}
                    />
                  )}
                <ul>
                  {items.map((a) => {
                    const from = clinicMinutesOfDay(a.scheduledAt);
                    const time = clinicTimeInputValue(a.scheduledAt);
                    const until = hhmm(from + a.durationMinutes);
                    const blockHeight = Math.max(
                      (a.durationMinutes / 60) * HOUR_HEIGHT,
                      20,
                    );
                    const patient = a.patientName ?? "Paciente dado de baja";
                    const detail = a.appointmentTypeName ?? a.notes;
                    const summary = [
                      `${time}–${until}`,
                      patient,
                      APPOINTMENT_STATUS_LABELS[a.status],
                      a.appointmentTypeName,
                      a.outOfHoursUrgent
                        ? "Urgencia fuera de horario"
                        : undefined,
                    ]
                      .filter(Boolean)
                      .join(", ");
                    return (
                      <li
                        key={a.id}
                        className="absolute inset-x-1"
                        style={{ top: y(from), height: blockHeight }}
                      >
                        <AppointmentLink
                          appointmentId={a.id}
                          onOpen={onOpen}
                          aria-label={summary}
                          title={summary}
                          className={cn(
                            "flex h-full flex-col overflow-hidden rounded-md px-2 text-detail leading-tight shadow-xs hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            // En media hora caben justo dos líneas, sin margen.
                            blockHeight >= 40 ? "py-1" : "justify-center",
                            appointmentBlockClass(a.status),
                            a.outOfHoursUrgent && "ring-2 ring-warning-strong",
                          )}
                        >
                          <span
                            className={cn(
                              "shrink-0 font-medium",
                              blockHeight >= 32
                                ? "line-clamp-2"
                                : // Una sola línea: que se vea lo que quepa del
                                  // nombre, no solo la hora.
                                  "truncate",
                            )}
                          >
                            {!nameOnly && (
                              <>
                                <span className="font-semibold">
                                  {time}
                                </span>{" "}
                              </>
                            )}
                            {patient}
                          </span>
                          {detail && blockHeight >= 40 && (
                            <span className="block truncate">{detail}</span>
                          )}
                        </AppointmentLink>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          }),
        )}
      </div>
    </ScrollX>
  );
}
