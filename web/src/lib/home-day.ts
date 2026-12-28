import { shiftDays } from "@/lib/agenda-period";
import { groupByClinicDay, openHourSlots } from "@/lib/booking";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { OccupancyAppointment } from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type {
  Appointment,
  AppointmentStatus,
  ClinicalEntry,
  Schedule,
} from "@/lib/types";

// Los días que enseña Inicio, contando hoy.
export const HOME_DAYS = 7;

export function upcomingDays(todayKey: string): string[] {
  return Array.from({ length: HOME_DAYS }, (_, i) => shiftDays(todayKey, i));
}

type DayAppointment = Pick<Appointment, "status" | "scheduledAt">;

const byTime = (a: DayAppointment, b: DayAppointment) =>
  Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt);

// A quién le toca: el que está en consulta (si quedó otro abierto, el último),
// si no el que lleva más tiempo esperando y, si no hay nadie, el siguiente.
export function nextPatient<T extends DayAppointment>(
  appointments: T[],
): T | null {
  const sorted = [...appointments].sort(byTime);
  const withStatus = (...statuses: AppointmentStatus[]) =>
    sorted.filter((a) => statuses.includes(a.status));
  return (
    withStatus("in_consultation").at(-1) ??
    withStatus("arrived")[0] ??
    withStatus("scheduled", "confirmed")[0] ??
    null
  );
}

// La sala de espera de hoy, en cuatro grupos. Ni las canceladas ni quien no
// vino están en ninguno.
export type WaitingGroup = "expected" | "waiting" | "inside" | "done";

const GROUP_OF: Partial<Record<AppointmentStatus, WaitingGroup>> = {
  scheduled: "expected",
  confirmed: "expected",
  arrived: "waiting",
  in_consultation: "inside",
  completed: "done",
};

export function waitingGroup(status: AppointmentStatus): WaitingGroup | null {
  return GROUP_OF[status] ?? null;
}

// Las citas sin confirmar del próximo día que tenga alguna: a quién llamar.
export function unconfirmedNextDay(
  appointments: DayAppointment[],
  todayKey: string,
): { dateKey: string; count: number } | null {
  const days = groupByClinicDay(
    appointments.filter((a) => a.status !== "cancelled"),
  );
  const dateKey = [...days.keys()].filter((key) => key > todayKey).sort()[0];
  if (!dateKey) return null;
  const count = days
    .get(dateKey)!
    .filter((a) => a.status === "scheduled").length;
  return count > 0 ? { dateKey, count } : null;
}

export interface FreeSlot {
  time: string;
  // null: rol profesional, la cita es suya.
  practitioner: PractitionerOption | null;
}

// Las próximas horas libres, cada una con quien la tiene: del primer día al que
// le quede alguna.
export function nextFreeSlots(
  dateKeys: string[],
  {
    appointments,
    schedule,
    practitioners,
  }: {
    appointments: OccupancyAppointment[];
    schedule: Schedule;
    practitioners: PractitionerOption[] | null;
  },
  durationMinutes: number,
  limit: number,
): { dateKey: string; slots: FreeSlot[] } | null {
  const byDay = groupByClinicDay(appointments);
  for (const dateKey of dateKeys) {
    const slots = (practitioners ?? [null])
      .flatMap((practitioner) =>
        openHourSlots(
          {
            dateKey,
            appointments: byDay.get(dateKey) ?? [],
            schedule,
            practitionerIds: practitioner ? [practitioner.id] : undefined,
          },
          durationMinutes,
        ).map((time) => ({ time, practitioner })),
      )
      .sort((a, b) => a.time.localeCompare(b.time));
    if (slots.length > 0) return { dateKey, slots: slots.slice(0, limit) };
  }
  return null;
}

// Los borradores que le toca firmar a alguien: de los que es responsable y los
// que ha empezado y aún no tienen responsable. Los que escribe para otro los
// firma ese otro, y ser administrador no permite firmar los de los demás.
export function draftsToSign<
  T extends Pick<ClinicalEntry, "authorUserId" | "practitionerUserId">,
>(drafts: T[], userId: string | undefined): T[] {
  if (!userId) return [];
  return drafts.filter(
    (draft) => (draft.practitionerUserId ?? draft.authorUserId) === userId,
  );
}

export function appointmentsOn<T extends { scheduledAt: string }>(
  appointments: T[],
  dateKey: string,
): T[] {
  return appointments.filter(
    (a) => clinicDateInputValue(a.scheduledAt) === dateKey,
  );
}
