import { HttpException } from '@nestjs/common';
import {
  FailureCounter,
  LoginThrottle,
  Semaphore,
  addressKey,
} from './login-throttle';

describe('LoginThrottle', () => {
  const make = () =>
    new LoginThrottle(
      new FailureCounter(3, 60_000),
      new FailureCounter(6, 60_000),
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
      throttle.attempt('ana@clinica.es', '1.1.1.1', check),
    ).rejects.toBeInstanceOf(HttpException);
    expect(check).not.toHaveBeenCalled();
  });

  it("does not lock the owner out because of someone else's failures", async () => {
    const throttle = make();
    for (let i = 0; i < 3; i++) {
      await throttle.attempt('ana', '6.6.6.6', () => Promise.resolve(false));
    }
    await expect(
      throttle.attempt('ana', '1.1.1.1', () => Promise.resolve(true)),
    ).resolves.toBe(true);
    // The owner's success doesn't unblock the other address.
    await expect(
      throttle.attempt('ana', '6.6.6.6', () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('blocks an account guessed from many addresses', async () => {
    const throttle = make();
    for (let i = 0; i < 6; i++) {
      await throttle.attempt('ana', `10.0.0.${i}`, () =>
        Promise.resolve(false),
      );
    }
    await expect(
      throttle.attempt('ana', '10.0.1.1', () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('blocks an account with no address at the stricter limit', async () => {
    const throttle = make();
    for (let i = 0; i < 3; i++) {
      await throttle.attempt('account:1', null, () => Promise.resolve(false));
    }
    await expect(
      throttle.attempt('account:1', null, () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(HttpException);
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

describe('addressKey', () => {
  it('groups IPv6 addresses by connection and leaves IPv4 alone', () => {
    expect(addressKey('2001:db8:0:1::5')).toBe('2001:db8:0:1::/64');
    expect(addressKey('2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd')).toBe(
      '2001:db8:0:1::/64',
    );
    expect(addressKey('2001:db8:0:2::5')).not.toBe(
      addressKey('2001:db8:0:1::5'),
    );
    expect(addressKey('::1')).toBe('0:0:0:0::/64');
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7');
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
