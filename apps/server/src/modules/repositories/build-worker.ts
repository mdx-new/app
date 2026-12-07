/**
 * Runs one build in a separate process, so a heavy or broken repository cannot stall or
 * crash the server. The process is given no secrets, runs none of the repository's code
 * and is not allowed to download anything.
 */

import type { Diagnostic } from '@mdxnew/content-model';
import { build } from '@mdxnew/engine';

export interface WorkerInput {
  root: string;
  outDir: string;
  cacheDir: string;
}

export type WorkerResult =
  | { ok: true; diagnostics: Diagnostic[]; pages: number }
  | { ok: false; message: string };

const noDownloads: typeof fetch = async () => {
  throw new Error(
    'Server builds do not download from the internet. Commit the file to the repository, or publish from CI with `docs deploy`.',
  );
};

async function run(): Promise<WorkerResult> {
  const input = JSON.parse(process.argv[2]!) as WorkerInput;
  try {
    const result = await build({ ...input, target: 'server', trusted: false, fetch: noDownloads });
    return { ok: true, diagnostics: result.diagnostics, pages: result.stats.pages };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

process.send?.(await run(), () => process.disconnect?.());
