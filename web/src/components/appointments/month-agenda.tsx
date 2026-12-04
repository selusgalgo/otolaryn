"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { AgendaAppointmentTable } from "@/components/appointments/agenda-appointment-table";
import {
  DayFreeSlots,
  type FreeSlot,
} from "@/components/appointments/day-free-slots";
import { DurationPicker } from "@/components/appointments/duration-picker";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { OccupancyCalendar } from "@/components/appointments/occupancy-calendar";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { agendaHref } from "@/lib/agenda-period";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import {
  OCCUPANCY_LEGEND,
  computeDayFreeSlots,
  computeDayOccupancy,
  practitionersFreeAt,
} from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

interface MonthAgendaProps {
  year: number;
  month: number; // 0-indexed, JS Date convention
  // Las citas del mes de todos los profesionales, también con uno filtrado:
  // los puntos de cada uno las necesitan.
  appointments: Appointment[];
  schedule: Schedule;
  // null: rol profesional, que solo ve su propia agenda.
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
  // La configurada en Configuración → Citas.
  defaultDurationMinutes: number;
  todayKey: string;
  canDelete: boolean;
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
// atrás desde una cita y a cambiar de profesional. Cambiarlo no necesita al
// servidor —las citas del mes ya están cargadas—, así que se reescribe con
// history.replaceState, que Next sincroniza con useSearchParams, y todo lo
// que depende del día se vuelve a pintar al instante.
function writeActiveDay(dateKey: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("date", dateKey);
  window.history.replaceState(null, "", url.pathname + url.search);
}

// La Agenda: con quién y cuánto dura (izquierda), qué día (centro) y a qué
// hora (derecha), todo a la vista; debajo, las citas ya guardadas. Al pulsar
// una hora solo queda decir quién es el paciente.
export function MonthAgenda({
  year,
  month,
  appointments: allAppointments,
  schedule,
  practitioners,
  practitionerId,
  defaultDurationMinutes,
  todayKey,
  canDelete,
}: MonthAgendaProps) {
  const activeKey = useAgendaAnchor(todayKey);
  const activeDate = parseDateKey(activeKey);
  const [duration, setDuration] = useState(defaultDurationMinutes);
  const [wholeMonth, setWholeMonth] = useState(false);
  const [booking, setBooking] = useState<{
    dateKey: string;
    slot: FreeSlot;
  } | null>(null);

  const appointments = practitionerId
    ? allAppointments.filter((a) => a.practitionerId === practitionerId)
    : allAppointments;
  const appointmentsByDay = groupByDay(appointments);
  const dayAppointments = appointmentsByDay.get(activeKey) ?? [];
  const allDayAppointments = practitionerId
    ? allAppointments.filter(
        (a) => clinicDateInputValue(a.scheduledAt) === activeKey,
      )
    : dayAppointments;
  // Solo con "Todos": hay varias agendas en paralelo que sumar.
  const rosterIds = practitionerId
    ? undefined
    : practitioners?.map((p) => p.id);

  const isClosed = computeDayOccupancy(activeDate, [], schedule) === "closed";
  const slots: FreeSlot[] =
    rosterIds?.length === 0
      ? []
      : computeDayFreeSlots(
          activeDate,
          dayAppointments,
          schedule,
          duration,
          rosterIds,
        ).map((time) => ({
          time,
          practitionerIds: rosterIds
            ? practitionersFreeAt(time, duration, dayAppointments, rosterIds)
            : null,
        }));
  const emptyMessage = isClosed
    ? "La clínica no atiende este día."
    : activeKey < todayKey
      ? "Este día ya ha pasado."
      : rosterIds?.length === 0
        ? "No hay profesionales a los que dar cita."
        : "No quedan huecos libres este día.";

  // Con quién puede ser la cita a la hora pulsada: el filtrado o, con
  // "Todos", los que están libres. Si solo hay uno, ya está elegido.
  const bookable = booking
    ? practitioners?.filter((p) =>
        booking.slot.practitionerIds
          ? booking.slot.practitionerIds.includes(p.id)
          : p.id === practitionerId,
      )
    : undefined;

  return (
    <div className="space-y-4">
      <Card className="gap-0 divide-y overflow-hidden py-0 lg:grid lg:grid-cols-[250px_minmax(0,1fr)_240px] lg:divide-x lg:divide-y-0">
        <div className="space-y-5 p-4">
          {/* Solo admin/recepción: un profesional no tiene a nadie más por
              quien filtrar. El punto de cada uno dice cómo tiene el día
              activo. */}
          {practitioners != null && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Profesional</h2>
              <div className="max-h-80 space-y-1.5 overflow-y-auto">
                <Link
                  href={agendaHref(activeKey)}
                  aria-current={practitionerId ? undefined : "true"}
                  className={cn(
                    "flex min-h-10 items-center rounded-lg border px-3 text-sm transition-colors",
                    practitionerId
                      ? "border-input bg-background hover:bg-muted"
                      : "border-primary bg-primary/5 text-primary",
                  )}
                >
                  Todos los profesionales
                </Link>
                {practitioners.map((p) => {
                  const selected = practitionerId === p.id;
                  const status = computeDayOccupancy(
                    activeDate,
                    allDayAppointments.filter((a) => a.practitionerId === p.id),
                    schedule,
                  );
                  const dot = OCCUPANCY_LEGEND.find((l) => l.key === status);
                  return (
                    <Link
                      key={p.id}
                      href={agendaHref(activeKey, p.id)}
                      aria-current={selected ? "true" : undefined}
                      className={cn(
                        "flex min-h-10 items-center gap-2 rounded-lg border py-1 pr-3 pl-1.5 text-sm transition-colors",
                        selected
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-input bg-background hover:bg-muted",
                      )}
                    >
                      <InitialsAvatar
                        firstName={p.firstName}
                        lastName={p.lastName}
                        size="sm"
                        variant="doctor"
                      />
                      <span className="min-w-0 flex-1 truncate">{p.label}</span>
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
              </div>
            </section>
          )}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Duración de la cita</h2>
            <DurationPicker value={duration} onChange={setDuration} />
          </section>
        </div>

        <div className="p-4">
          <OccupancyCalendar
            year={year}
            month={month}
            appointmentsByDay={appointmentsByDay}
            schedule={schedule}
            practitionerIds={rosterIds}
            practitionerId={practitionerId}
            todayKey={todayKey}
            activeKey={activeKey}
            onSelectDay={(dateKey) => {
              setWholeMonth(false);
              writeActiveDay(dateKey);
            }}
          />
        </div>

        <div className="p-4">
          <DayFreeSlots
            dateKey={activeKey}
            slots={slots}
            emptyMessage={emptyMessage}
            durationMinutes={duration}
            onPick={(slot) => setBooking({ dateKey: activeKey, slot })}
          />
        </div>
      </Card>

      <AgendaAppointmentTable
        dateKey={activeKey}
        appointments={wholeMonth ? appointments : dayAppointments}
        wholeMonth={wholeMonth}
        onToggleWholeMonth={() => setWholeMonth((current) => !current)}
        practitioners={practitioners}
        practitionerId={practitionerId}
        canDelete={canDelete}
      />

      {booking && (
        <NewAppointmentDialog
          open
          onOpenChange={(open) => {
            if (!open) setBooking(null);
          }}
          hideTrigger
          practitioners={practitioners == null ? null : bookable}
          defaultDate={booking.dateKey}
          defaultTime={booking.slot.time}
          defaultDurationMinutes={duration}
          defaultPractitionerId={
            bookable?.length === 1 ? bookable[0].id : undefined
          }
        />
      )}
    </div>
  );
}
