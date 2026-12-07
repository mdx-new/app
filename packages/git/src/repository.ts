/**
 * Fetching someone's repository with the system's `git`, without letting the repository
 * make the machine do anything: no hooks, no submodules, no symbolic links, no settings
 * from the machine, and only the protocols we name.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

export class GitError extends Error {}

export interface Remote {
  /** An https address, or (when local repositories are allowed) a folder or file:// address. */
  url: string;
  /** A password or token for the https address. */
  token?: string;
}

export interface GitOptions {
  /** Permit repositories on this computer's disk. Off unless the operator turns it on. */
  allowLocal?: boolean;
  timeoutMs?: number;
}

const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

export const isCommit = (value: string) => SHA.test(value);

/** Branch names that Git accepts and that cannot be mistaken for a command-line option. */
export function isBranchName(name: string): boolean {
  return (
    /^[^\s~^:?*[\\]{1,200}$/.test(name) &&
    !/^[-/.]|[/.]$|\.\.|@\{|\/\/|\.lock$/.test(name) &&
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what to refuse
    !/[\u0000-\u001f\u007f]/.test(name)
  );
}

export function checkRemote(url: string, options: GitOptions = {}): void {
  if (options.allowLocal && (url.startsWith('file://') || path.isAbsolute(url))) return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new GitError('Enter the https:// address of the repository.');
  }
  if (parsed.protocol !== 'https:') throw new GitError('The repository address must start with https://.');
  if (parsed.username || parsed.password) {
    throw new GitError('Leave the user name and password out of the address; use the token field.');
  }
}

function run(args: string[], options: GitOptions & { remote?: Remote; local?: boolean }): Promise<string> {
  const settings = [
    'core.hooksPath=/dev/null',
    'core.symlinks=false',
    'core.fsmonitor=false',
    'submodule.recurse=false',
    'credential.helper=',
    'protocol.allow=never',
    'protocol.https.allow=always',
    ...(options.allowLocal || options.local ? ['protocol.file.allow=always'] : []),
  ].flatMap((setting) => ['-c', setting]);

  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    HOME: '/dev/null',
    LC_ALL: 'C',
  };
  const { remote } = options;
  // A token only ever travels over https, and only to the host it belongs to.
  if (remote?.token && remote.url.startsWith('https:')) {
    // Passed through the environment so the token never appears in the process list or on disk.
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = `http.${new URL(remote.url).origin}/.extraheader`;
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${Buffer.from(`x-access-token:${remote.token}`).toString('base64')}`;
  }

  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [...settings, ...args],
      { env, timeout: options.timeoutMs ?? 5 * 60_000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout.trim());
        const reason = stderr
          .trim()
          .split('\n')
          .filter((line) => /^(fatal|error|remote):/.test(line));
        reject(new GitError(redact(reason.join(' ') || error.message, remote?.token)));
      },
    );
  });
}

const redact = (text: string, token?: string) => (token ? text.replaceAll(token, '***') : text);

/** The newest commit of a branch, asked of the remote. Also proves the address and token work. */
export async function remoteHead(remote: Remote, branch: string, options: GitOptions = {}): Promise<string> {
  checkRemote(remote.url, options);
  if (!isBranchName(branch)) throw new GitError(`"${branch}" is not a branch name.`);
  const out = await run(['ls-remote', '--', remote.url, `refs/heads/${branch}`], {
    ...options,
    remote,
    timeoutMs: 30_000,
  });
  const commit = out.split('\t')[0] ?? '';
  if (!isCommit(commit)) throw new GitError(`The repository has no branch called "${branch}".`);
  return commit;
}

/**
 * Puts one commit of a branch into an empty folder. Downloads are kept in `cacheDir`, so
 * the next build only fetches what changed.
 */
export async function checkout(
  input: { remote: Remote; branch: string; commit?: string; cacheDir: string; workDir: string },
  options: GitOptions = {},
): Promise<{ commit: string }> {
  const { remote, branch, cacheDir, workDir } = input;
  checkRemote(remote.url, options);
  if (!isBranchName(branch)) throw new GitError(`"${branch}" is not a branch name.`);
  if (input.commit && !isCommit(input.commit)) throw new GitError('That is not a commit.');

  if (!existsSync(path.join(cacheDir, 'HEAD'))) {
    await mkdir(cacheDir, { recursive: true });
    await run(['init', '--bare', '--quiet', cacheDir], options);
  }
  await run(
    [
      '-C',
      cacheDir,
      'fetch',
      '--quiet',
      '--no-tags',
      '--force',
      '--',
      remote.url,
      `+refs/heads/${branch}:refs/heads/${branch}`,
    ],
    { ...options, remote },
  );
  const commit = input.commit ?? (await run(['-C', cacheDir, 'rev-parse', `refs/heads/${branch}`], options));

  await rm(workDir, { recursive: true, force: true });
  // Cloning from our own cache is a local copy, whatever the remote's rules are.
  await run(['clone', '--quiet', '--no-checkout', '--', cacheDir, workDir], { ...options, local: true });
  await run(['-C', workDir, 'checkout', '--quiet', '-B', branch, commit], options);
  return { commit };
}
