import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export interface ClientContext {
  ip: string | null;
  userAgent: string | null;
}

// Next.js calls this API from its own server, so without help every visitor
// would look like the Next server. It forwards the visitor's address and
// browser in X-Client-IP / X-Client-User-Agent (web/src/lib/client-headers.ts).
//
// The API is also public (api.medericloud.com, needed by Meta's webhooks), so
// anyone could send those headers themselves: pick a fresh X-Client-IP per
// request to dodge the per-address limits, or choose the address recorded as
// SEPA signing evidence. To stop that, the web app also sends
// X-Internal-Secret = INTERNAL_API_SECRET, and the forwarded headers are only
// believed when it matches. Without the secret the caller is identified by
// the connection itself.
//
// If INTERNAL_API_SECRET isn't configured the old behaviour (trust the
// headers) is kept so a deploy that hasn't set it yet doesn't lump every
// visitor under one address; main.ts warns about it at boot.
export function internalSecretConfigured(): boolean {
  return Boolean(process.env.INTERNAL_API_SECRET);
}

function headerValue(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

export function isTrustedInternalCaller(req: Request): boolean {
  const expected = process.env.INTERNAL_API_SECRET;
  if (!expected) return true;
  const given = headerValue(req, 'x-internal-secret');
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function clientContext(req: Request): ClientContext {
  const socketIp = req.socket.remoteAddress ?? null;
  const directUserAgent = headerValue(req, 'user-agent') ?? null;
  if (!isTrustedInternalCaller(req)) {
    return { ip: socketIp, userAgent: directUserAgent };
  }
  const candidate = headerValue(req, 'x-client-ip')?.split(',')[0]?.trim();
  const ip = candidate && isIP(candidate) ? candidate : socketIp;
  return {
    ip,
    userAgent: headerValue(req, 'x-client-user-agent') ?? directUserAgent,
  };
}
