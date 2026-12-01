import type { Request } from 'express';
import { clientContext } from './client-context';

const req = (headers: Record<string, string>, remote = '127.0.0.1') =>
  ({ headers, socket: { remoteAddress: remote } }) as unknown as Request;

describe('clientContext', () => {
  const original = process.env.INTERNAL_API_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.INTERNAL_API_SECRET;
    else process.env.INTERNAL_API_SECRET = original;
  });

  it('ignores forwarded headers without the internal secret', () => {
    process.env.INTERNAL_API_SECRET = 's3cret-value';
    const ctx = clientContext(
      req({ 'x-client-ip': '6.6.6.6', 'user-agent': 'curl' }),
    );
    expect(ctx).toEqual({ ip: '127.0.0.1', userAgent: 'curl' });
  });

  it('ignores them with a wrong secret', () => {
    process.env.INTERNAL_API_SECRET = 's3cret-value';
    const ctx = clientContext(
      req({ 'x-client-ip': '6.6.6.6', 'x-internal-secret': 'guess' }),
    );
    expect(ctx.ip).toBe('127.0.0.1');
  });

  it('trusts them from the web app', () => {
    process.env.INTERNAL_API_SECRET = 's3cret-value';
    const ctx = clientContext(
      req({
        'x-client-ip': '5.5.5.5',
        'x-client-user-agent': 'Firefox',
        'x-internal-secret': 's3cret-value',
      }),
    );
    expect(ctx).toEqual({ ip: '5.5.5.5', userAgent: 'Firefox' });
  });

  it('keeps the old behaviour while no secret is configured', () => {
    delete process.env.INTERNAL_API_SECRET;
    expect(clientContext(req({ 'x-client-ip': '5.5.5.5' })).ip).toBe('5.5.5.5');
  });
});
