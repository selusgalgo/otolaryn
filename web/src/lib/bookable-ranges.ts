import { clinicMinutesOfDay } from "@/lib/clinic-time";
import type { AppointmentStatus } from "@/lib/types";

export interface BookableRange {
  start: number;
  end: number;
}

interface BookableAppointment {
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
}

const GRID_MINUTES = 30;
// Menos de esto no cabe ni la cita más corta (la duración mínima es 5).
const MIN_RANGE_MINUTES = 5;

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// Tramos del horario de la clínica en los que no hay ninguna cita no
// cancelada, cortados en la rejilla de 30 minutos del calendario: con una
// cita de 10:00 a 10:15 queda libre 10:15-10:30, que empieza donde acaba la
// cita y no en la raya de la rejilla. Todo en minutos de reloj de la clínica.
// Los restos de menos de 5 minutos se descartan. Day y Week de Agenda
// pintan un hueco pulsable por tramo.
export function computeBookableRanges(
  slots: { startTime: string; endTime: string }[],
  appointments: BookableAppointment[],
): BookableRange[] {
  const busy = appointments
    .filter((a) => a.status !== "cancelled")
    .map((a) => {
      const start = clinicMinutesOfDay(a.scheduledAt);
      return { start, end: start + a.durationMinutes };
    })
    .sort((a, b) => a.start - b.start);

  const ranges: BookableRange[] = [];
  for (const slot of slots) {
    const slotEnd = toMinutes(slot.endTime);
    let cursor = toMinutes(slot.startTime);
    // Un tramo libre acaba donde empieza la siguiente cita o el horario.
    const free: BookableRange[] = [];
    for (const b of busy) {
      if (b.end <= cursor) continue;
      if (b.start >= slotEnd) break;
      if (b.start > cursor) free.push({ start: cursor, end: b.start });
      cursor = Math.max(cursor, b.end);
    }
    if (cursor < slotEnd) free.push({ start: cursor, end: slotEnd });

    for (const gap of free) {
      let start = gap.start;
      while (start < gap.end) {
        const end = Math.min(
          gap.end,
          (Math.floor(start / GRID_MINUTES) + 1) * GRID_MINUTES,
        );
        if (end - start >= MIN_RANGE_MINUTES) ranges.push({ start, end });
        start = end;
      }
    }
  }
  return ranges;
}
