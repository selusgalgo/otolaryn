import type { EntityManager } from 'typeorm';
import {
  type DaySchedule,
  groupByWeekday,
  type TimeSlot,
} from './schedule.util';

const DAY_NAMES = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];

// "09:00" → "9:00", como se dice.
const spoken = (time: string) => time.replace(/^0(\d)/, '$1');

// Dos tramos seguidos (09-12 y 12-15) son uno solo para quien lo lee.
function merged(slots: TimeSlot[]): TimeSlot[] {
  const result: TimeSlot[] = [];
  for (const slot of slots) {
    const last = result[result.length - 1];
    if (last?.endTime === slot.startTime) last.endTime = slot.endTime;
    else result.push({ ...slot });
  }
  return result;
}

// El horario de la clínica en una frase, para el mensaje de WhatsApp: «De
// lunes a viernes de 9:00 a 13:00 y de 16:00 a 20:00; sábado de 10:00 a
// 13:00». Los días seguidos con las mismas horas van juntos. Sin ningún día
// abierto, vacío.
export function clinicHoursText(days: DaySchedule[]): string {
  const open = days
    .map((day) => ({
      weekday: day.weekday,
      hours: merged(day.slots)
        .map((s) => `de ${spoken(s.startTime)} a ${spoken(s.endTime)}`)
        .join(' y '),
    }))
    .filter((day) => day.hours)
    .sort((a, b) => a.weekday - b.weekday);
  const groups: { from: number; to: number; hours: string }[] = [];
  for (const day of open) {
    const last = groups[groups.length - 1];
    if (last && last.hours === day.hours && last.to === day.weekday - 1)
      last.to = day.weekday;
    else groups.push({ from: day.weekday, to: day.weekday, hours: day.hours });
  }
  const text = groups
    .map(({ from, to, hours }) => {
      const when =
        from === to
          ? DAY_NAMES[from]
          : to === from + 1
            ? `${DAY_NAMES[from]} y ${DAY_NAMES[to]}`
            : `de ${DAY_NAMES[from]} a ${DAY_NAMES[to]}`;
      return `${when} ${hours}`;
    })
    .join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface ClinicContact {
  phone: string;
  hours: string;
}

// El teléfono (Datos de la clínica) y el horario real (Configuración →
// Horario) de la clínica.
export async function clinicContact(
  manager: EntityManager,
  tenantId: string,
): Promise<ClinicContact> {
  const [tenant] = await manager.query<{ phone: string | null }[]>(
    'SELECT phone FROM iam.tenants WHERE id = $1',
    [tenantId],
  );
  const rows = await manager.query<
    { weekday: number; startTime: string; endTime: string }[]
  >(
    'SELECT weekday, start_time AS "startTime", end_time AS "endTime" FROM iam.clinic_hours WHERE tenant_id = $1',
    [tenantId],
  );
  return {
    phone: tenant?.phone?.trim() ?? '',
    hours: clinicHoursText(groupByWeekday(rows)),
  };
}

// Lo que WhatsApp da como contacto de recepción: lo de la clínica, salvo que
// se haya escrito expresamente otro teléfono (receptionPhone) u otro horario
// (customReceptionHours con receptionHours).
export function receptionContact(
  features: {
    receptionPhone: string;
    receptionHours: string;
    customReceptionHours?: boolean;
  },
  clinic: ClinicContact,
): ClinicContact {
  return {
    phone: features.receptionPhone.trim() || clinic.phone,
    hours: features.customReceptionHours
      ? features.receptionHours.trim()
      : clinic.hours,
  };
}
