import { splitByOutcome } from "@/lib/patient-appointments";
import type { Appointment, ClinicalEntry, Paginated } from "@/lib/types";

// Una línea de la historia del paciente. La consulta que salió de una cita y
// esa cita son el mismo día para quien lo lee: van juntas.
export type HistoryItem =
  | {
      kind: "consulta";
      date: string;
      entry: ClinicalEntry;
      appointment: Appointment | null;
    }
  | { kind: "cita"; date: string; appointment: Appointment };

export interface PatientHistory {
  // Citas por llegar, de la más cercana a la más lejana.
  upcoming: Appointment[];
  // Lo ya ocurrido, de lo más reciente a lo más antiguo.
  items: HistoryItem[];
}

// «Historia» de la ficha: consultas y citas en una sola lista. Las consultas
// van por páginas, así que en cada una solo salen las citas que caen entre sus
// consultas: `after` es la última consulta de la página anterior (la más
// antigua ya enseñada). Sin acceso a la Agenda no hay citas.
export function buildPatientHistory({
  entries,
  appointments,
  after = null,
}: {
  entries: Paginated<ClinicalEntry>;
  appointments: {
    upcoming: Paginated<Appointment>;
    past: Paginated<Appointment>;
  } | null;
  after?: ClinicalEntry | null;
}): PatientHistory {
  const lists = appointments
    ? splitByOutcome(appointments.upcoming, appointments.past)
    : null;
  const upcoming = lists?.upcoming.data ?? [];
  const past = lists?.past.data ?? [];
  const byId = new Map([...upcoming, ...past].map((a) => [a.id, a]));
  // La de la página anterior ya enseñó su cita.
  const shown = new Set(
    [after, ...entries.data].map((entry) => entry?.appointmentId),
  );

  const consultas: HistoryItem[] = entries.data.map((entry) => ({
    kind: "consulta",
    date: entry.visitDate,
    entry,
    appointment: (entry.appointmentId && byId.get(entry.appointmentId)) || null,
  }));

  const oldest =
    entries.page * entries.pageSize < entries.total
      ? entries.data.at(-1)?.visitDate
      : undefined;
  const citas: HistoryItem[] = past
    .filter(
      (a) =>
        !shown.has(a.id) &&
        (!after || time(a.scheduledAt) < time(after.visitDate)) &&
        (!oldest || time(a.scheduledAt) >= time(oldest)),
    )
    .map((a) => ({ kind: "cita", date: a.scheduledAt, appointment: a }));

  return {
    upcoming: after ? [] : upcoming.filter((a) => !shown.has(a.id)),
    items: [...consultas, ...citas].sort((a, b) => time(b.date) - time(a.date)),
  };
}

function time(iso: string): number {
  return new Date(iso).getTime();
}
