import { newRecoveryCodes, recoveryCodeHash } from './recovery-codes.util';
import {
  currentStep,
  matchTotp,
  otpauthUri,
  toBase32,
  totpCode,
} from './totp.util';

// El secreto y los códigos de ejemplo del estándar (RFC 6238, apéndice B, con
// las 6 últimas cifras).
const SECRET = Buffer.from('12345678901234567890');

describe('TOTP', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('en el segundo %i da el código del estándar', (seconds, code) => {
    expect(totpCode(SECRET, currentStep(seconds * 1000))).toBe(code);
  });

  it('acepta el código anterior y el siguiente, no los de más allá', () => {
    const now = 1111111109_000;
    const step = currentStep(now);
    expect(matchTotp(SECRET, totpCode(SECRET, step), now)).toBe(step);
    expect(matchTotp(SECRET, totpCode(SECRET, step - 1), now)).toBe(step - 1);
    expect(matchTotp(SECRET, totpCode(SECRET, step + 1), now)).toBe(step + 1);
    expect(matchTotp(SECRET, totpCode(SECRET, step - 2), now)).toBeNull();
    expect(matchTotp(SECRET, totpCode(SECRET, step + 2), now)).toBeNull();
    expect(matchTotp(SECRET, '12345', now)).toBeNull();
    expect(matchTotp(SECRET, 'abcdef', now)).toBeNull();
  });

  it('el QR lleva el secreto en base32 y el nombre de la cuenta', () => {
    expect(toBase32(SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const uri = new URL(otpauthUri(SECRET, 'ana+1@prueba.test'));
    expect(uri.protocol).toBe('otpauth:');
    expect(decodeURIComponent(uri.pathname)).toContain(
      'Mederi:ana+1@prueba.test',
    );
    expect(uri.searchParams.get('secret')).toBe(toBase32(SECRET));
    expect(uri.searchParams.get('issuer')).toBe('Mederi');
  });
});

describe('códigos de recuperación', () => {
  it('son 10, distintos y sin caracteres que se confundan', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/);
    }
  });

  it('valen escritos sin guiones o en minúsculas, y solo para su usuario', () => {
    const hash = recoveryCodeHash('u1', 'ABCD-EFGH-JKMN');
    expect(recoveryCodeHash('u1', ' abcd efgh jkmn ')).toBe(hash);
    expect(recoveryCodeHash('u2', 'ABCD-EFGH-JKMN')).not.toBe(hash);
  });
});
