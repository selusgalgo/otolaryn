"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { AgendaAppointmentList } from "@/components/appointments/agenda-appointment-list";
import { useAppointmentPanel } from "@/components/appointments/appointment-panel";
import type { AppointmentTools } from "@/components/appointments/appointment-row-actions";
import { BookSlotDialog } from "@/components/appointments/book-slot-dialog";
import { SlotPicker } from "@/components/appointments/slot-picker";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { agendaHref } from "@/lib/agenda-period";
import type { AgendaViewer } from "@/lib/appointment-next-step";
import type { Booking } from "@/lib/booking";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, AppointmentType, Schedule } from "@/lib/types";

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
  // Las de Configuración → Citas.
  defaultDurationMinutes: number;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
  todayKey: string;
  viewer: AgendaViewer;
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

// La Agenda: con quién, qué día y a qué hora (SlotPicker) y, debajo, las
// citas ya guardadas. Al pulsar una hora solo queda decir quién es el
// paciente.
export function MonthAgenda({
  year,
  month,
  appointments: allAppointments,
  schedule,
  practitioners,
  practitionerId,
  defaultDurationMinutes,
  durationOptions,
  appointmentTypes = [],
  todayKey,
  viewer,
}: MonthAgendaProps) {
  const activeKey = useAgendaAnchor(todayKey);
  const [duration, setDuration] = useState(defaultDurationMinutes);
  const [appointmentTypeId, setAppointmentTypeId] = useState("");
  const [wholeMonth, setWholeMonth] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);

  const appointments = practitionerId
    ? allAppointments.filter((a) => a.practitionerId === practitionerId)
    : allAppointments;
  const tools: AppointmentTools = {
    viewer,
    todayKey,
    practitioners,
    durationOptions,
    appointmentTypes,
  };
  const { open, panel } = useAppointmentPanel(appointments, tools);

  return (
    <div className="space-y-4">
      <Card className="py-0">
        <SlotPicker
          year={year}
          month={month}
          appointments={allAppointments}
          schedule={schedule}
          practitioners={practitioners}
          practitionerId={practitionerId}
          duration={duration}
          onDurationChange={setDuration}
          durationOptions={durationOptions}
          defaultDuration={defaultDurationMinutes}
          appointmentTypes={appointmentTypes}
          appointmentTypeId={appointmentTypeId}
          onAppointmentTypeChange={setAppointmentTypeId}
          todayKey={todayKey}
          activeKey={activeKey}
          onSelectDay={(dateKey) => {
            setWholeMonth(false);
            writeActiveDay(dateKey);
          }}
          navigate={(dateKey, id) => ({ href: agendaHref(dateKey, id) })}
          onPick={setBooking}
          foldOnMobile
        />
      </Card>

      <AgendaAppointmentList
        dateKey={activeKey}
        appointments={
          wholeMonth
            ? appointments
            : appointments.filter(
                (a) => clinicDateInputValue(a.scheduledAt) === activeKey,
              )
        }
        wholeMonth={wholeMonth}
        onToggleWholeMonth={() => setWholeMonth((current) => !current)}
        // Con uno filtrado, o siendo el único (rol profesional), el nombre en
        // cada cita no aporta nada.
        showPractitioner={practitioners != null && !practitionerId}
        tools={tools}
        onOpen={open}
      />
      {panel}

      {booking && (
        <BookSlotDialog booking={booking} onClose={() => setBooking(null)} />
      )}
    </div>
  );
}
