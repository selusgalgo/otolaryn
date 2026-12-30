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

// Qué se enseña de la historia. En la dirección va como `?historia=`.
export type HistoryFilter = "all" | "consultas" | "citas";

export const HISTORY_FILTERS: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "consultas", label: "Consultas" },
  { id: "citas", label: "Citas" },
];

export function parseHistoryFilter(
  value: string | null | undefined,
): HistoryFilter {
  return HISTORY_FILTERS.find((f) => f.id === value)?.id ?? "all";
}

// En «Todo», cuántas citas sin consulta se ven antes de plegar las demás, y
// desde cuántas de más merece la pena plegar (por una sola no).
export const PAST_CITAS_SHOWN = 3;
const FOLD_FROM = 2;

// Lo que hace falta saber de una línea para decidir si se enseña.
export interface HistoryRow {
  kind: HistoryItem["kind"];
  // Una consulta que salió de una cita cuenta también como cita.
  hasAppointment: boolean;
}

// Qué líneas se ven con ese filtro. En «Todo», las consultas siempre; de las
// citas sin consulta (casi iguales entre sí, y eran las que enterraban lo
// demás), las más recientes, y el resto plegadas hasta que se pidan.
// `foldable` es cuántas se pliegan, estén a la vista o no.
export function historyVisibility(
  rows: HistoryRow[],
  filter: HistoryFilter,
  expanded: boolean,
): { visible: boolean[]; foldable: number } {
  if (filter === "consultas") {
    return { visible: rows.map((r) => r.kind === "consulta"), foldable: 0 };
  }
  if (filter === "citas") {
    return {
      visible: rows.map((r) => r.kind === "cita" || r.hasAppointment),
      foldable: 0,
    };
  }
  const citas = rows.filter((r) => r.kind === "cita").length;
  const foldable =
    citas - PAST_CITAS_SHOWN >= FOLD_FROM ? citas - PAST_CITAS_SHOWN : 0;
  let seen = 0;
  return {
    visible: rows.map((r) => {
      if (r.kind === "consulta") return true;
      seen += 1;
      return expanded || foldable === 0 || seen <= PAST_CITAS_SHOWN;
    }),
    foldable,
  };
}

// La página de la historia con ese filtro puesto.
export function historyHref(
  patientId: string,
  page: number,
  filter: HistoryFilter,
): string {
  const query = new URLSearchParams();
  if (page > 1) query.set("entriesPage", String(page));
  if (filter !== "all") query.set("historia", filter);
  const search = query.toString();
  return `/patients/${patientId}${search ? `?${search}` : ""}#historia`;
}

function time(iso: string): number {
  return new Date(iso).getTime();
}
