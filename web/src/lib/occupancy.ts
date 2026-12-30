import { toDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicMinutesOfDay } from "@/lib/clinic-time";
import type { AppointmentStatus, Schedule } from "@/lib/types";

// "ended": hoy, pasada la última hora de consulta. No es "full": no es que
// esté lleno, es que ya no queda día.
export type DayOccupancy = "closed" | "ended" | "free" | "partial" | "full";

// Lo que se dice de un día "ended".
export const ENDED_DAY_LABEL = "Jornada terminada";

export interface OccupancyAppointment {
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  // Optional only so call sites that already scoped their data to one
  // practitioner don't have to carry it around for nothing — see
  // dayCalendars below for what an absent value means.
  practitionerId?: string | null;
}

export interface MinuteRange {
  start: number;
  end: number;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// Same convention as AgendaCalendar's grid and Escritorio's calendar:
// 0 = Monday.
export function weekdayOf(date: Date): number {
  return (date.getDay() + 6) % 7;
}

// Non-overlapping, sorted — adjacent/overlapping ranges are fused into one,
// so two back-to-back appointments (e.g. 09:00-10:00 and 10:00-11:00) read
// as a single 09:00-11:00 block of "someone is busy", not two separate
// gaps-of-zero.
function mergeRanges(ranges: MinuteRange[]): MinuteRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  // Copias: más abajo se alargan, y los tramos que llegan son de quien llama.
  const merged: MinuteRange[] = [{ ...sorted[0] }];
  for (const range of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

function overlapMinutes(a: MinuteRange, b: MinuteRange): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

function busyRangesFor(appointments: OccupancyAppointment[]): MinuteRange[] {
  return mergeRanges(
    appointments
      .filter((a) => a.status !== "cancelled")
      .map((a) => {
        const startMinutes = clinicMinutesOfDay(a.scheduledAt);
        return { start: startMinutes, end: startMinutes + a.durationMinutes };
      }),
  );
}

// El día de una persona: cuándo pasa consulta, sus citas y sus ausencias.
interface DayCalendar {
  open: MinuteRange[];
  busy: MinuteRange[];
  absent: MinuteRange[];
}

// Cuándo atiende alguien un día: el de su turno por fechas si ese día cae en
// uno, si no su horario propio o, si no tiene, el de la clínica, sin los tramos
// en los que está ausente del todo. Misma regla que settings/availability.ts
// en la API. Sin practitionerId, el de la clínica (o, para un profesional, el
// suyo).
function workingHours(
  date: Date,
  schedule: Schedule,
  practitionerId?: string,
): Pick<DayCalendar, "open" | "absent"> {
  const dateKey = toDateKey(date);
  const absent = mergeRanges(
    (schedule.absences ?? [])
      .filter(
        (a) =>
          (a.practitionerId === null || a.practitionerId === practitionerId) &&
          a.startsOn <= dateKey &&
          dateKey <= a.endsOn,
      )
      .map((a) => ({
        start: a.startTime ? timeToMinutes(a.startTime) : 0,
        end: a.endTime ? timeToMinutes(a.endTime) : 24 * 60,
      })),
  );
  // A un profesional sus turnos le llegan con practitionerId null.
  const period = schedule.periods?.find(
    (p) =>
      (p.practitionerId === null || p.practitionerId === practitionerId) &&
      p.startsOn <= dateKey &&
      dateKey <= p.endsOn,
  );
  const days =
    period?.days ??
    schedule.practitioners?.find((p) => p.practitionerId === practitionerId)
      ?.days ??
    schedule.days;
  const open = (days.find((d) => d.weekday === weekdayOf(date))?.slots ?? [])
    .map((slot) => ({
      start: timeToMinutes(slot.startTime),
      end: timeToMinutes(slot.endTime),
    }))
    .filter(
      (range) =>
        !absent.some((a) => a.start <= range.start && range.end <= a.end),
    );
  return { open, absent };
}

// El horario de un día de alguien, en minutos desde medianoche: cuándo pasa
// consulta y cuándo está ausente (festivos y cierres de la clínica incluidos).
// Para dibujar la Agenda por horas con las mismas reglas que las horas libres.
export function practitionerDayHours(
  date: Date,
  schedule: Schedule,
  practitionerId?: string,
): { open: MinuteRange[]; absent: MinuteRange[] } {
  return workingHours(date, schedule, practitionerId);
}

// Several practitioners work *in parallel* — one calendar each, not one shared
// calendar for the whole clinic. Treating every appointment as blocking the
// slot for everyone (the original design here) meant a single practitioner's
// fully-booked day made the whole clinic read as "Completo" even with two
// others wide open that same day, and hid every slot they were free at from
// "Todos los profesionales" — confirmed against a real clinic with 3
// profesionales.
//
// `practitionerIds` (the filtered one, or every practitioner that exists for
// the aggregate "Todos" view) makes sure someone with zero appointments that
// day still gets their own calendar, instead of vanishing from the comparison
// entirely. Without it (a profesional, who only sees their own agenda),
// `schedule` already is their own.
function dayCalendars(
  date: Date,
  appointments: OccupancyAppointment[],
  schedule: Schedule,
  practitionerIds?: string[],
): DayCalendar[] {
  const byPractitioner = new Map<string, OccupancyAppointment[]>(
    practitionerIds?.map((id) => [id, []]),
  );
  for (const appointment of appointments) {
    const key = appointment.practitionerId ?? "";
    const list = byPractitioner.get(key);
    if (list) {
      list.push(appointment);
    } else if (!practitionerIds) {
      // With a roster, only its members count: an old cita of a deactivated
      // profesional (or one with nobody assigned) must not add an extra,
      // almost empty calendar that makes every hour look free.
      byPractitioner.set(key, [appointment]);
    }
  }
  // No appointments and no known practitioner roster at all — nothing to
  // group, but callers below still need at least one (empty) calendar to
  // treat the day as simply free rather than vacuously "full".
  if (byPractitioner.size === 0) byPractitioner.set("", []);
  return [...byPractitioner].map(([id, list]) => ({
    ...workingHours(date, schedule, id),
    busy: busyRangesFor(list),
  }));
}

// Si alguien puede empezar una cita de esa duración en ese minuto. Solo el
// inicio tiene que caer en su horario, y la hora de cierre también vale (misma
// regla que la API), salvo que se haya ido antes por una ausencia.
function canStart(
  { open, busy, absent }: DayCalendar,
  start: number,
  duration: number,
): boolean {
  const candidate = { start, end: start + duration };
  return (
    open.some(
      (range) =>
        range.start <= start &&
        (start < range.end ||
          (start === range.end && !absent.some((a) => a.end === range.end))),
    ) &&
    [...busy, ...absent].every(
      (taken) => overlapMinutes(candidate, taken) === 0,
    )
  );
}

// A partir de qué parte del horario ocupada un día pasa a "poco hueco".
const PARTIAL_THRESHOLD = 0.5;

// Verde mientras quede libre más de la mitad del horario, naranja desde que
// se ocupa la mitad, rojo cuando ya no se puede dar ninguna hora y gris
// cuando nadie pasa consulta ese día (sin tramos o por ausencia) o cuando hoy
// ya ha terminado la jornada ("ended"). Con todo el
// horario ocupado aún se puede dar cita justo a la hora de cierre de un tramo
// (ver canStart): mientras alguien la tenga libre, sigue en naranja. Con
// varios profesionales se suma el horario de todos, así que la regla es la
// misma para uno que para "Todos los profesionales". Se mide contra las horas
// de *consulta* de cada uno, no un recuento de citas — una cita larga llena un
// tramo tanto como varias cortas. Las citas canceladas liberan su hueco y no
// cuentan; el resto (scheduled, confirmed, completed, no_show) sigue contando
// como ocupado aunque ya haya pasado.
export function computeDayOccupancy(
  date: Date,
  appointmentsThatDay: OccupancyAppointment[],
  schedule: Schedule,
  practitionerIds?: string[],
): DayOccupancy {
  const calendars = dayCalendars(
    date,
    appointmentsThatDay,
    schedule,
    practitionerIds,
  ).filter((calendar) => calendar.open.length > 0);
  if (calendars.length === 0) {
    return "closed";
  }
  // Hoy solo cuenta lo que queda: lo mismo que ofrece computeDayFreeSlots. Un
  // tramo que ya terminó no tiene hueco, y del que está en curso solo queda
  // desde ahora. La hora de cierre sigue valiendo mientras no haya pasado.
  const now = new Date().toISOString();
  if (toDateKey(date) === clinicDateInputValue(now)) {
    const nowMinutes = clinicMinutesOfDay(now);
    for (const calendar of calendars) {
      calendar.open = calendar.open
        .filter((range) => range.end >= nowMinutes)
        .map((range) => ({
          start: Math.max(range.start, nowMinutes),
          end: range.end,
        }));
    }
    // Sin esto salía "full" (rojo, «Completo») cada tarde al cerrar, con la
    // agenda medio vacía.
    if (calendars.every((calendar) => calendar.open.length === 0)) {
      return "ended";
    }
  }

  let openMinutes = 0;
  let busyMinutes = 0;
  for (const { open, busy, absent } of calendars) {
    const taken = mergeRanges([...busy, ...absent]);
    for (const range of open) {
      const within = (ranges: MinuteRange[]) =>
        ranges.reduce((sum, r) => sum + overlapMinutes(range, r), 0);
      // Las horas de ausencia no son ni libres ni ocupadas: no cuentan.
      openMinutes += range.end - range.start - within(absent);
      busyMinutes += within(taken) - within(absent);
    }
  }
  const occupied = openMinutes > 0 ? busyMinutes / openMinutes : 1;
  if (occupied >= 1) {
    const closingTimeFree = calendars.some((calendar) =>
      calendar.open.some(({ end }) => canStart(calendar, end, 1)),
    );
    return closingTimeFree ? "partial" : "full";
  }
  return occupied >= PARTIAL_THRESHOLD ? "partial" : "free";
}

// El nombre del festivo de la clínica ese día, si lo es.
export function holidayOn(dateKey: string, schedule: Schedule): string | null {
  return (
    schedule.absences?.find(
      (a) =>
        a.holiday &&
        a.practitionerId === null &&
        a.startsOn <= dateKey &&
        dateKey <= a.endsOn,
    )?.holiday ?? null
  );
}

// Por qué un día no tiene consulta, para quien la clínica no cierra pero sí
// libra o está ausente.
export function closedDayMessage(
  date: Date,
  schedule: Schedule,
  practitionerIds?: string[],
): string {
  const holiday = holidayOn(toDateKey(date), schedule);
  if (holiday) return `Festivo: ${holiday}`;
  if (!practitionerIds) return "No hay consulta este día";
  if (workingHours(date, schedule).open.length === 0) {
    return "La clínica no atiende este día";
  }
  return practitionerIds.length === 1
    ? "Este profesional no pasa consulta este día"
    : "Ningún profesional pasa consulta este día";
}

// The core of computeDayFreeSlots below. Finds the earliest start
// time >= cursor (and no later than tramoEnd) at which that practitioner is
// free — jumping straight to
// the moment a conflicting appointment ends instead of advancing by a
// fixed step. That distinction matters once appointment durations are
// irregular (10, 15, 30 min depending on the profesional): a fixed-step
// scan can only ever land on multiples of that step from the tramo's own
// start, so a 10-minute cita at 09:00 made 09:10 invisible to a 30-minute
// stepper — it would skip straight to 09:30 even though 09:10 was free the
// whole time. Returns null if nothing starts at or before tramoEnd — a
// cita may start exactly at closing time and run past it (see canStart), it
// just can't start any later.
function nextFreeStart(
  calendar: DayCalendar,
  cursor: number,
  duration: number,
  tramoEnd: number,
): number | null {
  // Solo puede quedar libre donde ya está el cursor, al empezar un tramo suyo o
  // cuando acaba una cita o una ausencia.
  const starts = [
    cursor,
    ...calendar.open.map((range) => range.start),
    ...calendar.busy.map((range) => range.end),
    ...calendar.absent.map((range) => range.end),
  ]
    .filter((start) => start >= cursor && start <= tramoEnd)
    .sort((a, b) => a - b);
  return starts.find((start) => canStart(calendar, start, duration)) ?? null;
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

// Every bookable "HH:MM" start time on one specific day — backs Agenda's
// "Horas libres" column. Always the *whole* day's remaining slots, so
// clicking today mid-afternoon shows only what's still actually bookable and
// clicking a full day correctly shows none.
//
// slotMinutes is the length of appointment this is hunting gaps for, not a
// fixed display grid — callers should pass the Duración actually being
// booked rather than a hardcoded 30: a clinic whose profesionales mostly
// book 10-15 minute citas would otherwise have real free time hidden behind
// a 30-minute-grid blind spot.
export function computeDayFreeSlots(
  date: Date,
  appointmentsThatDay: OccupancyAppointment[],
  schedule: Schedule,
  slotMinutes = 30,
  practitionerIds?: string[],
): string[] {
  const now = new Date();
  // Derived from the clinic's own calendar day, not the executing process's
  // — this can run server-side during SSR on a server in UTC, where "today"
  // near midnight Madrid time would otherwise be off by a day.
  const todayKey = clinicDateInputValue(now.toISOString());
  const todayStart = new Date(`${todayKey}T00:00:00`);
  // A day already gone has no "free hours" in any bookable sense — without
  // this, a fully-past day would wrongly list its whole schedule as open
  // (only *today* gets clamped to the current time below).
  if (date < todayStart) return [];

  // One calendar per practitioner (see dayCalendars) — a slot is bookable if
  // *any* of them is free then, same "Todos los profesionales is a union, not
  // a shared calendar" fix as computeDayOccupancy above.
  const calendars = dayCalendars(
    date,
    appointmentsThatDay,
    schedule,
    practitionerIds,
  );

  const isToday = toDateKey(date) === todayKey;
  const nowMinutes = isToday
    ? Math.ceil(clinicMinutesOfDay(now.toISOString()) / slotMinutes) *
      slotMinutes
    : 0;

  const slots: string[] = [];
  for (const tramo of mergeRanges(calendars.flatMap((c) => c.open))) {
    let cursor = Math.max(tramo.start, nowMinutes);
    for (;;) {
      const starts = calendars
        .map((c) => nextFreeStart(c, cursor, slotMinutes, tramo.end))
        .filter((start) => start !== null);
      if (starts.length === 0) break;
      const start = Math.min(...starts);
      slots.push(minutesToTime(start));
      cursor = start + slotMinutes;
    }
  }
  return slots;
}

// Si se puede dar una cita de esa duración a esa hora, según el horario, las
// ausencias y las citas dadas, que son las de un solo profesional. Sin
// practitionerId, según el horario de la clínica.
export function canBookAt(
  date: Date,
  time: string,
  durationMinutes: number,
  appointmentsThatDay: OccupancyAppointment[],
  schedule: Schedule,
  practitionerId?: string,
): boolean {
  return canStart(
    {
      ...workingHours(date, schedule, practitionerId),
      busy: busyRangesFor(appointmentsThatDay),
    },
    timeToMinutes(time),
    durationMinutes,
  );
}

// Si una cita de esa duración a esa hora se solapa con alguna de las dadas,
// sin mirar el horario: lo único que una urgencia fuera de horario no salta.
export function overlapsAppointments(
  time: string,
  durationMinutes: number,
  appointmentsThatDay: OccupancyAppointment[],
): boolean {
  const start = timeToMinutes(time);
  const candidate = { start, end: start + durationMinutes };
  return busyRangesFor(appointmentsThatDay).some(
    (busy) => overlapMinutes(candidate, busy) > 0,
  );
}

// Which of `practitionerIds` can take a cita of that length at that time —
// for "Todos los profesionales", where a free hour only says that *someone*
// is free.
export function practitionersFreeAt(
  date: Date,
  time: string,
  durationMinutes: number,
  appointmentsThatDay: OccupancyAppointment[],
  schedule: Schedule,
  practitionerIds: string[],
): string[] {
  return practitionerIds.filter((id) =>
    canBookAt(
      date,
      time,
      durationMinutes,
      appointmentsThatDay.filter((a) => a.practitionerId === id),
      schedule,
      id,
    ),
  );
}

// Una sola leyenda para todo lo que pinta la ocupación (el calendario de la
// Agenda, el de Inicio y los puntos de cada profesional): el color lo da un
// punto, y `onActive` es el mismo color en un tono que se lee sobre el gris
// oscuro del día marcado. "closed" y "ended" no tienen punto de color: ese día
// no se puede dar cita.
export const OCCUPANCY_DOTS: Record<
  Exclude<DayOccupancy, "closed" | "ended">,
  { label: string; dot: string; onActive: string }
> = {
  free: {
    label: "Bastante hueco",
    dot: "bg-success",
    onActive: "bg-success-line",
  },
  partial: {
    label: "Poco hueco",
    dot: "bg-warning-strong",
    onActive: "bg-warning-line",
  },
  full: {
    label: "Completo",
    dot: "bg-destructive",
    onActive: "bg-destructive-line",
  },
};
