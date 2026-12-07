/**
 * One command to run the whole thing on your own machine.
 *
 * `pnpm dev` is the shortest path from a fresh clone to a working server, so it does the
 * three things a person would otherwise have to read the documentation to discover:
 *
 *   1. It writes a `.env` with a random `APP_SECRET`, because the server refuses to start
 *      without one and generating it by hand is the first place a newcomer gets stuck.
 *   2. It builds the dashboard, because the server serves those files from disk and a
 *      missing or old build looks like a broken server rather than a missing step.
 *   3. It starts the server as a child process, so the real entry point keeps its own
 *      signal handling and logging.
 *
 * Nothing here is needed in production. A container sets its own environment and ships a
 * built dashboard; this file exists for the person who just cloned the repository.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '.env');

/** Runs a command in the repository root and resolves with its exit code. */
function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env });
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 0)));
  });
}

// 1. A secret, so the first run does not stop to ask for one.
if (!existsSync(envFile)) {
  writeFileSync(
    envFile,
    [
      '# Written by `pnpm dev` on first run. Local development only; never commit this file.',
      `APP_SECRET=${randomBytes(32).toString('base64')}`,
      '',
      '# Uncomment to send sign-in links to a real mail server instead of the log.',
      '# SMTP_URL=smtp://user:password@smtp.example.com:587',
      '',
    ].join('\n'),
  );
  console.log('Created .env with a new APP_SECRET.');
} else if (!/^APP_SECRET=.+/m.test(readFileSync(envFile, 'utf8'))) {
  appendFileSync(envFile, `APP_SECRET=${randomBytes(32).toString('base64')}\n`);
  console.log('Added a missing APP_SECRET to .env.');
}

process.loadEnvFile(envFile);

// 2. The dashboard, which the server serves from disk. It takes about a second, and building
// every time means you never look at an old copy after changing or updating the code.
const built = await run('pnpm', ['build']);
if (built !== 0) process.exit(built);

// 3. The server. Sign-in links go to the log, because a local machine has no mail server.
console.log(
  [
    '',
    'Starting the server. On first run it prints a setup token and the address to open.',
    'Sign-in links are written to this log (MAIL_TO_LOG).',
    '',
  ].join('\n'),
);
const code = await run(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
  ...process.env,
  MAIL_TO_LOG: process.env.MAIL_TO_LOG ?? 'true',
});
process.exit(code);
