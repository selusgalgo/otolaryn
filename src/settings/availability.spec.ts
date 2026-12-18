import {
  type Absence,
  type Availability,
  type SchedulePeriod,
  clinicLocalTime,
  effectiveDays,
  findUnavailability,
} from './availability';
import { assertWithinClinic, type DaySchedule } from './schedule.util';

// «09-13 16-20» el día indicado; el resto, cerrado.
function week(slotsByWeekday: Record<number, string>): DaySchedule[] {
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    slots: (slotsByWeekday[weekday]?.split(' ') ?? []).map((slot) => {
      const [startTime, endTime] = slot.split('-');
      return { startTime, endTime };
    }),
  }));
}

const SPLIT = '09:00-13:00 16:00-20:00';
const CLINIC = week({ 0: SPLIT, 1: SPLIT, 2: SPLIT, 3: SPLIT, 4: SPLIT });

function availability(
  own: Record<string, DaySchedule[]> = {},
  absences: Partial<Absence>[] = [],
  periods: Omit<SchedulePeriod, 'id'>[] = [],
): Availability {
  return {
    clinicDays: CLINIC,
    practitionerDays: new Map(Object.entries(own)),
    periods: periods.map((period, i) => ({ id: `p${i}`, ...period })),
    absences: absences.map((a) => ({
      practitionerId: null,
      startsOn: '2027-06-01',
      endsOn: '2027-06-01',
      startTime: null,
      endTime: null,
      ...a,
    })),
  };
}

// El 1 de junio de 2027 es martes, en horario de verano (UTC+2).
const at = (time: string, day = '2027-06-01') =>
  new Date(`${day}T${time}:00+02:00`);

describe('clinicLocalTime', () => {
  it('da el día y la hora de la clínica, no los de UTC', () => {
    expect(clinicLocalTime(new Date('2027-05-31T22:30:00Z'))).toEqual({
      dateKey: '2027-06-01',
      weekday: 1,
      minutes: 30,
    });
    expect(clinicLocalTime(new Date('2027-01-10T23:15:00Z'))).toEqual({
      dateKey: '2027-01-11',
      weekday: 0,
      minutes: 15,
    });
  });
});

describe('effectiveDays', () => {
  it('sin horario propio es el de la clínica', () => {
    expect(effectiveDays(availability(), 'a')).toEqual(CLINIC);
    expect(effectiveDays(availability(), null)).toEqual(CLINIC);
  });

  it('con fecha, usa el turno por fechas que la cubre, recortado', () => {
    const a = availability(
      { a: week({ 0: '09:00-13:00' }) },
      [],
      [
        {
          practitionerId: 'a',
          startsOn: '2027-06-01',
          endsOn: '2027-06-30',
          days: week({ 0: '15:00-21:00' }),
        },
      ],
    );
    expect(effectiveDays(a, 'a', '2027-06-14')[0].slots).toEqual([
      { startTime: '16:00', endTime: '20:00' },
    ]);
    expect(effectiveDays(a, 'a', '2027-07-05')[0].slots).toEqual([
      { startTime: '09:00', endTime: '13:00' },
    ]);
    expect(effectiveDays(a, 'a')[0].slots).toEqual([
      { startTime: '09:00', endTime: '13:00' },
    ]);
  });

  it('recorta el propio al de la clínica', () => {
    const own = { a: week({ 1: '08:00-17:00', 5: '09:00-13:00' }) };
    expect(effectiveDays(availability(own), 'a')).toEqual(
      week({ 1: '09:00-13:00 16:00-17:00' }),
    );
  });
});

describe('findUnavailability', () => {
  const find = (
    a: Availability,
    time: string,
    { id = 'a', duration = 30, day = '2027-06-01' } = {},
  ) => findUnavailability(a, id, at(time, day), duration);

  it('sin nada configurado solo manda el horario de la clínica', () => {
    expect(find(availability(), '09:00')).toBeNull();
    expect(find(availability(), '13:00')).toBeNull();
    expect(find(availability(), '14:00')).toBe('clinic-hours');
    expect(find(availability(), '10:00', { day: '2027-06-05' })).toBe(
      'clinic-hours',
    );
  });

  it('el horario propio solo afecta a su profesional', () => {
    const a = availability({ a: week({ 2: SPLIT }) });
    expect(find(a, '10:00')).toBe('practitioner-hours');
    expect(find(a, '10:00', { day: '2027-06-02' })).toBeNull();
    expect(find(a, '10:00', { id: 'b' })).toBeNull();
  });

  it('un turno por fechas sustituye al horario de siempre solo esos días', () => {
    const mornings = week({ 1: '09:00-13:00' });
    const afternoons = week({ 1: '16:00-20:00' });
    const a = availability(
      { a: mornings },
      [],
      [
        {
          practitionerId: 'a',
          startsOn: '2027-06-01',
          endsOn: '2027-06-30',
          days: afternoons,
        },
      ],
    );
    // En junio, de tardes.
    expect(find(a, '10:00')).toBe('practitioner-hours');
    expect(find(a, '17:00')).toBeNull();
    // En julio vuelve el de siempre (el 6 de julio de 2027 es martes).
    expect(find(a, '10:00', { day: '2027-07-06' })).toBeNull();
    expect(find(a, '17:00', { day: '2027-07-06' })).toBe('practitioner-hours');
    // No afecta a los demás.
    expect(find(a, '10:00', { id: 'b' })).toBeNull();
  });

  it('un turno por fechas vale aunque no tenga horario de siempre', () => {
    const a = availability(
      {},
      [],
      [
        {
          practitionerId: 'a',
          startsOn: '2027-06-01',
          endsOn: '2027-06-01',
          days: week({ 1: '16:00-20:00' }),
        },
      ],
    );
    expect(find(a, '10:00')).toBe('practitioner-hours');
    // Fuera del turno sigue el de la clínica.
    expect(find(a, '10:00', { day: '2027-06-08' })).toBeNull();
  });

  it('un día sin tramos en su turno por fechas no pasa consulta', () => {
    const a = availability(
      {},
      [],
      [
        {
          practitionerId: 'a',
          startsOn: '2027-06-01',
          endsOn: '2027-06-30',
          days: week({ 0: SPLIT }),
        },
      ],
    );
    expect(find(a, '10:00')).toBe('practitioner-hours');
  });

  it('la hora a la que termina también vale, como la de cierre', () => {
    const a = availability({ a: week({ 1: '09:00-11:00' }) });
    expect(find(a, '11:00')).toBeNull();
    expect(find(a, '11:15')).toBe('practitioner-hours');
  });

  it('una ausencia de varios días bloquea del primero al último', () => {
    const a = availability({}, [
      { practitionerId: 'a', startsOn: '2027-06-01', endsOn: '2027-06-03' },
    ]);
    expect(find(a, '10:00')).toBe('absence');
    expect(find(a, '10:00', { day: '2027-06-03' })).toBe('absence');
    expect(find(a, '10:00', { day: '2027-06-04' })).toBeNull();
    expect(find(a, '10:00', { id: 'b' })).toBeNull();
  });

  it('un cierre de la clínica afecta a todos', () => {
    const a = availability({}, [{}]);
    expect(find(a, '10:00')).toBe('closure');
    expect(find(a, '10:00', { id: 'b' })).toBe('closure');
  });

  it('una ausencia de horas solo bloquea lo que se solapa', () => {
    const a = availability({}, [
      { practitionerId: 'a', startTime: '10:00', endTime: '11:00' },
    ]);
    expect(find(a, '09:30')).toBeNull();
    expect(find(a, '09:45')).toBe('absence');
    expect(find(a, '10:30')).toBe('absence');
    expect(find(a, '11:00')).toBeNull();
  });

  it('quien se ausenta hasta el cierre no atiende a la hora de cierre', () => {
    const a = availability({}, [
      { practitionerId: 'a', startTime: '12:00', endTime: '13:00' },
    ]);
    expect(find(a, '13:00')).toBe('absence');
    expect(find(a, '16:00')).toBeNull();
  });
});

describe('assertWithinClinic', () => {
  it('acepta lo que cabe, también a caballo de dos tramos seguidos', () => {
    expect(() =>
      assertWithinClinic(week({ 1: '10:00-12:00' }), CLINIC),
    ).not.toThrow();
    expect(() =>
      assertWithinClinic(
        week({ 1: '10:00-14:00' }),
        week({ 1: '09:00-12:00 12:00-15:00' }),
      ),
    ).not.toThrow();
  });

  it('rechaza lo que se sale y dice cuándo abre la clínica', () => {
    expect(() =>
      assertWithinClinic(week({ 1: '10:00-14:00' }), CLINIC),
    ).toThrow(
      'El martes la clínica solo abre de 09:00 a 13:00 y de 16:00 a 20:00',
    );
    expect(() =>
      assertWithinClinic(week({ 5: '10:00-12:00' }), CLINIC),
    ).toThrow('La clínica no abre el sábado');
  });
});
