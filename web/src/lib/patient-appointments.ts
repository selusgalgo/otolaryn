import type { Appointment, AppointmentStatus, Paginated } from "@/lib/types";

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

// Las que ya no van a ocurrir porque han ocurrido (o el paciente no vino): si
// se atiende a alguien antes de su hora, la cita queda «Completada» con la
// fecha aún por llegar.
const DONE: AppointmentStatus[] = ["completed", "no_show"];

// La API separa próximas y pasadas solo por la fecha: las terminadas antes de
// su hora pasan a las pasadas, que van de la más reciente a la más antigua.
export function splitByOutcome(
  upcoming: Paginated<Appointment>,
  past: Paginated<Appointment>,
): { upcoming: Paginated<Appointment>; past: Paginated<Appointment> } {
  const done = upcoming.data.filter((a) => DONE.includes(a.status));
  return {
    upcoming: {
      ...upcoming,
      data: upcoming.data.filter((a) => !done.includes(a)),
      total: upcoming.total - done.length,
    },
    past: {
      ...past,
      data: [...[...done].reverse(), ...past.data],
      total: past.total + done.length,
    },
  };
}
