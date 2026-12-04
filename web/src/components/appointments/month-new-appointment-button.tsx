"use client";

import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { parseDateKey } from "@/lib/calendar-grid";
import { computeDayOccupancy } from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Schedule } from "@/lib/types";

// «Nueva cita» de la cabecera de la Agenda: para dar una cita a una hora que
// no está en «Horas libres» (o en otro día) escribiéndola a mano. Parte del
// día activo; en un día cerrado se abre sin fecha.
export function MonthNewAppointmentButton({
  todayKey,
  schedule,
  practitioners,
  practitionerId,
}: {
  todayKey: string;
  schedule: Schedule;
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
}) {
  const activeKey = useAgendaAnchor(todayKey);
  const isClosed =
    computeDayOccupancy(parseDateKey(activeKey), [], schedule) === "closed";

  return (
    <NewAppointmentDialog
      practitioners={practitioners}
      defaultDate={isClosed ? undefined : activeKey}
      listDayFreeSlots={!isClosed}
      defaultPractitionerId={practitionerId}
    />
  );
}
