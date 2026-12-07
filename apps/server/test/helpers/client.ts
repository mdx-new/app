/** A tiny browser-like client: remembers cookies per host and speaks to the app directly. */
import type { App } from '../../src/app.ts';

export const ADMIN = 'http://admin.localhost:3000';
export const DOCS = 'http://docs.localhost:3000';
let nextClient = 1;

export function createClient(app: App['app']) {
  const jars = new Map<string, Map<string, string>>();
  const address = `10.${nextClient >> 8}.${nextClient++ & 255}.1`;

  async function request(url: string, init: RequestInit & { json?: unknown } = {}) {
    const { host, origin } = new URL(url);
    const headers = new Headers(init.headers);
    headers.set('host', host);
    if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', address);
    const jar = jars.get(host) ?? new Map<string, string>();
    jars.set(host, jar);
    if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const method = init.method ?? 'GET';
    if (method !== 'GET' && !headers.has('origin')) headers.set('origin', origin);
    let body = init.body;
    if (init.json !== undefined) {
      headers.set('content-type', 'application/json');
      body = JSON.stringify(init.json);
    }
    const response = await app.request(url, { ...init, method, headers, body, redirect: 'manual' });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const at = pair!.indexOf('=');
      const name = pair!.slice(0, at);
      const value = pair!.slice(at + 1);
      if (value && !/max-age=0/i.test(cookie)) jar.set(name, value);
      else jar.delete(name);
    }
    return response;
  }

  async function json<T = Record<string, never>>(url: string, init: RequestInit & { json?: unknown } = {}) {
    const response = await request(url, init);
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : null) as T,
      headers: response.headers,
    };
  }

  /** Follows a sign-in link from an email or from setup. */
  async function open(link: string) {
    return request(link);
  }

  return { request, json, open, jars };
}

export function linkIn(text: string): string {
  const match = text.match(/https?:\/\/\S+/);
  if (!match) throw new Error(`No link in: ${text}`);
  return match[0];
}
