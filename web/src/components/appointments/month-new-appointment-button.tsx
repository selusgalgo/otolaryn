"use client";

import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import { parseDateKey } from "@/lib/calendar-grid";
import { computeDayOccupancy } from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Schedule } from "@/lib/types";

// «Nueva cita» de la cabecera de la Agenda en Mes: parte del día activo y
// lista sus horas libres. En un día cerrado se abre sin fecha.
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
  const activeKey = useAgendaAnchor("month", todayKey);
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
