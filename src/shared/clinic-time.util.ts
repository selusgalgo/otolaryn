// Hora de pared de la clínica (Europe/Madrid) a instante UTC, sin depender de
// la zona del proceso: en producción la API corre en UTC, y `new Date(
// "2026-12-16T10:00:00")` se leería como las 10:00 UTC (11:00 en Madrid).
// La misma regla que clinicLocalToUtcIso en web/src/lib/clinic-time.ts.
export const CLINIC_TIME_ZONE = 'Europe/Madrid';

function offsetMinutesAt(instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asIfUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
  );
  return (asIfUtc - instant) / 60000;
}

// `date` "YYYY-MM-DD" y `time` "HH:MM". El desfase que cuenta es el del
// resultado, no el de la primera aproximación: el día que empieza el horario
// de verano, la 01:30 sigue siendo invierno (+1) aunque leída como UTC ya
// caiga en verano (+2).
export function clinicLocalToUtc(date: string, time: string): Date {
  const naiveUtc = Date.parse(`${date}T${time}:00.000Z`);
  const firstOffset = offsetMinutesAt(naiveUtc);
  const offset = offsetMinutesAt(naiveUtc - firstOffset * 60000);
  return new Date(naiveUtc - offset * 60000);
}
