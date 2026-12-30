import { parseDateKey } from "@/lib/calendar-grid";
import { clinicDateInputValue } from "@/lib/clinic-time";
import {
  canBookAt,
  computeDayFreeSlots,
  practitionerDayHours,
  practitionersFreeAt,
  type OccupancyAppointment,
} from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AppointmentType, Schedule } from "@/lib/types";

// Una hora elegida en SlotPicker: todo lo que hace falta para dar una cita
// menos el paciente.
export interface Booking {
  dateKey: string;
  time: string;
  durationMinutes: number;
  // Quién puede atenderla: el profesional filtrado o, con «Todos», los que
  // están libres. null: rol profesional, la cita es siempre suya.
  practitioners: PractitionerOption[] | null;
  // Sin definir si hay varios libres y falta elegir.
  practitionerId?: string;
  // «Urgencia fuera de horario», pedida desde «Otra hora».
  outOfHoursUrgent?: boolean;
  // El tipo elegido del catálogo, si se eligió uno.
  appointmentTypeId?: string;
  appointmentTypeName?: string;
}

// Con un solo profesional no hay nada que elegir: «Todos» y él son lo mismo.
export function hasPractitionerChoice(
  practitioners: PractitionerOption[] | null | undefined,
  practitionerId?: string,
): boolean {
  if (practitioners == null) return false;
  return (
    practitioners.length !== 1 ||
    (practitionerId !== undefined && practitionerId !== practitioners[0].id)
  );
}

// Entre quiénes se reparte una cita: con un tipo elegido, solo quien lo
// atiende (sin nadie marcado, cualquiera).
export function typeRoster<T extends PractitionerOption[] | null | undefined>(
  practitioners: T,
  type?: AppointmentType,
): T {
  return (
    practitioners && type?.practitionerIds.length
      ? practitioners.filter((p) => type.practitionerIds.includes(p.id))
      : practitioners
  ) as T;
}

// De quién son el horario y las citas que cuentan al buscar hueco: el
// profesional filtrado o, con «Todos», cada uno de los que pueden atenderla.
// Sin definir para el rol profesional, cuyo horario ya es el suyo.
export function bookingCalendarIds(
  practitioners: PractitionerOption[] | null | undefined,
  practitionerId?: string,
  type?: AppointmentType,
): string[] | undefined {
  return practitionerId
    ? [practitionerId]
    : typeRoster(practitioners, type)?.map((p) => p.id);
}

// Los días que quedan de ese mes ("2030-01") desde uno dado, él incluido.
export function monthDaysFrom(monthKey: string, fromKey: string): string[] {
  const [year, month] = monthKey.split("-").map(Number);
  const days = new Date(year, month, 0).getDate();
  return Array.from(
    { length: days },
    (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`,
  ).filter((dateKey) => dateKey >= fromKey);
}

// El mes siguiente a "2030-12": "2031-01".
export function nextMonthKey(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function groupByClinicDay<T extends { scheduledAt: string }>(
  appointments: T[],
): Map<string, T[]> {
  const byDay = new Map<string, T[]>();
  for (const appointment of appointments) {
    const key = clinicDateInputValue(appointment.scheduledAt);
    const list = byDay.get(key);
    if (list) {
      list.push(appointment);
    } else {
      byDay.set(key, [appointment]);
    }
  }
  return byDay;
}

interface DayAgenda {
  dateKey: string;
  // Las citas de ese día.
  appointments: OccupancyAppointment[];
  schedule: Schedule;
  // Entre quiénes se busca hueco. null: rol profesional, solo la suya.
  practitioners: PractitionerOption[] | null;
}

// Las horas libres que caen dentro del horario, para ofrecerlas con un clic.
// La hora justa de cierre también se puede dar (computeDayFreeSlots la
// incluye), pero hay que buscarla en «Nueva cita».
export function openHourSlots(
  {
    dateKey,
    appointments,
    schedule,
    practitionerIds: ids,
  }: Omit<DayAgenda, "practitioners"> & { practitionerIds?: string[] },
  durationMinutes: number,
): string[] {
  const date = parseDateKey(dateKey);
  const open = (ids ?? [undefined]).flatMap(
    (id) => practitionerDayHours(date, schedule, id).open,
  );
  return computeDayFreeSlots(
    date,
    appointments,
    schedule,
    durationMinutes,
    ids,
  ).filter((time) => {
    const [hours, minutes] = time.split(":").map(Number);
    const start = hours * 60 + minutes;
    return open.some((range) => start >= range.start && start < range.end);
  });
}

// El primero de esos días al que le queda alguna hora libre, y cuáles.
export function firstDayWithSlots(
  dateKeys: string[],
  {
    byDay,
    schedule,
    practitionerIds,
  }: {
    byDay: Map<string, OccupancyAppointment[]>;
    schedule: Schedule;
    practitionerIds?: string[];
  },
  durationMinutes: number,
): { dateKey: string; times: string[] } | null {
  for (const dateKey of dateKeys) {
    const times = openHourSlots(
      {
        dateKey,
        appointments: byDay.get(dateKey) ?? [],
        schedule,
        practitionerIds,
      },
      durationMinutes,
    );
    if (times.length > 0) return { dateKey, times };
  }
  return null;
}

// La cita que se puede dar a esa hora, con quienes están libres (y atienden
// ese tipo). null si no cabe con nadie.
export function bookingAt(
  { dateKey, appointments, schedule, practitioners }: DayAgenda,
  time: string,
  durationMinutes: number,
  type?: AppointmentType,
): Booking | null {
  const date = parseDateKey(dateKey);
  let free: PractitionerOption[] | null = null;
  if (practitioners) {
    const candidates = practitioners
      .map((p) => p.id)
      .filter(
        (id) =>
          !type?.practitionerIds.length || type.practitionerIds.includes(id),
      );
    const ids = practitionersFreeAt(
      date,
      time,
      durationMinutes,
      appointments,
      schedule,
      candidates,
    );
    if (ids.length === 0) return null;
    free = practitioners.filter((p) => ids.includes(p.id));
  } else if (!canBookAt(date, time, durationMinutes, appointments, schedule)) {
    return null;
  }
  return {
    dateKey,
    time,
    durationMinutes,
    practitioners: free,
    practitionerId: free?.length === 1 ? free[0].id : undefined,
    ...(type
      ? { appointmentTypeId: type.id, appointmentTypeName: type.name }
      : {}),
  };
}
