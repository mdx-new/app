import { pino } from 'pino';

/** Structured logs on standard output. Secrets are removed even if one slips in. */
export function createLogger(level: string) {
  return pino({
    level,
    redact: {
      paths: [
        'token',
        'password',
        'secret',
        'apiKey',
        'authorization',
        'cookie',
        '*.token',
        '*.password',
        '*.apiKey',
      ],
      censor: '[hidden]',
    },
  });
}
export type Logger = ReturnType<typeof createLogger>;
