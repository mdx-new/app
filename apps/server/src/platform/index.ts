/** The shared services every server module is built on. */
import type { Config } from './config.ts';
import { type DbHandle, openDatabase } from './db/index.ts';
import { migrate } from './db/migrations.ts';
import { createJobs, type Jobs } from './jobs.ts';
import { createLogger, type Logger } from './log.ts';
import { createMailer, type Mailer } from './mail.ts';
import { createSecretBox, type SecretBox } from './secrets.ts';
import { type BlobStore, openStorage } from './storage.ts';

export interface Platform {
  config: Config;
  log: Logger;
  database: DbHandle;
  blobs: BlobStore;
  secrets: SecretBox;
  jobs: Jobs;
  mailer: Mailer;
  close(): Promise<void>;
}

export async function createPlatform(config: Config, overrides: { mailer?: Mailer } = {}): Promise<Platform> {
  const log = createLogger(config.logLevel);
  const database = openDatabase(config, (error) =>
    log.warn({ err: error }, 'A database connection was closed. A new one is opened when needed.'),
  );
  await migrate(database.db as never);
  const jobs = createJobs(database, log);
  return {
    config,
    log,
    database,
    jobs,
    blobs: openStorage(config),
    secrets: createSecretBox(config.appSecret),
    mailer: overrides.mailer ?? createMailer(config, log),
    async close() {
      await jobs.stop();
      await database.close();
    },
  };
}
