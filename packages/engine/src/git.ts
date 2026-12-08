/** Who last changed each page and when, read from Git history in a single pass. */
import { execFileSync } from 'node:child_process';

export interface Author {
  name: string;
  /** Only for GitHub's private "noreply" addresses, which name the account. */
  avatar?: string;
}

export interface FileHistory {
  updatedAt: number;
  authors: Author[];
}

/** The UTC day of a moment as YYYY-MM-DD, to compare with a check date. */
export const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10);

export interface GitInfo {
  commit: string;
  branch: string;
  /** Keyed by path relative to the project folder. Empty when history is unavailable. */
  files: Map<string, FileHistory>;
  /** Set when history is incomplete, so no misleading dates are shown. */
  shallow: boolean;
}

export function readGit(root: string, contentDir: string): GitInfo {
  const git = (...args: string[]): string | null => {
    try {
      return execFileSync('git', ['-C', root, '-c', 'core.quotepath=off', ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 256 * 1024 * 1024,
      }).trim();
    } catch {
      return null; // not a Git repository, or Git is not installed
    }
  };

  const commit = git('rev-parse', 'HEAD') ?? process.env.GITHUB_SHA ?? 'local';
  const branch =
    process.env.GITHUB_HEAD_REF ||
    git('rev-parse', '--abbrev-ref', 'HEAD') ||
    process.env.GITHUB_REF_NAME ||
    'local';
  const shallow = git('rev-parse', '--is-shallow-repository') === 'true';
  const files = new Map<string, FileHistory>();
  if (!shallow) {
    const log = git('log', '--relative', '--format=%x1e%at%x1f%an%x1f%ae', '--name-only', '--', contentDir);
    for (const entry of (log ?? '').split('\x1e').filter(Boolean)) {
      const [header = '', ...names] = entry.split('\n');
      const [time = '0', name = '', email = ''] = header.split('\x1f');
      const account = /^(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/.exec(email)?.[1];
      const author: Author = {
        name,
        avatar: account ? `https://github.com/${account}.png?size=48` : undefined,
      };
      for (const file of names.filter(Boolean)) {
        // The log is newest first, so the first sighting is the latest change.
        const history = files.get(file) ?? { updatedAt: Number(time) * 1000, authors: [] };
        if (history.authors.length < 5 && !history.authors.some((a) => a.name === name))
          history.authors.push(author);
        files.set(file, history);
      }
    }
  }
  return { commit, branch, files, shallow };
}
