/** Talking to the server: one way to send a request and one shape of error. */
import type { ProblemBody } from '@mdxnew/api-contract';

export class ApiError extends Error {
  constructor(readonly problem: ProblemBody) {
    super(problem.detail);
  }
}

const OFFLINE = 'The server could not be reached. Check your connection and try again.';

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError({ status: 0, code: 'offline', detail: OFFLINE });
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(problemFrom(response.status, data));
  return data as T;
}

/** The API sends `detail`; the sign-in library sends `message`. */
function problemFrom(status: number, data: Partial<ProblemBody & { message: string }> | null): ProblemBody {
  const fallback =
    status === 429
      ? 'Too many tries. Wait a minute and try again.'
      : `The server answered with an error (${status}). Try again.`;
  return {
    ...data,
    status,
    code: data?.code ?? 'unknown',
    detail: data?.detail ?? data?.message ?? fallback,
  };
}

/**
 * Sends a request and reads the answer as it arrives, one event at a time.
 *
 * The server writes each event as `data: <json>` followed by a blank line, so the
 * buffer keeps a half-arrived line until the next read completes it. Passing a
 * signal ends the request, and with it the work the server was doing.
 */
async function* streamEvents<T>(
  method: string,
  path: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    // Stopping on purpose is not a failure; the screen decides what to say.
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError({ status: 0, code: 'offline', detail: OFFLINE });
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new ApiError(problemFrom(response.status, data));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf('\n\n');
      while (end !== -1) {
        for (const line of buffer.slice(0, end).split('\n')) {
          if (line.startsWith('data:')) yield JSON.parse(line.slice('data:'.length).trim()) as T;
        }
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf('\n\n');
      }
      if (done) break;
    }
  } finally {
    // Closing the reader is what tells the server to stop when the person stopped.
    await reader.cancel().catch(() => {});
  }
}

const v1 = (path: string) => `/api/v1${path}`;

export const api = {
  get: <T>(path: string) => request<T>('GET', v1(path)),
  post: <T>(path: string, body: unknown) => request<T>('POST', v1(path), body),
  /** A POST whose answer arrives in pieces, like an agent's run. */
  stream: <T>(path: string, body: unknown, signal?: AbortSignal) =>
    streamEvents<T>('POST', v1(path), body, signal),
  put: <T>(path: string, body: unknown) => request<T>('PUT', v1(path), body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', v1(path), body),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', v1(path), body),
};

/** Sign-in lives beside the API, not under it. */
export const auth = <T>(path: string, body: unknown) => request<T>('POST', `/_auth${path}`, body);
