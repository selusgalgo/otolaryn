import { HttpException } from '@nestjs/common';
import { FailureCounter, LoginThrottle, Semaphore } from './login-throttle';

describe('LoginThrottle', () => {
  const make = () =>
    new LoginThrottle(
      new FailureCounter(3, 60_000),
      new FailureCounter(5, 60_000),
      new Semaphore(2, 10),
    );

  it('blocks an account after repeated failures, without checking the password', async () => {
    const throttle = make();
    for (let i = 0; i < 3; i++) {
      await expect(
        throttle.attempt('Ana@Clinica.es', '1.1.1.1', () =>
          Promise.resolve(false),
        ),
      ).resolves.toBe(false);
    }
    const check = jest.fn(() => Promise.resolve(true));
    await expect(
      throttle.attempt('ana@clinica.es', '2.2.2.2', check),
    ).rejects.toBeInstanceOf(HttpException);
    expect(check).not.toHaveBeenCalled();
  });

  it('blocks an address that fails across many accounts', async () => {
    const throttle = make();
    for (let i = 0; i < 5; i++) {
      await throttle.attempt(`user${i}`, '9.9.9.9', () =>
        Promise.resolve(false),
      );
    }
    await expect(
      throttle.attempt('someone-else', '9.9.9.9', () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(HttpException);
    await expect(
      throttle.attempt('someone-else', '8.8.8.8', () => Promise.resolve(true)),
    ).resolves.toBe(true);
  });

  it('clears the account counter on success', async () => {
    const throttle = make();
    await throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(false));
    await throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(false));
    await throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(true));
    await throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(false));
    await throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(false));
    await expect(
      throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(true)),
    ).resolves.toBe(true);
  });

  it('ignores the address counter when no address is given', async () => {
    const throttle = make();
    for (let i = 0; i < 10; i++) {
      await throttle.attempt(`account:${i}`, null, () =>
        Promise.resolve(false),
      );
    }
    await expect(
      throttle.attempt('account:new', null, () => Promise.resolve(true)),
    ).resolves.toBe(true);
  });
});

describe('Semaphore', () => {
  it('runs at most `max` tasks at once and rejects past the queue', async () => {
    const sem = new Semaphore(1, 1);
    let release!: () => void;
    const first = sem.run(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const second = sem.run(() => Promise.resolve('second'));
    await expect(
      sem.run(() => Promise.resolve('third')),
    ).rejects.toBeInstanceOf(HttpException);
    release();
    await first;
    await expect(second).resolves.toBe('second');
  });
});
