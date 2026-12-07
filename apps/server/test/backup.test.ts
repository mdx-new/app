/** A backup is only worth something if a server can be started from it. */
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backupServerData } from '../src/platform/backup.ts';
import { openDatabase } from '../src/platform/db/index.ts';
import { migrate } from '../src/platform/db/migrations.ts';
import { fileStore } from '../src/platform/storage.ts';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'docs-backup-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('docs backup', () => {
  it('copies a running database and its files, and they can be read back', async () => {
    const dataDir = path.join(root, 'data');
    const live = openDatabase({ databaseUrl: null, dataDir });
    await migrate(live.db as never);
    await live.db
      .insertInto('organization')
      .values({ id: 'o1', slug: 'kestrel', name: 'Kestrel', created_at: 1 })
      .execute();
    const hash = await fileStore(path.join(dataDir, 'blobs')).put('a published page');
    await writeFile(path.join(dataDir, 'blobs', 'half-written.tmp'), 'partial');

    // The database stays open, as it would while the server is running.
    const folder = path.join(root, 'copy');
    const result = await backupServerData({ DATA_DIR: dataDir }, folder);
    await live.close();
    expect(result).toEqual({ folder, database: 'copied', files: 'copied' });

    const restored = openDatabase({ databaseUrl: null, dataDir: folder });
    const rows = await restored.db.selectFrom('organization').select('name').execute();
    await restored.close();
    expect(rows).toEqual([{ name: 'Kestrel' }]);
    expect((await fileStore(path.join(folder, 'blobs')).get(hash))?.toString()).toBe('a published page');
    expect(await readdir(path.join(folder, 'blobs'))).not.toContain('half-written.tmp');
  });

  it('never writes over a folder that has something in it', async () => {
    const folder = path.join(root, 'used');
    await mkdir(folder);
    await writeFile(path.join(folder, 'keep.txt'), 'mine');
    await expect(backupServerData({ DATA_DIR: path.join(root, 'data') }, folder)).rejects.toThrow(
      /not empty/,
    );
  });

  it('says so when there is nothing to back up, or the folder is inside the files', async () => {
    const empty = path.join(root, 'nothing-here');
    await expect(backupServerData({ DATA_DIR: empty }, path.join(root, 'out'))).rejects.toThrow(
      /no database/,
    );
    const dataDir = path.join(root, 'data');
    await expect(backupServerData({ DATA_DIR: dataDir }, path.join(dataDir, 'blobs', 'x'))).rejects.toThrow(
      /outside/,
    );
  });

  it('points to the right tool for PostgreSQL and S3', async () => {
    const result = await backupServerData(
      { DATA_DIR: path.join(root, 'data'), DATABASE_URL: 'postgres://x', STORAGE_URL: 's3://bucket' },
      path.join(root, 'external'),
    );
    expect(result).toMatchObject({ database: 'external', files: 'external' });
  });
});
