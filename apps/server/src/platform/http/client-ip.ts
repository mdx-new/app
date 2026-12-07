/**
 * Works out who is calling, for rate limits. A caller can write any "X-Forwarded-For"
 * header they like, so it is believed only as far as the operator's own proxies go.
 */
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

export const CLIENT_IP_HEADER = 'x-docs-client-ip';

export function clientIp(c: Context, trustedProxies: number): string {
  if (trustedProxies > 0) {
    const chain = (c.req.header('x-forwarded-for') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Each trusted proxy appended one entry; the one before them is the real caller.
    const address = chain[Math.max(chain.length - trustedProxies, 0)];
    if (address) return address;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/** A copy of the request carrying our own, unforgeable client-address header. */
export function withClientIp(c: Context, trustedProxies: number): Request {
  const request = new Request(c.req.raw);
  request.headers.set(CLIENT_IP_HEADER, clientIp(c, trustedProxies));
  return request;
}
