"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { BookSlotDialog } from "@/components/appointments/book-slot-dialog";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import {
  OccupancyDayButton,
  OccupancyLegend,
} from "@/components/appointments/occupancy-day";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getMonthAppointmentsAction } from "@/lib/actions/appointments";
import { agendaHref } from "@/lib/agenda-period";
import { daySummary, type AgendaViewer } from "@/lib/appointment-next-step";
import { bookingAt, groupByClinicDay, openHourSlots } from "@/lib/booking";
import {
  WEEKDAYS,
  buildGrid,
  formatMonthLabel,
  parseDateKey,
  toDateKey,
} from "@/lib/calendar-grid";
import type { DayCell } from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AgendaAppointment, AppointmentType, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

// Cuántas horas libres se ofrecen; el resto, en la Agenda.
const NEXT_SLOTS = 6;

const monthKey = (year: number, month: number) =>
  toDateKey(new Date(year, month, 1)).slice(0, 7);

const dayName = (dateKey: string) =>
  parseDateKey(dateKey).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

interface HomeAgendaProps {
  initialYear: number;
  initialMonth: number; // 0-indexed, JS Date convention
  initialAppointments: AgendaAppointment[];
  // null: rol profesional, que solo ve su propia agenda.
  practitioners?: PractitionerOption[] | null;
  schedule: Schedule;
  viewer: AgendaViewer;
  // Las de Configuración → Citas.
  defaultDurationMinutes: number;
  durationOptions: number[];
  appointmentTypes: AppointmentType[];
}

// Inicio: primero, quién viene hoy, con un botón por cita; a su lado, el
// calendario del mes y las próximas horas libres. Al marcar otro día, la lista
// es la de ese día. Solo se piden las citas del mes que se ve (ver
// getMonthAppointmentsAction) y se guardan por mes: pasar de mes en el
// calendario no vacía la lista del día marcado. Cada día es el mismo
// OccupancyDayButton del calendario de la Agenda, con la misma leyenda; aquí
// un día pasado no se elige, porque este calendario sirve para dar cita.
export function HomeAgenda({
  initialYear,
  initialMonth,
  initialAppointments,
  practitioners = null,
  schedule,
  viewer,
  defaultDurationMinutes,
  durationOptions,
  appointmentTypes,
}: HomeAgendaProps) {
  // Derived from the clinic's own calendar day, not the viewer's/process's
  // — see clinic-time.ts.
  const todayKey = clinicDateInputValue(new Date().toISOString());
  // Date-only, local midnight — comparing against cell.date (also local
  // midnight, see buildGrid) so "today" itself never counts as past.
  const todayStart = parseDateKey(todayKey);

  const [viewYear, setViewYear] = useState(initialYear);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [months, setMonths] = useState<Record<string, AgendaAppointment[]>>({
    [monthKey(initialYear, initialMonth)]: initialAppointments,
  });
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [slot, setSlot] = useState<{ dateKey: string; time: string } | null>(
    null,
  );
  // El servidor manda el mes otra vez cuando algo cambia fuera de aquí (una
  // cita cerrada desde «Citas sin cerrar»).
  const [received, setReceived] = useState(initialAppointments);
  if (received !== initialAppointments) {
    setReceived(initialAppointments);
    setMonths((all) => ({
      ...all,
      [monthKey(initialYear, initialMonth)]: initialAppointments,
    }));
  }

  async function load(year: number, month: number) {
    try {
      const appointments = await getMonthAppointmentsAction(year, month);
      setMonths((all) => ({ ...all, [monthKey(year, month)]: appointments }));
    } catch {
      toast.error("No se han podido cargar las citas. Vuelve a intentarlo.");
    }
  }

  function goToMonth(year: number, month: number) {
    setViewYear(year);
    setViewMonth(month);
    void load(year, month);
  }

  function shiftMonth(delta: number) {
    const target = new Date(viewYear, viewMonth + delta, 1);
    goToMonth(target.getFullYear(), target.getMonth());
  }

  function selectDay(cell: DayCell) {
    setSelectedKey(toDateKey(cell.date));
    if (!cell.inMonth) {
      goToMonth(cell.date.getFullYear(), cell.date.getMonth());
    }
  }

  const viewKey = monthKey(viewYear, viewMonth);
  const loaded = months[viewKey];
  const dayMonth = months[selectedKey.slice(0, 7)];
  const byDay = groupByClinicDay(loaded ?? []);
  const dayAppointments = (dayMonth ?? []).filter(
    (a) => clinicDateInputValue(a.scheduledAt) === selectedKey,
  );
  const isToday = selectedKey === todayKey;
  const { total, done } = daySummary(dayAppointments);

  // Tras cambiar algo se vuelven a pedir los meses en pantalla: el del día
  // marcado y el del calendario, si es otro.
  function refresh() {
    const [year, month] = selectedKey.split("-").map(Number);
    void load(year, month - 1);
    if (viewKey !== selectedKey.slice(0, 7)) void load(viewYear, viewMonth);
  }

  const tools: AppointmentTools = {
    viewer,
    todayKey,
    practitioners,
    durationOptions,
    appointmentTypes,
    onChanged: refresh,
  };
  const { open, panel } = useAppointmentPanel(dayAppointments, tools);

  // Las próximas horas libres: del día marcado o, si no le quedan, del
  // siguiente que tenga alguna en el mes que se ve.
  const practitionerIds = practitioners?.map((p) => p.id);
  const next = loaded && firstDayWithSlots();
  function firstDayWithSlots() {
    const start = selectedKey.startsWith(viewKey)
      ? selectedKey
      : `${viewKey}-01`;
    const lastDay = new Date(viewYear, viewMonth + 1, 0).getDate();
    for (let day = Number(start.slice(8)); day <= lastDay; day++) {
      const dateKey = `${viewKey}-${String(day).padStart(2, "0")}`;
      if (dateKey < todayKey) continue;
      const times = openHourSlots(
        {
          dateKey,
          appointments: byDay.get(dateKey) ?? [],
          schedule,
          practitionerIds,
        },
        defaultDurationMinutes,
      );
      if (times.length > 0) return { dateKey, times };
    }
    return null;
  }

  const slotAgenda = slot && {
    dateKey: slot.dateKey,
    appointments: (months[slot.dateKey.slice(0, 7)] ?? []).filter(
      (a) => clinicDateInputValue(a.scheduledAt) === slot.dateKey,
    ),
    schedule,
    practitioners,
  };
  const booking =
    slot &&
    slotAgenda &&
    bookingAt(slotAgenda, slot.time, defaultDurationMinutes);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="text-base font-semibold">
              {isToday
                ? "Pacientes de hoy"
                : `Pacientes del ${dayName(selectedKey)}`}
            </h2>
            {total > 0 && (
              <p className="text-sm text-muted-foreground">
                {isToday
                  ? `${done} de ${total} atendidos`
                  : total === 1
                    ? "1 cita"
                    : `${total} citas`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isToday && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelectedKey(todayKey);
                  if (viewKey !== todayKey.slice(0, 7)) {
                    const [year, month] = todayKey.split("-").map(Number);
                    goToMonth(year, month - 1);
                  }
                }}
              >
                Volver a hoy
              </Button>
            )}
            <NewAppointmentDialog
              practitioners={practitioners}
              defaultDate={selectedKey}
              onCreated={refresh}
            />
          </div>
        </div>
        {!dayMonth ? (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Cargando las citas…
          </p>
        ) : dayAppointments.length === 0 ? (
          <EmptyState
            className="p-4"
            title={isToday ? "Hoy no hay citas." : "No hay citas este día."}
          />
        ) : (
          <AppointmentList
            label={`Citas del ${dayName(selectedKey)}`}
            appointments={dayAppointments}
            tools={tools}
            showPractitioner={practitioners != null}
            onOpen={open}
          />
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Card>
          <CardContent className="px-3">
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
                className="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted lg:size-8"
              >
                <ChevronLeftIcon className="size-4" />
              </button>
              <span className="text-sm font-medium">
                {formatMonthLabel(viewYear, viewMonth)}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
                className="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted lg:size-8"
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
              className={cn("grid grid-cols-7 gap-1", !loaded && "opacity-50")}
            >
              {buildGrid(viewYear, viewMonth).map((cell) => {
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
                    appointments={byDay.get(key) ?? []}
                    schedule={schedule}
                    // Sin filtro por profesional: "Todos" para administración y
                    // recepción; un profesional ya recibe solo lo suyo.
                    practitionerIds={practitionerIds}
                    isActive={key === selectedKey}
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

        <Card>
          <CardContent className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">Próximos huecos</h2>
              {next && (
                <p className="text-sm text-muted-foreground first-letter:uppercase">
                  {next.dateKey === todayKey ? "Hoy" : dayName(next.dateKey)}
                </p>
              )}
            </div>
            {next ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {next.times.slice(0, NEXT_SLOTS).map((time) => (
                    <Button
                      key={time}
                      type="button"
                      variant="outline"
                      aria-label={`Dar cita a las ${time}`}
                      onClick={() => setSlot({ dateKey: next.dateKey, time })}
                      className="h-11 tabular-nums lg:h-9"
                    >
                      {time}
                    </Button>
                  ))}
                </div>
                <Link
                  href={agendaHref(next.dateKey, undefined, "day")}
                  className="text-sm font-medium underline"
                >
                  Ver el día en la Agenda
                </Link>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {loaded
                  ? "No quedan huecos este mes. Mira el siguiente en el calendario."
                  : "Buscando huecos…"}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {panel}
      {slotAgenda && booking && (
        <BookSlotDialog
          booking={booking}
          choices={{
            appointmentTypes,
            durationOptions,
            bookingFor: (minutes, type) =>
              bookingAt(slotAgenda, booking.time, minutes, type),
          }}
          onClose={() => setSlot(null)}
          onCreated={refresh}
        />
      )}
    </div>
  );
}
