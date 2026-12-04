import { toDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue, clinicMinutesOfDay } from "@/lib/clinic-time";
import type { AppointmentStatus, Schedule } from "@/lib/types";

export type DayOccupancy = "closed" | "free" | "partial" | "full";

export interface OccupancyAppointment {
  scheduledAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  // Optional only so call sites that already scoped their data to one
  // practitioner don't have to carry it around for nothing — see
  // groupByPractitioner below for what an absent value means.
  practitionerId?: string | null;
}

interface MinuteRange {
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
  const merged: MinuteRange[] = [sorted[0]];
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

// Several practitioners work the clinic's same open hours *in parallel* —
// one busy calendar each, not one shared calendar for the whole clinic.
// Treating every appointment as blocking the slot for everyone (the
// original design here) meant a single practitioner's fully-booked day
// made the whole clinic read as "Completo" even with two others wide open
// that same day, and hid every slot they were free at from "Todos los
// profesionales" — confirmed against a real clinic with 3 profesionales.
//
// `practitionerIds` (every practitioner that exists, only meaningful for
// that aggregate "Todos" view — a caller already scoped to one
// practitioner has no reason to pass it) makes sure someone with zero
// appointments that day still gets their own empty-and-therefore-fully-
// free bucket below, instead of vanishing from the comparison entirely.
// Without it, every real appointment's own practitionerId groups it
// correctly on its own regardless.
function groupByPractitioner(
  appointments: OccupancyAppointment[],
  practitionerIds?: string[],
): MinuteRange[][] {
  const byPractitioner = new Map<string, OccupancyAppointment[]>();
  for (const appointment of appointments) {
    const key = appointment.practitionerId ?? "";
    // With a roster, only its members count: an old cita of a deactivated
    // profesional (or one with nobody assigned) must not add an extra,
    // almost empty calendar that makes every hour look free.
    if (practitionerIds && !practitionerIds.includes(key)) continue;
    const list = byPractitioner.get(key);
    if (list) {
      list.push(appointment);
    } else {
      byPractitioner.set(key, [appointment]);
    }
  }
  for (const id of practitionerIds ?? []) {
    if (!byPractitioner.has(id)) byPractitioner.set(id, []);
  }
  // No appointments and no known practitioner roster at all — nothing to
  // group, but callers below still need at least one (empty) bucket to
  // treat the day as simply free rather than vacuously "full".
  if (byPractitioner.size === 0) return [[]];
  return [...byPractitioner.values()].map(busyRangesFor);
}

// A partir de qué parte del horario ocupada un día pasa a "poco hueco".
const PARTIAL_THRESHOLD = 0.5;

// Verde mientras quede libre más de la mitad del horario, naranja desde que
// se ocupa la mitad, rojo cuando ya no se puede dar ninguna hora y gris
// cuando la clínica no atiende ese día (sin tramos configurados). Con todo el
// horario ocupado aún se puede dar cita justo a la hora de cierre de un tramo
// (ver nextFreeStart): mientras alguien la tenga libre, sigue en naranja. Con
// varios profesionales se suma el horario de todos, así que la regla es la
// misma para uno que para "Todos los profesionales". Se mide contra las horas
// *abiertas* de la clínica, no un recuento de citas — una cita larga llena un
// tramo tanto como varias cortas. Las citas canceladas liberan su hueco y no
// cuentan; el resto (scheduled, confirmed, completed, no_show) sigue contando
// como ocupado aunque ya haya pasado.
export function computeDayOccupancy(
  date: Date,
  appointmentsThatDay: OccupancyAppointment[],
  schedule: Schedule,
  practitionerIds?: string[],
): DayOccupancy {
  const weekday = weekdayOf(date);
  const day = schedule.days.find((d) => d.weekday === weekday);
  if (!day || day.slots.length === 0) {
    return "closed";
  }

  const openRanges: MinuteRange[] = day.slots.map((slot) => ({
    start: timeToMinutes(slot.startTime),
    end: timeToMinutes(slot.endTime),
  }));
  const openMinutes = openRanges.reduce((sum, r) => sum + (r.end - r.start), 0);

  const calendars = groupByPractitioner(appointmentsThatDay, practitionerIds);
  let busyMinutes = 0;
  for (const busyRanges of calendars) {
    for (const open of openRanges) {
      for (const busy of busyRanges) {
        busyMinutes += overlapMinutes(open, busy);
      }
    }
  }
  const occupied = busyMinutes / (openMinutes * calendars.length);
  if (occupied >= 1) {
    const closingTimeFree = calendars.some((busyRanges) =>
      openRanges.some(
        ({ end }) =>
          !busyRanges.some((busy) => busy.start <= end && end < busy.end),
      ),
    );
    return closingTimeFree ? "partial" : "full";
  }
  return occupied >= PARTIAL_THRESHOLD ? "partial" : "free";
}

// The core of computeDayFreeSlots below. Finds the earliest start
// time >= cursor (and leaving room for `duration` minutes before tramoEnd)
// at which *some* practitioner's calendar is free — jumping straight to
// the moment a conflicting appointment ends instead of advancing by a
// fixed step. That distinction matters once appointment durations are
// irregular (10, 15, 30 min depending on the profesional): a fixed-step
// scan can only ever land on multiples of that step from the tramo's own
// start, so a 10-minute cita at 09:00 made 09:10 invisible to a 30-minute
// stepper — it would skip straight to 09:30 even though 09:10 was free the
// whole time. Returns null if nothing starts at or before tramoEnd — a
// cita may start exactly at closing time and run past it (same rule as
// AppointmentsService.assertWithinClinicHours on the backend), it just
// can't start any later.
function nextFreeStart(
  cursor: number,
  duration: number,
  tramoEnd: number,
  busyRangesByPractitioner: MinuteRange[][],
): number | null {
  while (cursor <= tramoEnd) {
    const candidate = { start: cursor, end: cursor + duration };
    let earliestConflictEnd: number | null = null;
    let anyoneFree = false;
    for (const busyRanges of busyRangesByPractitioner) {
      const conflicts = busyRanges.filter(
        (busy) => overlapMinutes(candidate, busy) > 0,
      );
      if (conflicts.length === 0) {
        anyoneFree = true;
        break;
      }
      // Rare in practice (busyRanges is already merged/non-overlapping per
      // practitioner), but a wide enough `duration` could still span two of
      // their appointments at once — the later end is what actually frees
      // this practitioner up.
      const end = Math.max(...conflicts.map((busy) => busy.end));
      if (earliestConflictEnd === null || end < earliestConflictEnd) {
        earliestConflictEnd = end;
      }
    }
    if (anyoneFree) return cursor;
    // Every practitioner was busy at `cursor` — jump to whichever of them
    // frees up soonest and re-check from there, rather than creeping
    // forward one step at a time.
    cursor = earliestConflictEnd ?? cursor + duration;
  }
  return null;
}

function minutesToTime(minutes: number): string {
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
  const daySchedule = schedule.days.find((d) => d.weekday === weekdayOf(date));
  if (!daySchedule || daySchedule.slots.length === 0) return [];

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

  // One list of busy ranges per practitioner (see groupByPractitioner) — a
  // slot is bookable if *any* of them is free then, same "Todos los
  // profesionales is a union, not a shared calendar" fix as
  // computeDayOccupancy above.
  const busyRangesByPractitioner = groupByPractitioner(
    appointmentsThatDay,
    practitionerIds,
  );

  const isToday = toDateKey(date) === todayKey;
  const nowMinutes = isToday
    ? Math.ceil(clinicMinutesOfDay(now.toISOString()) / slotMinutes) *
      slotMinutes
    : 0;

  const slots: string[] = [];
  for (const openSlot of daySchedule.slots) {
    const openEnd = timeToMinutes(openSlot.endTime);
    let cursor = Math.max(timeToMinutes(openSlot.startTime), nowMinutes);
    for (;;) {
      const start = nextFreeStart(
        cursor,
        slotMinutes,
        openEnd,
        busyRangesByPractitioner,
      );
      if (start === null) break;
      slots.push(minutesToTime(start));
      cursor = start + slotMinutes;
    }
  }
  return slots;
}

// Si una cita puede empezar a esa hora según el horario de la clínica: la de
// cierre también vale (misma regla que nextFreeStart y que la API).
export function isWithinOpenHours(
  date: Date,
  time: string,
  schedule: Schedule,
): boolean {
  const start = timeToMinutes(time);
  const day = schedule.days.find((d) => d.weekday === weekdayOf(date));
  return (day?.slots ?? []).some(
    (slot) =>
      start >= timeToMinutes(slot.startTime) &&
      start <= timeToMinutes(slot.endTime),
  );
}

// Si una cita de esa duración no se solapa con ninguna de las dadas, que son
// las de un solo profesional.
export function isFreeAt(
  time: string,
  durationMinutes: number,
  appointmentsThatDay: OccupancyAppointment[],
): boolean {
  const start = timeToMinutes(time);
  const candidate = { start, end: start + durationMinutes };
  return busyRangesFor(appointmentsThatDay).every(
    (busy) => overlapMinutes(candidate, busy) === 0,
  );
}

// Which of `practitionerIds` can take a cita of that length at that time —
// for "Todos los profesionales", where a free hour only says that *someone*
// is free.
export function practitionersFreeAt(
  time: string,
  durationMinutes: number,
  appointmentsThatDay: OccupancyAppointment[],
  practitionerIds: string[],
): string[] {
  return practitionerIds.filter((id) =>
    isFreeAt(
      time,
      durationMinutes,
      appointmentsThatDay.filter((a) => a.practitionerId === id),
    ),
  );
}

// Shared by both calendars that color days by occupancy (Agenda's
// OccupancyCalendar and Escritorio's AgendaCalendar) — one source of truth
// for the verde/rojo/gris palette and its legend labels, so the two
// calendars can't drift out of sync with each other.
export const OCCUPANCY_STYLES: Record<DayOccupancy, string> = {
  // Same emerald/orange/red/gray families as the legend's swatch dots
  // below, but as a pale tint (100 bg / 700 text) rather than a solid
  // 400 fill — a whole calendar cell filled solid read as too heavy, a
  // small legend dot doesn't have that problem.
  free: "bg-emerald-100 text-emerald-700 hover:bg-emerald-200",
  partial: "bg-orange-100 text-orange-700 hover:bg-orange-200",
  full: "bg-red-100 text-red-700 hover:bg-red-200",
  closed: "bg-gray-100 text-gray-700 hover:bg-gray-200",
};

export const OCCUPANCY_LEGEND: {
  key: DayOccupancy;
  label: string;
  swatch: string;
}[] = [
  { key: "free", label: "Disponible", swatch: "bg-emerald-400" },
  {
    key: "partial",
    label: "Poco hueco",
    swatch: "bg-orange-400",
  },
  { key: "full", label: "Completo", swatch: "bg-red-400" },
  { key: "closed", label: "Cerrado", swatch: "bg-gray-300" },
];
