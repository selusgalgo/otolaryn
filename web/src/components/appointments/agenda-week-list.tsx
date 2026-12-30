"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { AppointmentLink } from "@/components/appointments/appointment-link";
import { appointmentBlockClass } from "@/components/appointments/appointment-status-badge";
import { ScrollX } from "@/components/ui/scroll-x";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import { groupByClinicDay } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicTimeInputValue } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import { closedDayMessage, practitionerDayHours } from "@/lib/occupancy";
import type { AgendaAppointment, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

// La semana de más de dos profesionales a la vez: una columna por día con las
// citas de todos, por hora. Una columna por profesional y día no cabe en la
// pantalla; para verla por horas se elige a uno.
export function AgendaWeekList({
  days,
  practitionerIds,
  appointments,
  schedule,
  todayKey,
  dayHref,
  onOpen,
}: {
  days: string[];
  practitionerIds: string[];
  appointments: AgendaAppointment[];
  schedule: Schedule;
  todayKey: string;
  dayHref: (dateKey: string) => string;
  onOpen: (id: string) => void;
}) {
  const byDay = groupByClinicDay(
    appointments.filter((a) => a.status !== "cancelled"),
  );
  return (
    <ScrollX label="Semana por días" className="rounded-xl border bg-card">
      <div
        // En el móvil, un día debajo de otro.
        className="grid sm:[grid-template-columns:var(--week-columns)]"
        style={
          {
            "--week-columns": `repeat(${days.length}, minmax(9rem, 1fr))`,
          } as CSSProperties
        }
      >
        {days.map((day) => {
          const date = parseDateKey(day);
          const items = (byDay.get(day) ?? []).sort((a, b) =>
            a.scheduledAt.localeCompare(b.scheduledAt),
          );
          const open = practitionerIds.some(
            (id) => practitionerDayHours(date, schedule, id).open.length > 0,
          );
          const long = date.toLocaleDateString("es-ES", {
            weekday: "long",
            day: "numeric",
            month: "long",
          });
          return (
            <section
              key={day}
              aria-label={long}
              className={cn(
                "border-t first:border-t-0 sm:min-h-80 sm:border-t-0 sm:border-l sm:first:border-l-0",
                !open && "bg-muted/70",
              )}
            >
              <h3
                className={cn(
                  "border-b bg-card px-2 py-2 text-sm font-semibold sm:text-center first-letter:uppercase",
                  day === todayKey && "bg-info-soft text-primary",
                )}
              >
                <Link
                  href={dayHref(day)}
                  aria-current={day === todayKey ? "date" : undefined}
                  className="rounded hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {date.toLocaleDateString("es-ES", {
                    weekday: "short",
                    day: "numeric",
                  })}
                </Link>
                <span className="block text-xs font-normal text-muted-foreground">
                  {items.length === 1 ? "1 cita" : `${items.length} citas`}
                </span>
              </h3>
              {!open && (
                <p className="p-2 text-xs text-muted-foreground">
                  {closedDayMessage(date, schedule, practitionerIds)}
                </p>
              )}
              <ul className="space-y-1 p-1">
                {items.map((a) => {
                  const time = clinicTimeInputValue(a.scheduledAt);
                  const patient = a.patientName ?? "Paciente dado de baja";
                  const practitioner = a.practitionerName
                    ? withHonorific(a.practitionerName, a.practitionerHonorific)
                    : "Sin profesional asignado";
                  return (
                    <li key={a.id}>
                      <AppointmentLink
                        appointmentId={a.id}
                        onOpen={onOpen}
                        aria-label={[
                          time,
                          patient,
                          practitioner,
                          APPOINTMENT_STATUS_LABELS[a.status],
                          a.outOfHoursUrgent
                            ? "Urgencia fuera de horario"
                            : undefined,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        className={cn(
                          "flex min-h-11 flex-col justify-center rounded-md px-2 py-1 text-detail shadow-xs hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          appointmentBlockClass(a.status),
                          a.outOfHoursUrgent && "ring-2 ring-warning-strong",
                        )}
                      >
                        <span className="line-clamp-2 font-medium">
                          <span className="font-semibold">{time}</span>{" "}
                          {patient}
                        </span>
                        <span className="block truncate text-muted-foreground">
                          {practitioner}
                        </span>
                      </AppointmentLink>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </ScrollX>
  );
}
