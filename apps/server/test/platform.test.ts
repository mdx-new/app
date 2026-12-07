import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig } from '../src/platform/config.ts';
import { openDatabase } from '../src/platform/db/index.ts';
import { migrate } from '../src/platform/db/migrations.ts';
import { newId } from '../src/platform/ids.ts';
import { createJobs } from '../src/platform/jobs.ts';
import { createLogger } from '../src/platform/log.ts';
import { hit } from '../src/platform/ratelimit.ts';
import { checkPassword, createSecretBox, hashPassword } from '../src/platform/secrets.ts';
import { fileStore, s3Store } from '../src/platform/storage.ts';

const SECRET = 'x'.repeat(40);
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'docs-platform-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('record ids', () => {
  it('sort in the order they were made, even within one millisecond', () => {
    const made = Array.from({ length: 20_000 }, () => newId());
    expect([...made].sort()).toEqual(made);
    expect(new Set(made).size).toBe(made.length);
    expect(made[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('configuration', () => {
  it('refuses a missing or short secret with a fix', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ APP_SECRET: 'short' })).toThrow(/openssl rand/);
  });

  it('notices when readers and admins share an address', () => {
    expect(loadConfig({ APP_SECRET: SECRET }).singleOrigin).toBe(true);
    const split = loadConfig({
      APP_SECRET: SECRET,
      DOCS_URL: 'https://docs.example.com/',
      ADMIN_URL: 'https://admin.example.com',
    });
    expect(split.singleOrigin).toBe(false);
    expect(split.docsUrl).toBe('https://docs.example.com');
  });

  it('treats an empty setting as not set, as Docker Compose and .env files write them', () => {
    const config = loadConfig({
      APP_SECRET: SECRET,
      ADMIN_URL: '',
      DOCS_URL: '',
      DATABASE_URL: '',
      PORT: '',
      MAIL_TO_LOG: '',
      GITHUB_APP_ID: '',
    });
    expect(config.adminUrl).toBe('http://localhost:3000');
    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBeNull();
    expect(config.github).toBeNull();
  });

  it('requires all GitHub App settings together', () => {
    expect(() => loadConfig({ APP_SECRET: SECRET, GITHUB_APP_ID: '1' })).toThrow(/GITHUB_WEBHOOK_SECRET/);
  });
});

describe('secrets', () => {
  const box = createSecretBox(SECRET);

  it('encrypts and decrypts, and detects tampering', () => {
    const sealed = box.encrypt('sk-test-123');
    expect(sealed).not.toContain('sk-test-123');
    expect(box.decrypt(sealed)).toBe('sk-test-123');
    expect(() => box.decrypt(`${sealed.slice(0, -4)}AAAA`)).toThrow();
    expect(() => createSecretBox('y'.repeat(40)).decrypt(sealed)).toThrow();
  });

  it('signs cookie values', () => {
    const signed = box.sign('project:1');
    expect(box.verify(signed)).toBe('project:1');
    expect(box.verify(`${signed}x`)).toBeNull();
  });

  it('hashes passwords slowly with a salt', async () => {
    const first = await hashPassword('correct horse');
    expect(first).not.toBe(await hashPassword('correct horse'));
    expect(await checkPassword('correct horse', first)).toBe(true);
    expect(await checkPassword('wrong', first)).toBe(false);
  });
});

describe('storage', () => {
  it('stores by fingerprint and refuses anything that could escape the folder', async () => {
    const store = fileStore(path.join(dir, 'blobs'));
    const hash = await store.put('hello');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await store.get(hash))?.toString()).toBe('hello');
    await expect(async () => store.get('../../etc/passwd')).rejects.toThrow(/fingerprint/);
    await store.delete(hash);
    expect(await store.get(hash)).toBeNull();
  });

  it('talks to an S3-compatible service with signed requests', async () => {
    const objects = new Map<string, Uint8Array>();
    const seen: string[] = [];
    const store = s3Store(
      's3://bucket/prefix?endpoint=http://s3.test&region=auto',
      { accessKeyId: 'id', secretAccessKey: 'key' },
      async (request) => {
        seen.push(request.headers.get('authorization') ?? '');
        const key = new URL(request.url).pathname;
        if (request.method === 'PUT') objects.set(key, new Uint8Array(await request.arrayBuffer()));
        if (request.method === 'DELETE') objects.delete(key);
        const body = objects.get(key);
        if (request.method === 'GET')
          return body ? new Response(body.slice()) : new Response(null, { status: 404 });
        return new Response(null, { status: request.method === 'HEAD' && !body ? 404 : 200 });
      },
    );
    const hash = await store.put('from s3');
    expect([...objects.keys()]).toEqual([`/bucket/prefix/${hash}`]);
    expect((await store.get(hash))?.toString()).toBe('from s3');
    expect(seen.every((header) => header.startsWith('AWS4-HMAC-SHA256'))).toBe(true);
    await store.delete(hash);
    expect(await store.has(hash)).toBe(false);
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/** The same behaviour must hold on both databases (architecture/03-monorepo.md §4). */
describe.each(['sqlite', 'postgres'] as const)('database behaviour on %s', (kind) => {
  let postgres: EmbeddedPostgres | null = null;
  let handle: ReturnType<typeof openDatabase>;
  let databaseUrl: string | null = null;

  beforeAll(async () => {
    if (kind === 'postgres') {
      const port = await freePort();
      postgres = new EmbeddedPostgres({
        databaseDir: path.join(dir, 'pg'),
        port,
        user: 'docs',
        password: 'docs-test',
        persistent: false,
        onLog: () => {},
        onError: () => {},
      });
      await postgres.initialise();
      await postgres.start();
      await postgres.createDatabase('docs');
      databaseUrl = `postgres://docs:docs-test@127.0.0.1:${port}/docs`;
    }
    handle = openDatabase({ databaseUrl, dataDir: path.join(dir, `data-${kind}`) });
    await migrate(handle.db as never);
  }, 120_000);

  afterAll(async () => {
    await handle?.close();
    await postgres?.stop();
  });

  it('runs migrations more than once without harm', async () => {
    await migrate(handle.db as never);
  });

  it.runIf(kind === 'postgres')('carries on after the database drops its connections', async () => {
    const lost: Error[] = [];
    const other = openDatabase({ databaseUrl, dataDir: dir }, (error) => lost.push(error));
    await sql`select 1`.execute(other.db);
    await sql`select pg_terminate_backend(pid) from pg_stat_activity
      where datname = current_database() and pid <> pg_backend_pid()`.execute(handle.db);
    await vi.waitFor(() => expect(lost).not.toHaveLength(0));
    await sql`select 1`.execute(other.db);
    await other.close();
  });

  it('runs jobs once, retries failures and gives up after the limit', async () => {
    const jobs = createJobs(handle, createLogger('silent'));
    const done: unknown[] = [];
    jobs.register('ok', async (payload) => {
      done.push(payload);
    });
    jobs.register('bad', async () => {
      throw new Error('nope');
    });

    await jobs.enqueue('ok', { n: 1 }, { uniqueKey: 'only-once' });
    await jobs.enqueue('ok', { n: 2 }, { uniqueKey: 'only-once' });
    await jobs.drain();
    expect(done).toEqual([{ n: 1 }]);

    // Once finished, the same key may be used again.
    await jobs.enqueue('ok', { n: 3 }, { uniqueKey: 'only-once' });
    await jobs.drain();
    expect(done).toEqual([{ n: 1 }, { n: 3 }]);

    const failing = await jobs.enqueue('bad', {}, { maxAttempts: 1 });
    await jobs.drain();
    const row = await handle.db
      .selectFrom('job')
      .selectAll()
      .where('id', '=', failing)
      .executeTakeFirstOrThrow();
    expect(row).toMatchObject({ status: 'dead', attempts: 1, last_error: 'nope' });
  });

  it('counts requests per window', async () => {
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await hit(handle.db, `k-${kind}`, 2, 60_000));
    expect(results.map((r) => r.allowed)).toEqual([true, true, false]);
    expect(results[2]!.retryAfterSeconds).toBeGreaterThan(0);
  });
});
