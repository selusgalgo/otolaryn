import type { DaySchedule, TimeSlot } from "@/lib/types";

export const WEEKDAY_LABELS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

function sortedSlots(slots: TimeSlot[]): TimeSlot[] {
  return [...slots].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

function slotsLabel(slots: TimeSlot[]): string {
  return listFormat.format(
    sortedSlots(slots).map((s) => `de ${s.startTime} a ${s.endTime}`),
  );
}

// «lunes a jueves» si van tres o más seguidos; si no, uno a uno.
export function weekdaysLabel(weekdays: number[]): string {
  const runs: number[][] = [];
  for (const weekday of weekdays) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === weekday - 1) run.push(weekday);
    else runs.push([weekday]);
  }
  const name = (weekday: number) => WEEKDAY_LABELS[weekday].toLowerCase();
  return listFormat.format(
    runs.flatMap((run) =>
      run.length > 2
        ? [`${name(run[0])} a ${name(run[run.length - 1])}`]
        : run.map(name),
    ),
  );
}

// Una semana en una línea, con los días de igual horario juntos: «lunes a
// jueves, de 09:00 a 13:00; viernes, de 10:00 a 14:00».
export function weekSummary(days: DaySchedule[]): string {
  const groups = new Map<string, number[]>();
  for (const day of [...days].sort((a, b) => a.weekday - b.weekday)) {
    if (day.slots.length === 0) continue;
    const label = slotsLabel(day.slots);
    groups.set(label, [...(groups.get(label) ?? []), day.weekday]);
  }
  return [...groups]
    .map(([label, weekdays]) => `${weekdaysLabel(weekdays)}, ${label}`)
    .join("; ");
}

export function sameWeek(a: DaySchedule[], b: DaySchedule[]): boolean {
  return weekSummary(a) === weekSummary(b);
}

// Las horas de alguien en las que la clínica no abre. No se borran al recortar
// el horario de la clínica, pero en ellas no se dan citas (clipToClinic en la
// API). Solo salen los días que tienen alguna.
export function hoursOutsideClinic(
  days: DaySchedule[],
  clinicDays: DaySchedule[],
): DaySchedule[] {
  return days.flatMap(({ weekday, slots }) => {
    const clinic = sortedSlots(
      clinicDays.find((day) => day.weekday === weekday)?.slots ?? [],
    );
    const outside = slots.flatMap((slot) => {
      const gaps: TimeSlot[] = [];
      let from = slot.startTime;
      for (const open of clinic) {
        if (open.endTime <= from || open.startTime >= slot.endTime) continue;
        if (open.startTime > from) {
          gaps.push({ startTime: from, endTime: open.startTime });
        }
        from = open.endTime;
      }
      if (from < slot.endTime) {
        gaps.push({ startTime: from, endTime: slot.endTime });
      }
      return gaps;
    });
    return outside.length > 0 ? [{ weekday, slots: outside }] : [];
  });
}
