"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AppointmentStatusActions } from "@/components/appointments/appointment-status-actions";
import { AppointmentStatusBadge } from "@/components/appointments/appointment-status-badge";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import {
  OccupancyDayButton,
  OccupancyLegend,
} from "@/components/appointments/occupancy-day";
import { StartConsultationButton } from "@/components/appointments/start-consultation-button";
import { withHonorific } from "@/lib/doctor-name";
import { canStartConsultation } from "@/lib/start-consultation";
import { getMonthAppointmentsAction } from "@/lib/actions/appointments";
import type { CalendarAppointment } from "@/lib/actions/appointments";
import {
  WEEKDAYS,
  buildGrid,
  formatMonthLabel,
  parseDateKey,
  toDateKey,
} from "@/lib/calendar-grid";
import type { DayCell } from "@/lib/calendar-grid";
import {
  clinicDateInputValue,
  clinicMinutesOfDay,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AppointmentStatus, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";

function formatTime(iso: string): string {
  return formatInClinicTimeZone(iso, { hour: "2-digit", minute: "2-digit" });
}

// Common Spain convention, not tied to the clinic's actual tramos (those
// can be any two times, or more than two) — good enough to split the day's
// list into "Mañana"/"Tarde" without needing per-day schedule lookups here.
const AFTERNOON_START_HOUR = 14;

function AppointmentRow({
  appointment,
  canStart,
  onStatusChange,
}: {
  appointment: CalendarAppointment;
  // «Iniciar consulta» (profesionales y administradores).
  canStart: boolean;
  onStatusChange: (status: AppointmentStatus) => void;
}) {
  return (
    // Toda la fila abre la cita, salvo el nombre, que lleva a la ficha del
    // paciente, e «Iniciar consulta». Dos enlaces anidados no son HTML válido,
    // así que el de la cita cubre la fila con un pseudo-elemento y lo demás va
    // por encima (z-10).
    <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-3 text-sm hover:bg-muted/50">
      {/* Anchura mínima: si no, en el móvil un botón corto («Ver consulta»)
          cabe en la misma línea y estruja el nombre hasta pisarlo con la hora;
          con ella, la hora y el botón bajan a la línea siguiente. */}
      <div className="min-w-40 flex-1 space-y-1">
        <Link
          href={`/patients/${appointment.patientId}`}
          className="relative z-10 font-medium hover:underline"
        >
          {appointment.patientName}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          <span>
            {appointment.practitionerName
              ? withHonorific(
                  appointment.practitionerName,
                  appointment.practitionerHonorific,
                )
              : "Sin profesional asignado"}
          </span>
          {appointment.notes?.trim() && (
            <>
              {" · "}
              <span title={appointment.notes.trim()}>
                Motivo: {appointment.notes.trim()}
              </span>
            </>
          )}
        </p>
      </div>
      <Link
        href={`/appointments/${appointment.id}`}
        aria-label={`Ver la cita de ${appointment.patientName}`}
        className="flex shrink-0 items-center gap-2 after:absolute after:inset-0"
      >
        <span className="text-xs text-muted-foreground">
          {formatTime(appointment.scheduledAt)}
        </span>
        <AppointmentStatusBadge status={appointment.status} />
      </Link>
      {canStart && canStartConsultation(appointment) && (
        <StartConsultationButton
          appointmentId={appointment.id}
          consultationStatus={appointment.consultationStatus}
          className="relative z-10"
        />
      )}
      <AppointmentStatusActions
        appointmentId={appointment.id}
        status={appointment.status}
        patientName={appointment.patientName}
        onChanged={onStatusChange}
        className="relative z-10 basis-full"
      />
    </div>
  );
}

interface AgendaCalendarProps {
  initialYear: number;
  initialMonth: number; // 0-indexed, JS Date convention
  initialAppointments: CalendarAppointment[];
  practitioners?: PractitionerOption[] | null;
  schedule: Schedule;
  // Profesionales y administradores: «Iniciar consulta» en cada cita.
  canStartConsultation?: boolean;
}

// Escritorio's agenda widget: a navigable mini-calendar next to a
// "Programado para <día>" list for whichever day is selected. Only the
// visible month's appointments are ever fetched — see
// getMonthAppointmentsAction — so switching months is one round trip, not a
// full page reload. Each day is the same OccupancyDayButton as Agenda's
// OccupancyCalendar, with the same legend (see occupancy-day.tsx), so both
// calendars say the same thing about the same day. Past days are additionally
// disabled here (not just muted): this widget's whole purpose is picking a
// day to book, and a day that's already gone isn't a valid pick — Agenda's
// calendar keeps past days clickable instead, since it's used to browse
// history too.
export function AgendaCalendar({
  initialYear,
  initialMonth,
  initialAppointments,
  practitioners,
  schedule,
  canStartConsultation: canStart = false,
}: AgendaCalendarProps) {
  // Derived from the clinic's own calendar day, not the viewer's/process's
  // — see clinic-time.ts.
  const todayKey = clinicDateInputValue(new Date().toISOString());
  // Date-only, local midnight — comparing against cell.date (also local
  // midnight, see buildGrid) so "today" itself never counts as past.
  const todayStart = parseDateKey(todayKey);

  const [viewYear, setViewYear] = useState(initialYear);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [appointments, setAppointments] = useState(initialAppointments);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [loading, setLoading] = useState(false);

  async function goToMonth(year: number, month: number) {
    setViewYear(year);
    setViewMonth(month);
    setLoading(true);
    try {
      setAppointments(await getMonthAppointmentsAction(year, month));
    } finally {
      setLoading(false);
    }
  }

  function setStatus(id: string, status: AppointmentStatus) {
    setAppointments((list) =>
      list.map((a) => (a.id === id ? { ...a, status } : a)),
    );
  }

  function shiftMonth(delta: number) {
    let month = viewMonth + delta;
    let year = viewYear;
    if (month < 0) {
      month = 11;
      year -= 1;
    } else if (month > 11) {
      month = 0;
      year += 1;
    }
    void goToMonth(year, month);
  }

  function selectDay(cell: DayCell) {
    setSelectedDateKey(toDateKey(cell.date));
    if (!cell.inMonth) {
      void goToMonth(cell.date.getFullYear(), cell.date.getMonth());
    }
  }

  const grid = buildGrid(viewYear, viewMonth);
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
  const dayAppointments = appointments
    .filter((a) => clinicDateInputValue(a.scheduledAt) === selectedDateKey)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const morningAppointments = dayAppointments.filter(
    (a) => clinicMinutesOfDay(a.scheduledAt) < AFTERNOON_START_HOUR * 60,
  );
  const afternoonAppointments = dayAppointments.filter(
    (a) => clinicMinutesOfDay(a.scheduledAt) >= AFTERNOON_START_HOUR * 60,
  );

  const monthLabel = formatMonthLabel(viewYear, viewMonth);
  const agendaLabel =
    selectedDateKey === todayKey
      ? "Programado para hoy"
      : `Programado para el ${parseDateKey(selectedDateKey).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}`;

  return (
    <div className="grid gap-4 md:grid-cols-12">
      <Card className="md:col-span-5">
        <CardContent className="px-3">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Mes anterior"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <ChevronLeftIcon className="size-4" />
            </button>
            <span className="text-sm font-medium">{monthLabel}</span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Mes siguiente"
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div
            className={cn("grid grid-cols-7 gap-1", loading && "opacity-50")}
          >
            {grid.map((cell) => {
              const key = toDateKey(cell.date);
              const isPast = cell.date < todayStart;
              if (!cell.inMonth) {
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isPast}
                    onClick={() => selectDay(cell)}
                    className="flex h-10 items-center justify-center rounded-lg text-sm text-muted-foreground/40 transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  >
                    {cell.date.getDate()}
                  </button>
                );
              }
              return (
                <OccupancyDayButton
                  key={key}
                  date={cell.date}
                  appointments={appointmentsByDay.get(key) ?? []}
                  schedule={schedule}
                  // Sin filtro por profesional: "Todos" para administración y
                  // recepción; un profesional ya recibe solo lo suyo.
                  practitionerIds={practitioners?.map((p) => p.id)}
                  isActive={key === selectedDateKey}
                  isToday={key === todayKey}
                  isPast={isPast}
                  // Este calendario sirve para dar cita: un día pasado no se
                  // elige (la Agenda sí los deja ver).
                  disabled={isPast}
                  onClick={() => selectDay(cell)}
                  className="h-10"
                />
              );
            })}
          </div>
          <OccupancyLegend />
        </CardContent>
      </Card>

      <Card className="md:col-span-7">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">{agendaLabel}</CardTitle>
          <NewAppointmentDialog
            practitioners={practitioners}
            defaultDate={selectedDateKey}
            onCreated={() => void goToMonth(viewYear, viewMonth)}
          />
        </CardHeader>
        <CardContent className="space-y-4">
          {dayAppointments.length === 0 ? (
            <EmptyState title="Sin citas para este día." />
          ) : (
            <>
              {morningAppointments.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Mañana
                  </p>
                  <div className="space-y-2">
                    {morningAppointments.map((appointment) => (
                      <AppointmentRow
                        key={appointment.id}
                        appointment={appointment}
                        canStart={canStart}
                        onStatusChange={(status) =>
                          setStatus(appointment.id, status)
                        }
                      />
                    ))}
                  </div>
                </div>
              )}
              {afternoonAppointments.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Tarde
                  </p>
                  <div className="space-y-2">
                    {afternoonAppointments.map((appointment) => (
                      <AppointmentRow
                        key={appointment.id}
                        appointment={appointment}
                        canStart={canStart}
                        onStatusChange={(status) =>
                          setStatus(appointment.id, status)
                        }
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
