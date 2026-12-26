import { toVisitDate } from '../clinical-entries/clinical-entries.service';
import { clinicLocalToUtc } from './clinic-time.util';

describe('clinicLocalToUtc', () => {
  it.each([
    ['invierno', '2026-12-16', '22:35', '2026-12-16T21:35:00.000Z'],
    ['verano', '2026-07-16', '22:35', '2026-07-16T20:35:00.000Z'],
    ['23:30 de invierno', '2026-12-16', '23:30', '2026-12-16T22:30:00.000Z'],
    // 29/03/2026: a las 02:00 pasan a ser las 03:00.
    [
      'antes del cambio a verano',
      '2026-03-29',
      '01:30',
      '2026-03-29T00:30:00.000Z',
    ],
    [
      'después del cambio a verano',
      '2026-03-29',
      '03:30',
      '2026-03-29T01:30:00.000Z',
    ],
    // 25/10/2026: a las 03:00 vuelven a ser las 02:00.
    [
      'antes del cambio a invierno',
      '2026-10-25',
      '01:30',
      '2026-10-24T23:30:00.000Z',
    ],
    [
      'después del cambio a invierno',
      '2026-10-25',
      '03:30',
      '2026-10-25T02:30:00.000Z',
    ],
  ])('%s: %s %s es %s', (_, date, time, expected) => {
    expect(clinicLocalToUtc(date, time).toISOString()).toBe(expected);
  });
});

describe('toVisitDate', () => {
  it('una fecha sin hora (importación) queda a las 10:00 de la clínica', () => {
    expect(toVisitDate('2026-12-16').toISOString()).toBe(
      '2026-12-16T09:00:00.000Z',
    );
    expect(toVisitDate('2026-07-16').toISOString()).toBe(
      '2026-07-16T08:00:00.000Z',
    );
  });

  it('un instante con hora pasa tal cual', () => {
    expect(toVisitDate('2026-12-16T21:35:00.000Z').toISOString()).toBe(
      '2026-12-16T21:35:00.000Z',
    );
  });
});
