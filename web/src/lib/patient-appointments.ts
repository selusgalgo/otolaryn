import type { Appointment, AppointmentStatus } from "@/lib/types";

// Las que siguen en pie: una cita cancelada o en la que el paciente no se
// presentó no es «la próxima cita» aunque su fecha aún no haya llegado.
const PENDING: AppointmentStatus[] = ["scheduled", "confirmed"];

// La primera cita pendiente de una lista ya ordenada de la más cercana a la
// más lejana (GET /appointments con from=ahora, orden ascendente).
export function nextAppointment(
  upcoming: Appointment[] | null | undefined,
): Appointment | null {
  return upcoming?.find((a) => PENDING.includes(a.status)) ?? null;
}
