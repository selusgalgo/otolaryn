"use client";

import { useRouter } from "next/navigation";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { useAgendaAnchor } from "@/components/appointments/use-agenda-anchor";
import type { PractitionerOption } from "@/lib/practitioners";

// «Nueva cita» en la cabecera de la Agenda: el mismo botón y en el mismo
// sitio en Día, Semana y Mes (antes solo estaba en Día y Semana, dentro de su
// barra). Abre en el día que se está mirando o, si ya ha pasado, en hoy.
export function AgendaNewAppointment({
  practitioners,
  todayKey,
}: {
  practitioners?: PractitionerOption[] | null;
  todayKey: string;
}) {
  const router = useRouter();
  // El día activo puede haber cambiado sin pasar por el servidor (vista Mes).
  const activeKey = useAgendaAnchor(todayKey);
  return (
    <NewAppointmentDialog
      // Otro día, otro diálogo: el día con el que abre se fija al montarse.
      key={activeKey}
      practitioners={practitioners}
      defaultDate={activeKey < todayKey ? todayKey : activeKey}
      onCreated={() => router.refresh()}
    />
  );
}
