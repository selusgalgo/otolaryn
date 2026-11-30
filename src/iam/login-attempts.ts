// Login attempt limits (security audit, 30/11/2026). Login had no brake at
// all: any email or username could be guessed without limit, and every
// attempt runs an Argon2 verify of ~64 MB, so a burst of parallel logins
// could also exhaust the API's memory.
//
// In memory, like the SEPA RateLimiter: the API is a single process and a
// restart simply resets the counters, which is acceptable. The map is
// capped so inventing keys can't grow it without bound.

export interface AttemptLimits {
  maxFailures: number;
  windowMs: number;
}

interface Entry {
  failures: number;
  since: number;
  lockedUntil: number;
}

export class AttemptLimiter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly limits: AttemptLimits,
    private readonly maxKeys = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  // Seconds left until the key can try again; 0 if it isn't locked.
  blockedForSeconds(key: string): number {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    const now = this.now();
    if (entry.lockedUntil > now) {
      return Math.ceil((entry.lockedUntil - now) / 1000);
    }
    if (entry.lockedUntil !== 0 || now - entry.since >= this.limits.windowMs) {
      this.entries.delete(key);
    }
    return 0;
  }

  registerFailure(key: string): void {
    const now = this.now();
    let entry = this.entries.get(key);
    if (entry && entry.lockedUntil > now) return;
    if (
      !entry ||
      entry.lockedUntil !== 0 ||
      now - entry.since >= this.limits.windowMs
    ) {
      this.makeRoom(now);
      entry = { failures: 0, since: now, lockedUntil: 0 };
      this.entries.set(key, entry);
    }
    entry.failures += 1;
    if (entry.failures >= this.limits.maxFailures) {
      entry.lockedUntil = now + this.limits.windowMs;
    }
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private makeRoom(now: number): void {
    if (this.entries.size < this.maxKeys) return;
    for (const [key, entry] of this.entries) {
      const expired =
        entry.lockedUntil !== 0
          ? entry.lockedUntil <= now
          : now - entry.since >= this.limits.windowMs;
      if (expired) this.entries.delete(key);
    }
    for (const key of this.entries.keys()) {
      if (this.entries.size < this.maxKeys) break;
      this.entries.delete(key);
    }
  }
}

// Caps how many Argon2 verifies run at the same time; the rest wait.
export class ConcurrencyLimiter {
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      this.queue.shift()?.();
    }
  }
}

export function retryAfterText(seconds: number): string {
  return `${Math.max(1, Math.ceil(seconds / 60))} min`;
}
