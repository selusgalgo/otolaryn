import { BadRequestException } from '@nestjs/common';
import { clinicLocalTime } from '../settings/availability';

// Una errata en el año (2030 por 1930) dejaba al paciente con «-4 años». Solo
// si cambia, para poder seguir editando las fichas antiguas que ya la tienen
// así. `previous` es null en un alta.
export function assertBirthDate(
  value: string | null | undefined,
  previous: string | null,
  now: Date = new Date(),
): void {
  const day = value?.slice(0, 10);
  if (!day || day === previous?.slice(0, 10)) return;
  if (day > clinicLocalTime(now).dateKey) {
    throw new BadRequestException(
      'La fecha de nacimiento no puede ser posterior a hoy',
    );
  }
}
