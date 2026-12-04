import { HttpException, HttpStatus } from '@nestjs/common';
import { isIPv6 } from 'node:net';
import { evictOldest } from '../sepa/sepa-signing.util';

// Brute-force protection for password checks (login and "change my
// password"). In memory, like the SEPA RateLimiter: production runs a single
// backend process, so there is nothing to share across instances.

const TOO_MANY = () =>
  new HttpException(
    'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.',
    HttpStatus.TOO_MANY_REQUESTS,
  );

// Counts failures only, so people who type their password right are never
// slowed down. A key is blocked once it reaches `max` failures inside the
// window; a success clears it.
export class FailureCounter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  private recent(key: string, now: number): number[] {
    const times = (this.failures.get(key) ?? []).filter(
      (t) => now - t < this.windowMs,
    );
    if (times.length) this.failures.set(key, times);
    else this.failures.delete(key);
    return times;
  }

  isBlocked(key: string, now: number = Date.now()): boolean {
    return this.recent(key, now).length >= this.max;
  }

  recordFailure(key: string, now: number = Date.now()): void {
    const times = this.recent(key, now);
    times.push(now);
    this.failures.set(key, times);
    if (this.failures.size > 10_000) this.sweep(now);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  // Same bounds as RateLimiter: a full scan at most once a second, and a
  // hard cap so a flood of distinct keys can't grow the map without limit.
  private lastSweep = 0;

  private sweep(now: number): void {
    if (now - this.lastSweep >= 1000) {
      this.lastSweep = now;
      for (const [key, times] of this.failures) {
        if (times.every((t) => now - t >= this.windowMs)) {
          this.failures.delete(key);
        }
      }
    }
    evictOldest(this.failures, 50_000);
  }
}

// argon2.verify with this app's parameters takes 64 MiB and a few hundred ms
// of CPU, and login runs it before knowing who the caller is. Without a cap
// a few dozen parallel requests exhaust the server's memory. Extra callers
// wait in a short queue; past that they get a 429 instead of piling up.
export class Semaphore {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(
    private readonly max: number,
    private readonly maxQueue: number,
  ) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      if (this.waiting.length >= this.maxQueue) throw TOO_MANY();
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active++;
    }
    try {
      return await fn();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}

// One IPv6 connection owns a whole /64, so counting single addresses would
// let it start over at will: the first four groups identify it.
export function addressKey(ip: string): string {
  if (!isIPv6(ip) || ip.includes('.')) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : [];
    while (groups.length + end.length < 8) groups.push('0');
    groups.push(...end);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

const WINDOW_MS = 15 * 60 * 1000;

// Wrong passwords allowed every 15 minutes:
// - 10 per account from one address. Counted per address so that someone who
//   only knows a colleague's email can't lock them out from elsewhere.
// - 100 per account from everywhere, against guessing spread over many
//   addresses.
// - 50 per address across accounts; higher than 10 because a whole clinic
//   usually shares one public IP.
const byIdentifierAndIp = new FailureCounter(10, WINDOW_MS);
const byIdentifier = new FailureCounter(100, WINDOW_MS);
const byIp = new FailureCounter(50, WINDOW_MS);
const passwordHashing = new Semaphore(4, 50);

export class LoginThrottle {
  constructor(
    private readonly identifiersByIp: FailureCounter = byIdentifierAndIp,
    private readonly identifiers: FailureCounter = byIdentifier,
    private readonly ips: FailureCounter = byIp,
    private readonly hashing: Semaphore = passwordHashing,
  ) {}

  /**
   * Runs `check` (which must resolve true when the password is right) under
   * the brute-force limits. Throws 429 when the account or address is
   * currently blocked; the password is not even checked then, so guessing
   * stays blocked too.
   */
  async attempt(
    identifier: string,
    ip: string | null,
    check: () => Promise<boolean>,
  ): Promise<boolean> {
    const idKey = identifier.trim().toLowerCase();
    // No address (e.g. "change my password", keyed by account only): only
    // the per-account counters apply.
    const ipKey = ip === null ? null : addressKey(ip);
    const pairKey = JSON.stringify([idKey, ipKey]);
    if (
      this.identifiersByIp.isBlocked(pairKey) ||
      this.identifiers.isBlocked(idKey) ||
      (ipKey !== null && this.ips.isBlocked(ipKey))
    ) {
      throw TOO_MANY();
    }
    const ok = await this.hashing.run(check);
    if (ok) {
      // Only this address: the owner signing in must not give a fresh start
      // to whoever is guessing from elsewhere.
      this.identifiersByIp.reset(pairKey);
    } else {
      this.identifiersByIp.recordFailure(pairKey);
      this.identifiers.recordFailure(idKey);
      if (ipKey !== null) this.ips.recordFailure(ipKey);
    }
    return ok;
  }
}

export const loginThrottle = new LoginThrottle();
