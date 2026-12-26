import { BadRequestException } from '@nestjs/common';
import { assertBirthDate } from './birth-date.util';

describe('assertBirthDate', () => {
  // Las 00:30 del día 27 en Madrid; en UTC aún es 26.
  const now = new Date('2026-12-26T23:30:00Z');

  it('rechaza una fecha futura y admite la de hoy en la clínica', () => {
    expect(() => assertBirthDate('2026-12-28', null, now)).toThrow(
      BadRequestException,
    );
    expect(() => assertBirthDate('2026-12-27', null, now)).not.toThrow();
    expect(() => assertBirthDate('1984-05-04', null, now)).not.toThrow();
  });

  it('sin fecha no hay nada que comprobar', () => {
    expect(() => assertBirthDate(undefined, null, now)).not.toThrow();
    expect(() => assertBirthDate(null, '1984-05-04', now)).not.toThrow();
  });

  it('una ficha antigua que ya la tenía futura se puede seguir editando', () => {
    expect(() =>
      assertBirthDate('2030-05-04', '2030-05-04', now),
    ).not.toThrow();
    expect(() => assertBirthDate('2031-05-04', '2030-05-04', now)).toThrow(
      BadRequestException,
    );
  });
});
