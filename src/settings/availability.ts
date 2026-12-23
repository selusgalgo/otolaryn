import { EntityManager, MoreThanOrEqual } from 'typeorm';
import { ClinicHour } from '../iam/entities/clinic-hour.entity';
import { PractitionerHour } from '../iam/entities/practitioner-hour.entity';
import { PractitionerSchedulePeriod } from '../iam/entities/practitioner-schedule-period.entity';
import { ScheduleAbsence } from '../iam/entities/schedule-absence.entity';
import { DaySchedule, groupByWeekday, toHHMM } from './schedule.util';

// Cuándo se puede dar cita con alguien: el horario de la clínica, recortado al
// suyo si tiene uno propio (el del turno por fechas que cubre ese día o, si no,
// el de siempre), menos las ausencias. La misma regla está en la web
// (web/src/lib/occupancy.ts), que la usa para ofrecer las horas, y en la
// consulta de huecos de WhatsApp (WhatsappBookingService.candidates).

// The whole app is built for one clinic in Spain (Spanish UI, no
// per-tenant locale/timezone setting anywhere) — hardcoding this here
// mirrors that same assumption the frontend's calendar math already makes
// implicitly via the browser's own local clock. A serverless host commonly
// runs Node with TZ=UTC regardless of where the request came from, so
// Date#getHours()/getDay() can't be trusted here the way the frontend
// trusts them; Intl.DateTimeFormat with an explicit IANA zone sidesteps
// that (and handles the CET/CEST switch correctly, a fixed offset wouldn't).
const CLINIC_TIME_ZONE = 'Europe/Madrid';

const DAY_MINUTES = 24 * 60;

export interface Absence {
  // null: toda la clínica.
  practitionerId: string | null;
  startsOn: string;
  endsOn: string;
  startTime: string | null;
  endTime: string | null;
  // Nombre del festivo, si lo es. La Agenda lo enseña en ese día.
  holiday?: string | null;
}

// Un turno por fechas: del primer al último día, ambos incluidos, esa semana
// sustituye a su horario de siempre.
export interface SchedulePeriod {
  id: string;
  practitionerId: string;
  startsOn: string;
  endsOn: string;
  days: DaySchedule[];
}

export interface Availability {
  clinicDays: DaySchedule[];
  // Solo quien tiene horario de siempre propio, tal como se guardó (sin
  // recortar).
  practitionerDays: Map<string, DaySchedule[]>;
  // Los turnos por fechas que no han terminado, por orden de fecha.
  periods: SchedulePeriod[];
  absences: Absence[];
}

export type Unavailability =
  // Fuera del horario de la clínica.
  | 'clinic-hours'
  // Dentro del de la clínica, pero no del suyo.
  | 'practitioner-hours'
  // Ausencia de esa persona.
  | 'absence'
  // Festivo o cierre de toda la clínica.
  | 'closure';

interface MinuteRange {
  start: number;
  end: number;
}

// Día de calendario, día de la semana (0 = lunes) y minutos desde medianoche
// de un instante, en la clínica.
export function clinicLocalTime(date: Date): {
  dateKey: string;
  weekday: number;
  minutes: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
  return {
    dateKey,
    weekday: (new Date(`${dateKey}T00:00:00Z`).getUTCDay() + 6) % 7,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export async function loadAvailability(
  manager: EntityManager,
  tenantId: string,
  // Por defecto, las ausencias y los turnos por fechas que aún no han
  // terminado.
  absencesFrom = clinicLocalTime(new Date()).dateKey,
): Promise<Availability> {
  // Una detrás de otra: comparten la conexión de la petición.
  const clinicHours = await manager.find(ClinicHour, { where: { tenantId } });
  const practitionerHours = await manager.find(PractitionerHour, {
    where: { tenantId },
  });
  const periods = await manager.find(PractitionerSchedulePeriod, {
    where: { tenantId, endsOn: MoreThanOrEqual(absencesFrom) },
    order: { startsOn: 'ASC' },
  });
  const absences = await manager.find(ScheduleAbsence, {
    where: { tenantId, endsOn: MoreThanOrEqual(absencesFrom) },
    order: { startsOn: 'ASC', startTime: 'ASC' },
  });

  // Por profesional (horario de siempre) o por turno por fechas.
  const baseRows = new Map<string, PractitionerHour[]>();
  const periodRows = new Map<string, PractitionerHour[]>();
  for (const row of practitionerHours) {
    const [map, key] = row.periodId
      ? [periodRows, row.periodId]
      : [baseRows, row.userId];
    const rows = map.get(key);
    if (rows) rows.push(row);
    else map.set(key, [row]);
  }
  return {
    clinicDays: groupByWeekday(clinicHours),
    practitionerDays: new Map(
      [...baseRows].map(([id, rows]) => [id, groupByWeekday(rows)]),
    ),
    periods: periods.map((period) => ({
      id: period.id,
      practitionerId: period.userId,
      startsOn: period.startsOn,
      endsOn: period.endsOn,
      days: groupByWeekday(periodRows.get(period.id) ?? []),
    })),
    absences: absences.map((a) => ({
      practitionerId: a.userId,
      startsOn: a.startsOn,
      endsOn: a.endsOn,
      startTime: a.startTime && toHHMM(a.startTime),
      endTime: a.endTime && toHHMM(a.endTime),
      ...(a.holidayScope ? { holiday: a.reason } : {}),
    })),
  };
}

// El turno por fechas de alguien que cubre ese día, si lo hay.
export function periodOn(
  { periods }: Pick<Availability, 'periods'>,
  practitionerId: string | null,
  dateKey: string,
): SchedulePeriod | undefined {
  return periods.find(
    (period) =>
      period.practitionerId === practitionerId &&
      period.startsOn <= dateKey &&
      dateKey <= period.endsOn,
  );
}

// La semana en la que de verdad se le puede dar cita: si la clínica recorta su
// horario después de configurar el de alguien, manda el de la clínica. Con
// `dateKey`, la de ese día: la de su turno por fechas si cae en uno.
export function effectiveDays(
  availability: Availability,
  practitionerId: string | null,
  dateKey?: string,
): DaySchedule[] {
  const { clinicDays, practitionerDays } = availability;
  return clipToClinic(
    clinicDays,
    (dateKey && periodOn(availability, practitionerId, dateKey)?.days) ||
      (practitionerId ? practitionerDays.get(practitionerId) : undefined),
  );
}

// Un horario propio recortado al de la clínica; sin él, el de la clínica.
export function clipToClinic(
  clinicDays: DaySchedule[],
  own: DaySchedule[] | undefined,
): DaySchedule[] {
  if (!own) return clinicDays;
  return clinicDays.map(({ weekday, slots }) => ({
    weekday,
    slots: slots.flatMap((clinic) =>
      (own.find((day) => day.weekday === weekday)?.slots ?? [])
        .map((slot) => ({
          startTime:
            slot.startTime > clinic.startTime
              ? slot.startTime
              : clinic.startTime,
          endTime:
            slot.endTime < clinic.endTime ? slot.endTime : clinic.endTime,
        }))
        .filter((slot) => slot.startTime < slot.endTime),
    ),
  }));
}

function rangesOn(days: DaySchedule[], weekday: number): MinuteRange[] {
  return (days.find((day) => day.weekday === weekday)?.slots ?? []).map(
    (slot) => ({
      start: timeToMinutes(slot.startTime),
      end: timeToMinutes(slot.endTime),
    }),
  );
}

// Solo la hora de inicio tiene que caer dentro del tramo — una cita
// que empieza justo al cierre (p. ej. las 13:00 si la clínica cierra a
// las 13:00) es válida aunque termine después, a petición de la
// clínica.
function startsWithin(minutes: number, ranges: MinuteRange[]): boolean {
  return ranges.some(({ start, end }) => minutes >= start && minutes <= end);
}

// Por qué no se puede dar esa cita, o null si se puede. No mira si se solapa
// con otra: de eso se encarga la restricción de la base de datos.
export function findUnavailability(
  availability: Availability,
  practitionerId: string | null,
  scheduledAt: Date,
  durationMinutes: number,
): Unavailability | null {
  const { dateKey, weekday, minutes } = clinicLocalTime(scheduledAt);
  const end = minutes + durationMinutes;

  const blocks = availability.absences
    .filter(
      (a) =>
        (a.practitionerId === null || a.practitionerId === practitionerId) &&
        a.startsOn <= dateKey &&
        dateKey <= a.endsOn,
    )
    .map((a) => ({
      kind:
        a.practitionerId === null ? ('closure' as const) : ('absence' as const),
      start: a.startTime ? timeToMinutes(a.startTime) : 0,
      end: a.endTime ? timeToMinutes(a.endTime) : DAY_MINUTES,
    }));
  const overlapping = blocks.filter((b) => minutes < b.end && b.start < end);
  if (overlapping.length > 0) {
    return overlapping.some((b) => b.kind === 'closure')
      ? 'closure'
      : 'absence';
  }

  if (!startsWithin(minutes, rangesOn(availability.clinicDays, weekday))) {
    return 'clinic-hours';
  }
  const own = rangesOn(
    effectiveDays(availability, practitionerId, dateKey),
    weekday,
  );
  if (!startsWithin(minutes, own)) return 'practitioner-hours';

  // La hora de cierre solo vale si se sigue atendiendo hasta ella: quien se va
  // a las 12 no atiende a la 1 porque su tramo acabe a la 1.
  const leavesBefore = blocks.find(
    (b) =>
      b.end === minutes &&
      !own.some((range) => minutes >= range.start && minutes < range.end),
  );
  return leavesBefore?.kind ?? null;
}
