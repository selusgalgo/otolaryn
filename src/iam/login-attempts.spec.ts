import { AttemptLimiter, ConcurrencyLimiter } from './login-attempts';

describe('AttemptLimiter', () => {
  let now = 0;
  const limiter = () =>
    new AttemptLimiter({ maxFailures: 3, windowMs: 1000 }, 100, () => now);

  beforeEach(() => {
    now = 0;
  });

  it('locks a key after maxFailures and unlocks after the window', () => {
    const l = limiter();
    l.registerFailure('a');
    l.registerFailure('a');
    expect(l.blockedForSeconds('a')).toBe(0);
    l.registerFailure('a');
    expect(l.blockedForSeconds('a')).toBe(1);
    expect(l.blockedForSeconds('b')).toBe(0);
    now = 1000;
    expect(l.blockedForSeconds('a')).toBe(0);
  });

  it('forgets failures older than the window', () => {
    const l = limiter();
    l.registerFailure('a');
    l.registerFailure('a');
    now = 1000;
    l.registerFailure('a');
    expect(l.blockedForSeconds('a')).toBe(0);
  });

  it('reset clears the count', () => {
    const l = limiter();
    l.registerFailure('a');
    l.registerFailure('a');
    l.reset('a');
    l.registerFailure('a');
    expect(l.blockedForSeconds('a')).toBe(0);
  });
});

describe('ConcurrencyLimiter', () => {
  it('never runs more than max tasks at once', async () => {
    const limiter = new ConcurrencyLimiter(2);
    let running = 0;
    let peak = 0;
    const task = () =>
      limiter.run(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
      });
    await Promise.all([task(), task(), task(), task(), task()]);
    expect(peak).toBe(2);
  });
});
