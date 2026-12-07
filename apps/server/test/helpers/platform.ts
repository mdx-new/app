/** Builds a throwaway server platform in a temporary folder for tests. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadConfig } from '../../src/platform/config.ts';
import { createPlatform, type Platform } from '../../src/platform/index.ts';
import type { Mail } from '../../src/platform/mail.ts';

export interface TestPlatform {
  platform: Platform;
  outbox: Mail[];
  dir: string;
  dispose(): Promise<void>;
}

export async function testPlatform(env: Record<string, string> = {}): Promise<TestPlatform> {
  const dir = await mkdtemp(path.join(tmpdir(), 'docs-test-'));
  const config = loadConfig({
    APP_SECRET: 'test-secret-test-secret-test-secret-1234',
    DATA_DIR: dir,
    LOG_LEVEL: 'silent',
    DOCS_URL: 'http://docs.localhost:3000',
    ADMIN_URL: 'http://admin.localhost:3000',
    // Lets each test client appear as its own address, as it would behind a proxy.
    TRUSTED_PROXIES: '1',
    ...env,
  });
  const outbox: Mail[] = [];
  const platform = await createPlatform(config, {
    mailer: {
      available: true,
      send: async (mail) => {
        outbox.push(mail);
      },
    },
  });
  return {
    platform,
    outbox,
    dir,
    async dispose() {
      await platform.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
