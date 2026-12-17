import {
  CATALOG_YEARS,
  HOLIDAY_REGIONS,
  isHolidayRegion,
  officialHolidays,
} from './spain-holidays';

describe('calendario oficial de festivos', () => {
  it('cubre 2026 y 2027 y las 19 comunidades y ciudades autónomas', () => {
    expect(CATALOG_YEARS).toEqual(expect.arrayContaining([2026, 2027]));
    expect(HOLIDAY_REGIONS).toHaveLength(19);
    expect(isHolidayRegion('MD')).toBe(true);
    expect(isHolidayRegion('XX')).toBe(false);
  });

  it('sin comunidad, solo los que rigen en todas', () => {
    const national = officialHolidays(null, '2026-01-01').filter((h) =>
      h.date.startsWith('2026'),
    );
    expect(national.map((h) => h.date)).toEqual([
      '2026-01-01',
      '2026-01-06',
      '2026-04-03',
      '2026-05-01',
      '2026-08-15',
      '2026-10-12',
      '2026-12-08',
      '2026-12-25',
    ]);
    expect(national.every((h) => h.scope === 'national')).toBe(true);
  });

  it('con comunidad, también los suyos, y solo desde la fecha pedida', () => {
    const madrid = officialHolidays('MD', '2026-12-17');
    expect(madrid[0]).toEqual({
      date: '2026-12-25',
      name: 'Natividad del Señor',
      scope: 'national',
    });
    expect(madrid).toContainEqual({
      date: '2027-03-19',
      name: 'San José',
      scope: 'regional',
    });
    expect(madrid.every((h) => h.date >= '2026-12-17')).toBe(true);
    // El 2 de mayo de 2027 cae en domingo: Madrid no lo traslada.
    expect(madrid.some((h) => h.date === '2027-05-02')).toBe(false);
  });
});
