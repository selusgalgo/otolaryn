import { shiftDays } from "@/lib/agenda-period";
import { groupByClinicDay, openHourSlots } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import {
  clinicDateInputValue,
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import {
  computeDayOccupancy,
  holidayOn,
  minutesToTime,
  practitionerDayHours,
  type OccupancyAppointment,
} from "@/lib/occupancy";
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

export function appointmentsOn<T extends { scheduledAt: string }>(
  appointments: T[],
  dateKey: string,
): T[] {
  return appointments.filter(
    (a) => clinicDateInputValue(a.scheduledAt) === dateKey,
  );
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

export interface DraftGroup<T> {
  key: string;
  drafts: T[];
}

// Por profesional responsable. La API ya los manda en ese orden (los que aún no
// tienen, al final): se agrupan sin reordenar.
export function groupDrafts<
  T extends Pick<ClinicalEntry, "practitionerUserId">,
>(drafts: T[]): DraftGroup<T>[] {
  const groups: DraftGroup<T>[] = [];
  for (const draft of drafts) {
    const key = draft.practitionerUserId ?? "sin-responsable";
    const last = groups.at(-1);
    if (last?.key === key) last.drafts.push(draft);
    else groups.push({ key, drafts: [draft] });
  }
  return groups;
}

export interface DayAhead {
  dateKey: string;
  // Sin las canceladas.
  count: number;
  // Por qué no hay consulta; null si la hay o si aun así quedan citas.
  closed: string | null;
}

// Cuántas citas hay cada día. Con practitionerIds, las de esas personas.
export function daysAhead(
  dateKeys: string[],
  appointments: OccupancyAppointment[],
  schedule: Schedule,
  practitionerIds?: string[],
): DayAhead[] {
  const byDay = groupByClinicDay(appointments);
  return dateKeys.map((dateKey) => {
    const date = parseDateKey(dateKey);
    const list = byDay.get(dateKey) ?? [];
    const count = list.filter((a) => a.status !== "cancelled").length;
    const isClosed =
      count === 0 &&
      computeDayOccupancy(date, list, schedule, practitionerIds) === "closed";
    const holiday = holidayOn(dateKey, schedule);
    // A un profesional el horario le llega ya como suyo: no se sabe si la
    // clínica abre.
    const clinicClosed =
      practitionerIds !== undefined &&
      practitionerDayHours(date, schedule).open.length === 0;
    return {
      dateKey,
      count,
      closed: !isClosed
        ? null
        : holiday
          ? `Festivo: ${holiday}`
          : clinicClosed
            ? "Cerrado"
            : "Sin consulta",
    };
  });
}

export interface PractitionerDay {
  practitioner: PractitionerOption;
  // «09:00 a 14:00 y 16:00 a 19:00»; null: hoy no pasa consulta.
  hours: string | null;
  // «ausente de 10:00 a 12:00», si falta solo unas horas.
  partialAbsence: string | null;
  // Último día de una ausencia de días enteros.
  absentUntil: string | null;
  // La primera hora libre que le queda hoy.
  firstSlot: string | null;
  total: number;
  done: number;
}

const rangesLabel = (ranges: { start: number; end: number }[]) =>
  ranges
    .map((r) => `${minutesToTime(r.start)} a ${minutesToTime(r.end)}`)
    .join(" y ");

// Cómo va hoy cada profesional.
export function practitionersToday(
  practitioners: PractitionerOption[],
  todayKey: string,
  todayAppointments: OccupancyAppointment[],
  schedule: Schedule,
  durationMinutes: number,
): PractitionerDay[] {
  const date = parseDateKey(todayKey);
  return practitioners.map((practitioner) => {
    const { open, absent } = practitionerDayHours(
      date,
      schedule,
      practitioner.id,
    );
    const own = todayAppointments.filter(
      (a) => a.practitionerId === practitioner.id && a.status !== "cancelled",
    );
    const wholeDays = schedule.absences?.find(
      (a) =>
        a.practitionerId === practitioner.id &&
        !a.startTime &&
        a.startsOn <= todayKey &&
        todayKey <= a.endsOn,
    );
    const partial = absent.filter((a) =>
      open.some((o) => a.start < o.end && o.start < a.end),
    );
    return {
      practitioner,
      hours: open.length > 0 ? rangesLabel(open) : null,
      partialAbsence:
        partial.length > 0 ? `ausente de ${rangesLabel(partial)}` : null,
      absentUntil: wholeDays?.endsOn ?? null,
      firstSlot:
        openHourSlots(
          {
            dateKey: todayKey,
            appointments: todayAppointments,
            schedule,
            practitionerIds: [practitioner.id],
          },
          durationMinutes,
        )[0] ?? null,
      total: own.length,
      done: own.filter((a) => a.status === "completed").length,
    };
  });
}

// Dónde están los pacientes de hoy en Inicio: a donde lleva la cifra «En sala
// de espera».
export const TODAY_PATIENTS_ID = "pacientes-de-hoy";

// Las cifras de arriba de Inicio. Solo datos que ya se tienen de hoy, y nada
// comparativo. La página decide qué ve cada perfil y aquí se cuenta.
export type DayFigureKey = "today" | "waiting" | "drafts" | "whatsapp";

export interface DayFigure {
  key: DayFigureKey;
  label: string;
  value: number;
  // Una frase corta que acompaña al número.
  hint?: string;
}

export function dayFigures({
  today,
  toSign,
  unread,
  showAgenda,
  showDrafts,
  clinicWide,
  now = new Date(),
}: {
  // Las citas de hoy que ve quien mira.
  today: DayAppointment[];
  // Los borradores que le toca firmar o, en «Toda la clínica», todos.
  toSign: { visitDate: string }[];
  // Novedades de WhatsApp sin leer; null si la clínica no lo usa.
  unread: number | null;
  // Sin acceso a la Agenda no hay citas que contar.
  showAgenda: boolean;
  // Recepción no ve borradores.
  showDrafts: boolean;
  clinicWide: boolean;
  now?: Date;
}): DayFigure[] {
  const figures: DayFigure[] = [];
  if (showAgenda) {
    const active = today.filter((a) => a.status !== "cancelled");
    const done = active.filter((a) => a.status === "completed").length;
    const next = active
      .filter((a) => a.status === "scheduled" || a.status === "confirmed")
      .filter((a) => Date.parse(a.scheduledAt) >= now.getTime())
      .sort(byTime)[0];
    const inGroup = (group: WaitingGroup) =>
      today.filter((a) => waitingGroup(a.status) === group).length;
    const inside = inGroup("inside");
    figures.push(
      {
        key: "today",
        label: "Citas de hoy",
        value: active.length,
        hint:
          done > 0
            ? `${done} ${done === 1 ? "atendida" : "atendidas"}`
            : next
              ? `La próxima, a las ${clinicTimeInputValue(next.scheduledAt)}`
              : undefined,
      },
      {
        key: "waiting",
        label: "En sala de espera",
        value: inGroup("waiting"),
        hint: inside > 0 ? `${inside} en consulta` : undefined,
      },
    );
  }
  if (showDrafts) {
    const oldest = oldestVisit(toSign);
    figures.push({
      key: "drafts",
      label: clinicWide ? "Borradores sin firmar" : "Borradores por firmar",
      value: toSign.length,
      // En «Toda la clínica» el más antiguo es lo destacado de al lado.
      hint:
        oldest && !clinicWide
          ? `El más antiguo, del ${formatInClinicTimeZone(oldest.visitDate, {
              day: "numeric",
              month: "long",
            })}`
          : undefined,
    });
  }
  if (unread !== null) {
    figures.push({
      key: "whatsapp",
      label: "WhatsApp sin leer",
      value: unread,
      hint: "Novedades de reservas",
    });
  }
  return figures;
}

// Con una sola cifra no hay resumen que hacer: ese dato va en «pendiente». Con
// el resumen a la vista, lo que ya cuenta no se repite más abajo.
export function showsFigures(figures: DayFigure[]): boolean {
  return figures.length >= 2;
}

// La consulta más antigua de una lista, por su fecha de visita.
export function oldestVisit<T extends { visitDate: string }>(
  entries: T[],
): T | null {
  return entries.length === 0
    ? null
    : entries.reduce((a, b) => (a.visitDate <= b.visitDate ? a : b));
}
