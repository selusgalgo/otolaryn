import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Códigos de 6 cifras que cambian cada 30 segundos (RFC 6238, SHA-1): lo que
// usan Google Authenticator, Microsoft Authenticator y las demás.

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;
// Se acepta también el código anterior y el siguiente: los relojes del móvil y
// del servidor no van a la par, y se tarda en teclearlo.
const WINDOW = 1;

export function toBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function newTotpSecret(): Buffer {
  return randomBytes(20);
}

export function totpCode(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** DIGITS).padStart(DIGITS, '0');
}

export function currentStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

// El paso al que corresponde el código, o null si no vale. Quien llama guarda
// ese paso para no aceptar el mismo código dos veces.
export function matchTotp(
  secret: Buffer,
  code: string,
  nowMs: number = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = currentStep(nowMs);
  let match: number | null = null;
  for (let step = now - WINDOW; step <= now + WINDOW; step++) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code)))
      match = step;
  }
  return match;
}

// Lo que lleva el QR: la app lo guarda como «Mederi (email)».
export function otpauthUri(secret: Buffer, account: string): string {
  const params = new URLSearchParams({
    secret: toBase32(secret),
    issuer: 'Mederi',
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${encodeURIComponent(`Mederi:${account}`)}?${params.toString()}`;
}
