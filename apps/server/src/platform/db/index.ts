/**
 * Opens the database: SQLite (the default, one file) or PostgreSQL (for larger installs).
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import SqliteDriver from 'better-sqlite3';
import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './schema.ts';

export type Db = Kysely<Database>;
export interface DbHandle {
  db: Db;
  kind: 'sqlite' | 'postgres';
  close(): Promise<void>;
}

// PostgreSQL returns 64-bit numbers as text by default. Ours all fit in a normal number.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function openDatabase(
  options: { databaseUrl: string | null; dataDir: string },
  onLostConnection: (error: Error) => void = () => {},
): DbHandle {
  if (options.databaseUrl?.startsWith('postgres')) {
    const pool = new pg.Pool({ connectionString: options.databaseUrl, max: 10 });
    // PostgreSQL may drop an unused connection (a restart, a failover). Without a listener
    // Node would stop the whole server; the pool simply opens a new one on the next query.
    pool.on('error', onLostConnection);
    const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
    return { db, kind: 'postgres', close: () => db.destroy() };
  }
  if (options.databaseUrl) {
    throw new Error('DATABASE_URL must start with postgres://. Leave it empty to use SQLite.');
  }

  mkdirSync(options.dataDir, { recursive: true });
  const sqlite = new SqliteDriver(path.join(options.dataDir, 'docs.sqlite'));
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  const db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
  return { db, kind: 'sqlite', close: () => db.destroy() };
}
