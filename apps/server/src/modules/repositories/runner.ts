/** Starts the build process and waits for its answer, within a time and memory limit. */
import { fork } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { WorkerInput, WorkerResult } from './build-worker.ts';

const TIMEOUT_MS = 10 * 60_000;
const MEMORY_MB = 2048;

export function runBuild(input: WorkerInput, timeoutMs = TIMEOUT_MS): Promise<WorkerResult> {
  const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
  return new Promise((resolve) => {
    const child = fork(
      fileURLToPath(new URL('./build-worker.ts', import.meta.url)),
      [JSON.stringify(input)],
      {
        cwd: input.root,
        execArgv: ['--import', loader, `--max-old-space-size=${MEMORY_MB}`],
        // Only what Node needs to start: the server's secrets stay with the server.
        env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, NODE_ENV: process.env.NODE_ENV },
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      },
    );
    let errors = '';
    let result: WorkerResult | null = null;
    const timer = setTimeout(() => {
      result = { ok: false, message: `The build took longer than ${Math.round(timeoutMs / 1000)} seconds.` };
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stderr?.on('data', (chunk) => {
      errors = (errors + chunk).slice(-2000);
    });
    child.on('message', (message) => {
      result = message as WorkerResult;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(
        result ?? { ok: false, message: `The build stopped unexpectedly (code ${code}). ${errors.trim()}` },
      );
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, message: `The build could not start: ${error.message}` });
    });
  });
}
