"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import {
  AgendaTimeGrid,
  type GridColumn,
} from "@/components/appointments/agenda-time-grid";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { agendaHref, shiftDays, weekDays } from "@/lib/agenda-period";
import { hasPractitionerChoice } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import { practitionerDayHours } from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, Schedule } from "@/lib/types";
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

// La Agenda por horas, de un día o de una semana: una columna por cada
// profesional que pasa consulta (también los administradores que la pasan),
// o solo la del filtrado. Para dar una cita, «Nueva cita» o la vista Mes.
export function TimeAgenda({
  view,
  activeKey,
  appointments,
  schedule,
  practitioners,
  practitionerId,
  ownLabel,
  todayKey,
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
}) {
  const router = useRouter();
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
      ) : (
        <AgendaTimeGrid
          days={days}
          columns={columns}
          appointments={shown}
          schedule={schedule}
          todayKey={todayKey}
          dayHref={
            view === "week"
              ? (day) => agendaHref(day, practitionerId, "day")
              : undefined
          }
        />
      )}
    </div>
  );
}
