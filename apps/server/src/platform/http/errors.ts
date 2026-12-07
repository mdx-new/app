/**
 * Every error the API returns has the same shape (RFC 9457 "problem details"): a stable
 * code for programs and a sentence for people saying what to do.
 */
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export class Problem extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const notFound = (what = 'That page') => new Problem(404, 'not_found', `${what} was not found.`);
export const forbidden = (message = 'Your role does not allow this.') =>
  new Problem(403, 'forbidden', message);
export const unauthorized = () => new Problem(401, 'unauthorized', 'Sign in to continue.');
export const invalid = (message: string, extra?: Record<string, unknown>) =>
  new Problem(400, 'invalid_request', message, extra);
export const conflict = (message: string) => new Problem(409, 'conflict', message);

export function problemResponse(c: Context, problem: Problem): Response {
  return c.body(
    JSON.stringify({
      type: 'about:blank',
      title: problem.code,
      status: problem.status,
      code: problem.code,
      detail: problem.message,
      ...problem.extra,
    }),
    problem.status,
    { 'content-type': 'application/problem+json' },
  );
}
