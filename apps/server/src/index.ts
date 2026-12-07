/** The server, for the `docs serve` and `docs backup` commands. */
export { startServer } from './main.ts';
export { BackupError, type BackupResult, backupServerData } from './platform/backup.ts';
