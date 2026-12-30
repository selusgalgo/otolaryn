import { BadRequestException } from '@nestjs/common';

// Un único formato para los teléfonos de los pacientes, el mismo que enseña
// la web (web/src/lib/phone.ts): los españoles como «+34 600 123 456» y los
// demás como «+» y sus cifras. Lo que no parece un teléfono (dos números en
// una celda del legado, una extensión) se guarda como llega: no se pierde
// nada ni se rechaza.
export function formatPhone(value: string): string {
  const trimmed = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return trimmed;
  let digits = trimmed.replace(/\D/g, '');
  let international = trimmed.startsWith('+');
  if (!international && digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  }
  if (!international && /^[6789]\d{8}$/.test(digits)) {
    digits = `34${digits}`;
    international = true;
  }
  if (!international || digits.length < 8) return trimmed;
  if (/^34[6789]\d{8}$/.test(digits)) {
    return `+34 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return `+${digits}`;
}

/** Para @Transform de class-transformer en los DTO de pacientes. */
export const toPhoneFormat = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? formatPhone(value) : value;

// Un teléfono a medias: menos cifras de las que tiene cualquiera (9 en España;
// con «+» y otro prefijo, 8 contándolo). Se cuentan las cifras, lleve lo que
// lleve alrededor: «600111222/910000000» o «954 123 456 ext. 4» siguen
// valiendo, pero «abc» o «6OO111222» (con letras O por ceros) no, porque no
// se podría llamar ni escribir a ese número.
export function isIncompletePhone(value: string): boolean {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') || digits.startsWith('00');
  if (!international) return digits.length < 9;
  const full = digits.replace(/^00/, '');
  return full.length < (full.startsWith('34') ? 11 : 8);
}

// Se usa para WhatsApp y sale en los PDF: uno a medias no sirve. Solo si
// cambia, para poder seguir editando las fichas antiguas que ya lo tienen así.
export function assertCompletePhone(
  value: string | null | undefined,
  previous: string | null | undefined,
  label = 'El teléfono',
): void {
  if (!value || formatPhone(value) === formatPhone(previous ?? '')) return;
  if (isIncompletePhone(value)) {
    throw new BadRequestException(
      `${label} está incompleto: revisa las cifras (si es de otro país empieza por + y su prefijo)`,
    );
  }
}
