import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicMinutesOfDay } from "@/lib/clinic-time";
import { practitionerDayHours } from "@/lib/occupancy";
import type { Appointment, Schedule } from "@/lib/types";

// Cuántas semanas atrás se miran y con cuántas citas ya se enseña un patrón.
export const BUSY_HOURS_WEEKS = 8;
export const BUSY_HOURS_MIN = 20;

// Para nombrar un día junto a la hora punta tiene que llevarse buena parte de
// sus citas: con un reparto parejo de lunes a viernes no se nombra ninguno.
const DAY_SHARE = 0.3;
const DAY_MIN = 5;

export interface BusyHours {
  // Las citas contadas: todas menos las canceladas.
  total: number;
  // De la primera a la última hora con citas, sin saltos.
  hours: { hour: number; count: number }[];
  // La hora con más citas y, si destacan, hasta dos días (0 = domingo). null
  // con pocas citas: no se enseña un patrón que no lo es.
  peak: { hour: number; count: number; weekdays: number[] } | null;
}

// Cuándo se ocupa la agenda: las citas por su hora de inicio, en la hora de la
// clínica. Mide lo que se ha dado, que depende del horario de la clínica, no
// lo que habrían querido los pacientes.
export function busyHours(
  appointments: Pick<Appointment, "scheduledAt" | "status">[],
): BusyHours {
  const counted = appointments.filter((a) => a.status !== "cancelled");
  const byHour = new Map<number, number[]>();
  for (const { scheduledAt } of counted) {
    const hour = Math.floor(clinicMinutesOfDay(scheduledAt) / 60);
    const weekday = parseDateKey(clinicDateInputValue(scheduledAt)).getDay();
    const days = byHour.get(hour) ?? Array<number>(7).fill(0);
    days[weekday] += 1;
    byHour.set(hour, days);
  }
  const count = (hour: number) =>
    (byHour.get(hour) ?? []).reduce((sum, n) => sum + n, 0);
  const used = [...byHour.keys()].sort((a, b) => a - b);
  const hours =
    used.length === 0
      ? []
      : Array.from({ length: used.at(-1)! - used[0] + 1 }, (_, i) => ({
          hour: used[0] + i,
          count: count(used[0] + i),
        }));
  if (counted.length < BUSY_HOURS_MIN) {
    return { total: counted.length, hours, peak: null };
  }
  // Con empate, la más temprana.
  const top = hours.reduce((best, h) => (h.count > best.count ? h : best));
  const weekdays = (byHour.get(top.hour) ?? [])
    .map((n, weekday) => ({ n, weekday }))
    .filter(({ n }) => n >= DAY_MIN && n / top.count >= DAY_SHARE)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map(({ weekday }) => weekday)
    // De lunes a domingo.
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return { total: counted.length, hours, peak: { ...top, weekdays } };
}

const WEEKDAYS = [
  "domingos",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábados",
];

// «de 10:00 a 11:00», y con días que destaquen, «, sobre todo los martes y los
// jueves».
export function peakText(peak: NonNullable<BusyHours["peak"]>): string {
  const hours = `de ${peak.hour}:00 a ${peak.hour + 1}:00`;
  if (peak.weekdays.length === 0) return hours;
  const days = peak.weekdays.map((d) => `los ${WEEKDAYS[d]}`).join(" y ");
  return `${hours}, sobre todo ${days}`;
}

// Las citas reservadas por WhatsApp en un momento en que la clínica estaba
// cerrada (fuera de su horario, o en festivo). Son reservas, no mensajes. Las
// anteriores a registrar el origen ('unknown') y las dadas a mano no cuentan.
export function bookedWhileClosed(
  appointments: Pick<Appointment, "bookingSource" | "createdAt">[],
  schedule: Schedule,
): number {
  return appointments.filter(({ bookingSource, createdAt }) => {
    if (bookingSource !== "whatsapp") return false;
    const minute = clinicMinutesOfDay(createdAt);
    const { open, absent } = practitionerDayHours(
      parseDateKey(clinicDateInputValue(createdAt)),
      schedule,
    );
    const within = (ranges: { start: number; end: number }[]) =>
      ranges.some((r) => r.start <= minute && minute < r.end);
    return !within(open) || within(absent);
  }).length;
}
