import { createHash, randomInt } from 'node:crypto';

// Sin 0/O ni 1/I/L, que se confunden al copiarlos de un papel.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

function newRecoveryCode(): string {
  const chars = Array.from(
    { length: 12 },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
}

// Se guarda solo la huella. Basta SHA-256: el código es aleatorio y largo, no
// una contraseña que se pueda adivinar. Da igual cómo se escriba (guiones,
// espacios o minúsculas).
export function recoveryCodeHash(userId: string, code: string): string {
  const normal = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(`${userId}:${normal}`).digest('hex');
}
