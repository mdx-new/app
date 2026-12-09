/**
 * Runs code examples marked with "run" during the build, so an example that no longer
 * works is reported with its file and line instead of sitting in the docs broken.
 *
 * This is not a sandbox. An example runs as the same user as the build, in a fresh
 * temporary folder, with only PATH and HOME in its environment (no tokens or keys from
 * the build's own), a 10 second timeout and bounded output. That stops accidents and
 * runaway commands, not code that means harm: it can still reach the network, the file
 * system and anything that user can. So running is off unless the project asks for it
 * in docs.config.json, and a server build never runs it, because a server may build a
 * repository it does not trust.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Diagnostic, type Node, walk } from '@mdxnew/content-model';
import type { Content } from './content.ts';

/**
 * The languages an example may be written in, and how each is run: a program and the
 * argument that tells it to run the text (`sh -c`, `python3 -c`, `node -e`).
 */
const RUNNERS: Record<string, { command: string; args: string[] }> = {
  bash: { command: 'sh', args: ['-c'] },
  sh: { command: 'sh', args: ['-c'] },
  shell: { command: 'sh', args: ['-c'] },
  python: { command: 'python3', args: ['-c'] },
  python3: { command: 'python3', args: ['-c'] },
  node: { command: 'node', args: ['-e'] },
  javascript: { command: 'node', args: ['-e'] },
  js: { command: 'node', args: ['-e'] },
};

/** How much of each stream is kept. Output past this is dropped, not buffered. */
const OUTPUT_LIMIT = 4_000;

const DEFAULT_TIMEOUT = 10_000;

export interface RunExamplesOptions {
  /** A server build never runs examples, whatever the settings say. */
  target?: 'static' | 'server';
  /**
   * A build of code the person did not write (a fork's pull request) never runs
   * examples, for the same reason a server build does not.
   */
  untrusted?: boolean;
  /** How long one example may take, in milliseconds. The default is 10 seconds. */
  timeoutMs?: number;
}

export interface ExampleResult {
  ok: boolean;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  /** Why it could not start at all, such as a missing shell. */
  spawnError?: string;
}

/**
 * Runs every runnable example in the project and returns a diagnostic for each one
 * that fails. Nothing is run when the project has not turned it on, or in a server
 * build.
 */
export async function runExamples(content: Content, options: RunExamplesOptions = {}): Promise<Diagnostic[]> {
  if (!content.project.config.code.run) return [];
  if (options.target === 'server' || options.untrusted) return [];

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();

  for (const page of content.pages) {
    // A page appears once per version; its examples only need running once.
    if (seen.has(page.source)) continue;
    seen.add(page.source);
    if (page.record.frontMatter.run === false) continue;

    const examples: Extract<Node, { type: 'code' }>[] = [];
    walk(page.load(), (node) => {
      if (node.type === 'code') examples.push(node);
    });

    for (const node of examples) {
      const fence = fenceOptions(node.meta);
      if (!fence.run) continue;
      const lang = node.lang?.toLowerCase() ?? '';
      if (!RUNNERS[lang]) {
        diagnostics.push({
          severity: 'error',
          code: 'example-language',
          file: page.source,
          line: node.line,
          message: node.lang
            ? `An example in "${node.lang}" cannot be run.`
            : 'An example with no language cannot be run.',
          hint: 'Only bash, sh, shell, python and node examples are run. Remove "run" from the fence, or use one of those.',
        });
        continue;
      }
      const result = await runExample(node.value, timeoutMs, lang);
      if (!result.ok) diagnostics.push(failure(page.source, node.line, result, timeoutMs));
    }
  }
  return diagnostics;
}

/**
 * Reads the fence's meta words. `run` asks for the example to be run; `no-run` (or
 * `run=false`) keeps it from running even when the project has running on. Every
 * other word is left to the renderer, which reads titles and line marks.
 */
export function fenceOptions(meta: string | null): { run: boolean } {
  const words = (meta ?? '').split(/\s+/).filter(Boolean);
  const off = words.some((word) => word === 'no-run' || word === 'run=false' || word === 'run:false');
  const on = words.some((word) => word === 'run' || word === 'run=true' || word === 'run:true');
  return { run: on && !off };
}

/**
 * Runs one example with the program for its language (`sh -c` by default) in a new
 * temporary folder, which is removed after. The example may create files there; nothing
 * from the project is copied in.
 */
export function runExample(code: string, timeoutMs = DEFAULT_TIMEOUT, lang = 'sh'): Promise<ExampleResult> {
  const runner = RUNNERS[lang] ?? RUNNERS.sh!;
  const folder = mkdtempSync(path.join(tmpdir(), 'docs-example-'));
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const cut = { out: false, err: false };
    let timedOut = false;
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: Omit<ExampleResult, 'stdout' | 'stderr'>) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      rmSync(folder, { recursive: true, force: true });
      resolve({
        ...result,
        stdout: cut.out ? `${stdout}\n… (more output was cut off)` : stdout,
        stderr: cut.err ? `${stderr}\n… (more output was cut off)` : stderr,
      });
    };

    const child = spawn(runner.command, [...runner.args, code], {
      cwd: folder,
      // No secrets from the build's environment: a shell needs little more than these.
      env: { PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin', HOME: folder },
      stdio: ['ignore', 'pipe', 'pipe'],
      // Its own process group, so a timeout can end everything the example started.
      detached: true,
    });

    timer = setTimeout(() => {
      timedOut = true;
      // The whole group is killed, not just the shell. This is still a guard against
      // hangs, not a sandbox: a process that leaves the group escapes it.
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, timeoutMs);

    const keep = (stream: 'out' | 'err', chunk: string) => {
      const current = stream === 'out' ? stdout : stderr;
      if (current.length >= OUTPUT_LIMIT) {
        cut[stream] = true;
        return;
      }
      const room = OUTPUT_LIMIT - current.length;
      if (chunk.length > room) cut[stream] = true;
      if (stream === 'out') stdout += chunk.slice(0, room);
      else stderr += chunk.slice(0, room);
    };

    child.stdout?.on('data', (chunk: Buffer) => keep('out', chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => keep('err', chunk.toString()));
    child.on('error', (error) =>
      finish({ ok: false, exitCode: null, timedOut: false, spawnError: error.message }),
    );
    child.on('close', (exitCode) => finish({ ok: exitCode === 0 && !timedOut, exitCode, timedOut }));
  });
}

/** The error a failed example becomes, at the line of its fence. */
function failure(
  file: string,
  line: number | undefined,
  result: ExampleResult,
  timeoutMs: number,
): Diagnostic {
  if (result.spawnError)
    return {
      severity: 'error',
      code: 'example-fails',
      file,
      line,
      message: `This example could not start: ${result.spawnError}`,
      hint: 'Check that the example needs nothing that is missing from the build machine.',
    };
  if (result.timedOut)
    return {
      severity: 'error',
      code: 'example-timeout',
      file,
      line,
      message: `This example did not finish within ${timeoutMs / 1000} seconds.`,
      hint: 'Make it finish sooner, or add "no-run" to its fence if it needs a slow service.',
    };
  const detail = firstLines(result.stderr) || firstLines(result.stdout) || 'It printed nothing.';
  return {
    severity: 'error',
    code: 'example-fails',
    file,
    line,
    message: `This example failed (exit code ${result.exitCode ?? 'unknown'}): ${detail}`,
    hint: 'Fix the example, or add "no-run" to its fence if it cannot run here.',
  };
}

/** The first few lines of output, short enough for one message. */
function firstLines(text: string): string {
  return text
    .trim()
    .split('\n')
    .slice(0, 3)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 300);
}
