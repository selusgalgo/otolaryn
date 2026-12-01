import { HttpException, HttpStatus } from '@nestjs/common';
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

const WINDOW_MS = 15 * 60 * 1000;

// 10 wrong passwords per account and 50 per client address every 15 minutes.
// The per-address cap is higher because a whole clinic usually shares one
// public IP.
const byIdentifier = new FailureCounter(10, WINDOW_MS);
const byIp = new FailureCounter(50, WINDOW_MS);
const passwordHashing = new Semaphore(4, 50);

export class LoginThrottle {
  constructor(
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
    // the per-account counter applies.
    const ipKey = ip;
    if (
      this.identifiers.isBlocked(idKey) ||
      (ipKey !== null && this.ips.isBlocked(ipKey))
    ) {
      throw TOO_MANY();
    }
    const ok = await this.hashing.run(check);
    if (ok) {
      this.identifiers.reset(idKey);
    } else {
      this.identifiers.recordFailure(idKey);
      if (ipKey !== null) this.ips.recordFailure(ipKey);
    }
    return ok;
  }
}

export const loginThrottle = new LoginThrottle();
