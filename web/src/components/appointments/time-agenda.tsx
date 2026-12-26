"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import {
  AgendaTimeGrid,
  type GridColumn,
} from "@/components/appointments/agenda-time-grid";
import { AgendaWeekList } from "@/components/appointments/agenda-week-list";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { BookSlotDialog } from "@/components/appointments/book-slot-dialog";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { agendaHref, shiftDays, weekDays } from "@/lib/agenda-period";
import type { AgendaViewer } from "@/lib/appointment-next-step";
import { bookingAt, hasPractitionerChoice, openHourSlots } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { practitionerDayHours } from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, AppointmentType, Schedule } from "@/lib/types";
import { EmptyState } from "@/components/ui/empty-state";

function periodLabel(view: "week" | "day", days: string[]): string {
  const first = parseDateKey(days[0]);
  if (view === "day") {
    const label = first.toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  const last = parseDateKey(days[days.length - 1]);
  const month = (d: Date) => d.toLocaleDateString("es-ES", { month: "long" });
  return first.getMonth() === last.getMonth()
    ? `Del ${first.getDate()} al ${last.getDate()} de ${month(last)} de ${last.getFullYear()}`
    : `Del ${first.getDate()} de ${month(first)} al ${last.getDate()} de ${month(last)} de ${last.getFullYear()}`;
}

// Con más, la semana por horas no cabe en la pantalla: se agrupa por día.
const MAX_WEEK_COLUMNS = 2;

// La Agenda por horas, de un día o de una semana: una columna por cada
// profesional que pasa consulta (también los administradores que la pasan),
// o solo la del filtrado. Al pulsar un hueco se da la cita con el día, la hora
// y el profesional ya puestos; al pulsar una cita se abre su panel.
export function TimeAgenda({
  view,
  activeKey,
  appointments,
  schedule,
  practitioners,
  practitionerId,
  ownLabel,
  todayKey,
  viewer,
  defaultDurationMinutes,
  durationOptions,
  appointmentTypes,
}: {
  view: "week" | "day";
  activeKey: string;
  appointments: Appointment[];
  schedule: Schedule;
  // null: rol profesional, que solo ve su propia agenda.
  practitioners: PractitionerOption[] | null;
  practitionerId?: string;
  // El nombre del profesional que mira su propia agenda.
  ownLabel: string;
  todayKey: string;
  viewer: AgendaViewer;
  // Las de Configuración → Citas.
  defaultDurationMinutes: number;
  durationOptions: number[];
  appointmentTypes: AppointmentType[];
}) {
  const router = useRouter();
  const [slot, setSlot] = useState<{
    agenda: Parameters<typeof bookingAt>[0];
    time: string;
  } | null>(null);
  const booking =
    slot && bookingAt(slot.agenda, slot.time, defaultDurationMinutes);
  const filterId = useId();
  const columns: GridColumn[] = practitioners
    ? practitioners
        .filter((p) => !practitionerId || p.id === practitionerId)
        .map((p) => ({ id: p.id, label: p.label }))
    : [{ label: ownLabel }];
  const shown = practitionerId
    ? appointments.filter((a) => a.practitionerId === practitionerId)
    : appointments;

  // En la semana, los días que nadie atiende nunca y sin citas (el fin de
  // semana, casi siempre) no ocupan sitio. Un festivo o una ausencia no los
  // quitan: se ven, sombreados y con su motivo.
  const weekly = { ...schedule, absences: [] };
  const days =
    view === "day"
      ? [activeKey]
      : weekDays(activeKey).filter(
          (day) =>
            day === activeKey ||
            columns.some(
              (c) =>
                practitionerDayHours(parseDateKey(day), weekly, c.id).open
                  .length > 0,
            ) ||
            shown.some(
              (a) =>
                a.status !== "cancelled" &&
                clinicDateInputValue(a.scheduledAt) === day,
            ),
        );
  const step = view === "day" ? 1 : 7;
  const unit = view === "day" ? "Día" : "Semana";
  const tools: AppointmentTools = {
    viewer,
    todayKey,
    practitioners,
    durationOptions,
    appointmentTypes,
  };
  const { open, panel } = useAppointmentPanel(shown, tools);
  const grouped = view === "week" && columns.length > MAX_WEEK_COLUMNS;
  const dayHref = (day: string) => agendaHref(day, practitionerId, "day");

  function hasFreeSlots() {
    return days.some((dateKey) =>
      columns.some(
        ({ id }) =>
          openHourSlots(
            {
              dateKey,
              schedule,
              appointments: shown.filter(
                (a) =>
                  clinicDateInputValue(a.scheduledAt) === dateKey &&
                  (!id || a.practitionerId === id),
              ),
              practitionerIds: id ? [id] : undefined,
            },
            defaultDurationMinutes,
          ).length > 0,
      ),
    );
  }

  function pickSlot(
    dateKey: string,
    columnId: string | undefined,
    time: string,
  ) {
    setSlot({
      agenda: {
        dateKey,
        schedule,
        appointments: shown.filter(
          (a) =>
            clinicDateInputValue(a.scheduledAt) === dateKey &&
            (!columnId || a.practitionerId === columnId),
        ),
        practitioners: practitioners?.filter((p) => p.id === columnId) ?? null,
      },
      time,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon">
            <Link
              href={agendaHref(
                shiftDays(activeKey, -step),
                practitionerId,
                view,
              )}
              aria-label={`${unit} anterior`}
            >
              <ChevronLeftIcon />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={agendaHref(todayKey, practitionerId, view)}>Hoy</Link>
          </Button>
          <Button asChild variant="outline" size="icon">
            <Link
              href={agendaHref(
                shiftDays(activeKey, step),
                practitionerId,
                view,
              )}
              aria-label={`${unit} siguiente`}
            >
              <ChevronRightIcon />
            </Link>
          </Button>
        </div>
        <h2 className="min-w-0 flex-1 text-base font-semibold">
          {periodLabel(view, days)}
        </h2>
        {practitioners &&
          hasPractitionerChoice(practitioners, practitionerId) && (
            <div className="flex items-center gap-2">
              <label htmlFor={filterId} className="text-sm font-medium">
                Profesional
              </label>
              <NativeSelect
                id={filterId}
                value={practitionerId ?? ""}
                onChange={(e) =>
                  router.push(
                    agendaHref(activeKey, e.target.value || undefined, view),
                  )
                }
                className="w-auto"
              >
                <option value="">Todos</option>
                {practitioners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        <NewAppointmentDialog
          practitioners={practitioners}
          defaultDate={activeKey < todayKey ? todayKey : activeKey}
          onCreated={() => router.refresh()}
        />
      </div>

      {practitioners?.length === 0 ? (
        <EmptyState title="Todavía no hay nadie que pase consulta.">
          Quien administra la clínica lo indica en Usuarios, con «Pasa
          consulta».
        </EmptyState>
      ) : grouped ? (
        <>
          <p className="text-sm text-muted-foreground">
            Las citas de todos, por día. Para ver las horas libres, elige un
            profesional o abre un día.
          </p>
          <AgendaWeekList
            days={days}
            practitionerIds={columns.flatMap((c) => (c.id ? [c.id] : []))}
            appointments={shown}
            schedule={schedule}
            todayKey={todayKey}
            dayHref={dayHref}
            onOpen={open}
          />
        </>
      ) : (
        <>
          {hasFreeSlots() && (
            <p className="text-sm text-muted-foreground">
              Para dar una cita, pulsa una hora libre.
            </p>
          )}
          <AgendaTimeGrid
            days={days}
            columns={columns}
            appointments={shown}
            schedule={schedule}
            todayKey={todayKey}
            dayHref={view === "week" ? dayHref : undefined}
            slotMinutes={defaultDurationMinutes}
            onPickSlot={pickSlot}
            onOpen={open}
          />
        </>
      )}
      {panel}
      {slot && booking && (
        <BookSlotDialog
          booking={booking}
          choices={{
            appointmentTypes,
            durationOptions,
            bookingFor: (minutes, type) =>
              bookingAt(slot.agenda, slot.time, minutes, type),
          }}
          onClose={() => setSlot(null)}
        />
      )}
    </div>
  );
}
