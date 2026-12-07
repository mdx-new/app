/**
 * A small job queue kept in the same database, so self-hosting needs no Redis.
 * A worker "leases" a job; if it crashes, the lease runs out and the job is retried.
 */
import { sql } from 'kysely';
import type { DbHandle } from './db/index.ts';
import { newId } from './ids.ts';
import type { Logger } from './log.ts';

const LEASE_MS = 10 * 60_000;

export type JobHandler = (payload: unknown) => Promise<void>;

export function createJobs(handle: DbHandle, log: Logger) {
  const { db, kind } = handle;
  const handlers = new Map<string, JobHandler>();
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> | null = null;
  let stopped = true;

  async function enqueue(
    jobKind: string,
    payload: unknown,
    options: { uniqueKey?: string; delayMs?: number; maxAttempts?: number } = {},
  ): Promise<string> {
    const now = Date.now();
    const id = newId(now);
    if (options.uniqueKey) {
      // A finished job with the same key must not block a new one.
      await db
        .deleteFrom('job')
        .where('unique_key', '=', options.uniqueKey)
        .where('status', 'in', ['done', 'dead'])
        .execute();
    }
    await db
      .insertInto('job')
      .values({
        id,
        kind: jobKind,
        payload: JSON.stringify(payload),
        unique_key: options.uniqueKey ?? null,
        status: 'ready',
        attempts: 0,
        max_attempts: options.maxAttempts ?? 3,
        run_at: now + (options.delayMs ?? 0),
        lease_until: null,
        last_error: null,
        created_at: now,
      })
      .onConflict((c) => c.column('unique_key').doNothing())
      .execute();
    wake();
    return id;
  }

  async function claim() {
    const now = Date.now();
    // One statement picks and marks a job, so two workers cannot take the same one.
    const lock = kind === 'postgres' ? sql`for update skip locked` : sql``;
    const result = await sql<{
      id: string;
      kind: string;
      payload: string;
      attempts: number;
      max_attempts: number;
    }>`
      update job set status = 'running', attempts = attempts + 1, lease_until = ${now + LEASE_MS}
      where id = (
        select id from job
        where (status = 'ready' and run_at <= ${now}) or (status = 'running' and lease_until < ${now})
        order by run_at, id
        limit 1
        ${lock}
      )
      returning id, kind, payload, attempts, max_attempts
    `.execute(db);
    return result.rows[0] ?? null;
  }

  /** Runs one waiting job. Returns false when there was nothing to do. */
  async function runNext(): Promise<boolean> {
    const job = await claim();
    if (!job) return false;
    try {
      const handler = handlers.get(job.kind);
      if (!handler) throw new Error(`No handler for job "${job.kind}"`);
      await handler(JSON.parse(job.payload));
      await db
        .updateTable('job')
        .set({ status: 'done', lease_until: null })
        .where('id', '=', job.id)
        .execute();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const dead = job.attempts >= job.max_attempts;
      log.warn({ job: job.kind, attempt: job.attempts, error: message }, 'job failed');
      await db
        .updateTable('job')
        .set({
          status: dead ? 'dead' : 'ready',
          lease_until: null,
          last_error: message.slice(0, 2000),
          run_at: Date.now() + 2 ** job.attempts * 1000,
        })
        .where('id', '=', job.id)
        .execute();
    }
    return true;
  }

  function schedule(delay: number): void {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, delay);
    timer.unref();
  }

  function tick(): void {
    if (running) return;
    running = runNext()
      .then((worked) => schedule(worked ? 0 : 1000))
      .catch((error) => {
        log.error({ error: String(error) }, 'job loop error');
        schedule(5000);
      })
      .finally(() => {
        running = null;
      });
  }

  function wake(): void {
    if (!stopped && !running) schedule(0);
  }

  return {
    register(jobKind: string, handler: JobHandler) {
      handlers.set(jobKind, handler);
    },
    enqueue,
    runNext,
    /** Runs every job that is due now. Used by tests and one-off commands. */
    async drain(): Promise<void> {
      while (await runNext()) {
        /* keep going */
      }
    },
    start() {
      stopped = false;
      schedule(0);
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
export type Jobs = ReturnType<typeof createJobs>;
