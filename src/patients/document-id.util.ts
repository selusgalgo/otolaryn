import { isValidDniOrNie } from '../sepa/sepa-validation.util';

// Para comparar y validar: sin espacios, puntos ni guiones, en mayúsculas
// («12.345.678-z» es «12345678Z»).
export function compactDocumentId(value: string | null | undefined): string {
  return (value ?? '').replace(/[\s.-]/g, '').toUpperCase();
}

/**
 * El error de un documento con forma de DNI o NIE cuya letra no cuadra, o
 * null. Cualquier otro documento (pasaporte, documento extranjero) se
 * acepta tal cual: solo se comprueba lo que seguro es un DNI o un NIE.
 */
export function documentIdLetterError(
  value: string | null | undefined,
): string | null {
  const id = compactDocumentId(value);
  // DNI antiguo escrito sin el cero de delante: 1234567L es 01234567L.
  if (/^\d{7,8}[A-Z]$/.test(id)) {
    return isValidDniOrNie(id.padStart(9, '0'))
      ? null
      : 'La letra del documento no corresponde a ese DNI. Revisa el número y la letra.';
  }
  if (/^[XYZ]\d{7}[A-Z]$/.test(id)) {
    return isValidDniOrNie(id)
      ? null
      : 'La letra del documento no corresponde a ese NIE. Revisa el número y la letra.';
  }
  return null;
}
