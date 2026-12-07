/** `docs backup <folder>`: copies a server's database and stored files into a new folder. */
import path from 'node:path';
import { UsageError } from '../report.ts';

export async function backup(options: {
  env: Record<string, string | undefined>;
  /** The folder the person ran the command from, so relative paths mean what they expect. */
  here: string;
  target: string | undefined;
}): Promise<void> {
  if (!options.target) throw new UsageError('Usage: docs backup <new-folder>');
  // Loaded only here, so building a static site never touches server code.
  const { backupServerData, BackupError } = await import('@mdxnew/server');
  const result = await backupServerData(options.env, path.resolve(options.here, options.target)).catch(
    (error: Error) => {
      throw error instanceof BackupError ? new UsageError(error.message) : error;
    },
  );

  console.log(`Backup written to ${result.folder}`);
  if (result.database === 'external') {
    console.log('The database is PostgreSQL and is NOT in this folder. Back it up with pg_dump.');
  }
  if (result.files === 'external') {
    console.log('Stored files are in S3 and are NOT in this folder. Back up or version the bucket.');
  }
  console.log('Keep APP_SECRET separately. Without it, stored keys and tokens cannot be read.');
}
