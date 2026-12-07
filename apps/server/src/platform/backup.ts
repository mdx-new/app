/**
 * Copies what is needed to restore a server: the database and the stored files.
 *
 * It is safe to run while the server is working. SQLite is copied with its own online
 * backup, so the copy is never half-written. Stored files never change once written (each
 * is named after its contents), so they can simply be copied afterwards.
 *
 * Not included, on purpose: `APP_SECRET`. Keep it in a password manager. A backup that
 * carried the key would let anyone holding the backup read every stored secret.
 */
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import SqliteDriver from 'better-sqlite3';

export interface BackupResult {
  folder: string;
  /** "external" means it lives in PostgreSQL or S3 and must be backed up there. */
  database: 'copied' | 'external';
  files: 'copied' | 'external' | 'none';
}

export class BackupError extends Error {}

export async function backupServerData(
  env: Record<string, string | undefined>,
  target: string,
): Promise<BackupResult> {
  const dataDir = path.resolve(env.DATA_DIR || 'data');
  const folder = path.resolve(target);
  const blobs = path.join(dataDir, 'blobs');

  if (folder === dataDir || folder === blobs || folder.startsWith(blobs + path.sep)) {
    throw new BackupError(
      'Choose a backup folder outside the stored files, so a backup never copies itself.',
    );
  }
  // Never write over an earlier backup (or anything else the person keeps there).
  const present = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw new BackupError(`"${folder}" cannot be used as a backup folder: ${error.message}`);
  });
  if (present.length > 0) {
    throw new BackupError(`"${folder}" is not empty. Name a new folder, for example one with today's date.`);
  }

  const databaseFile = path.join(dataDir, 'docs.sqlite');
  if (!env.DATABASE_URL && !existsSync(databaseFile)) {
    throw new BackupError(`There is no database in "${dataDir}". Set DATA_DIR to the server's data folder.`);
  }
  await mkdir(folder, { recursive: true });

  if (!env.DATABASE_URL) {
    const database = new SqliteDriver(databaseFile, { fileMustExist: true });
    try {
      await database.backup(path.join(folder, 'docs.sqlite'));
    } finally {
      database.close();
    }
  }

  let files: BackupResult['files'] = env.STORAGE_URL ? 'external' : 'none';
  if (!env.STORAGE_URL && existsSync(blobs)) {
    // Files ending in .tmp are uploads that are still being written.
    await cp(blobs, path.join(folder, 'blobs'), {
      recursive: true,
      filter: (source) => !source.endsWith('.tmp'),
    });
    files = 'copied';
  }

  return { folder, database: env.DATABASE_URL ? 'external' : 'copied', files };
}
