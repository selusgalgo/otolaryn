import { BusyHoursCard } from "@/components/dashboard/busy-hours-card";
import { shiftDays } from "@/lib/agenda-period";
import { fetchAllAppointments } from "@/lib/appointments-range";
import {
  BUSY_HOURS_WEEKS,
  bookedWhileClosed,
  busyHours,
} from "@/lib/busy-hours";
import { clinicLocalToUtcIso } from "@/lib/clinic-time";
import type { Schedule } from "@/lib/types";

// Las citas de las ocho semanas completas anteriores a hoy, contadas en el
// servidor. Va aparte del resto de Inicio (dentro de un <Suspense>) para que
// la página no espere por él; si falla, Inicio sigue sin el gráfico.
export async function BusyHoursSection({
  todayKey,
  practitionerId,
  own,
  schedule,
  whatsapp,
}: {
  todayKey: string;
  // Un administrador que pasa consulta, en «Mis pacientes»: solo las suyas. A
  // un profesional la API ya le da solo las suyas.
  practitionerId?: string;
  own: boolean;
  schedule: Schedule;
  // La clínica usa WhatsApp y quien mira lleva la agenda.
  whatsapp: boolean;
}) {
  const from = clinicLocalToUtcIso(
    shiftDays(todayKey, -7 * BUSY_HOURS_WEEKS),
    "00:00",
  );
  const to = new Date(
    Date.parse(clinicLocalToUtcIso(todayKey, "00:00")) - 1,
  ).toISOString();
  const appointments = await fetchAllAppointments(
    from,
    to,
    practitionerId,
  ).catch(() => null);
  if (!appointments) return null;
  return (
    <BusyHoursCard
      data={busyHours(appointments)}
      own={own}
      closedBookings={whatsapp ? bookedWhileClosed(appointments, schedule) : 0}
    />
  );
}
