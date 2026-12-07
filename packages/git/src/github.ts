/**
 * The few things we ask of GitHub, as a GitHub App. An App sees only the repositories it
 * was installed on, and each call uses a token that expires within an hour.
 */
import { createHmac, createPrivateKey, sign, timingSafeEqual } from 'node:crypto';

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface GitHubAppSettings {
  apiUrl: string;
  appId: string;
  privateKey: string;
  fetch?: typeof fetch;
}

export interface Installation {
  id: string;
  account: string;
}

export interface GitHubRepository {
  fullName: string;
  cloneUrl: string;
  defaultBranch: string;
}

/** One file in a commit: `content` null means the file is removed. */
export interface FileToCommit {
  path: string;
  content: string | null;
}

export interface PullRequest {
  number: number;
  url: string;
}

/** An issue, as the feedback board refers to it. */
export interface Issue {
  number: number;
  url: string;
}

export interface CommitStatus {
  state: 'pending' | 'success' | 'failure';
  description: string;
  targetUrl?: string;
  context: string;
}

const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
export const isRepositoryName = (value: string) =>
  REPOSITORY.test(value) && !value.split('/').some((p) => /^\.+$/.test(p));

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function createGitHubApp(settings: GitHubAppSettings) {
  const send = settings.fetch ?? fetch;
  const key = createPrivateKey(settings.privateKey);
  const tokens = new Map<string, { token: string; expiresAt: number }>();

  /** A short-lived proof that we are the App, signed with its private key. */
  function appToken(): string {
    const now = Math.floor(Date.now() / 1000);
    // Starting a minute early allows for clocks that disagree.
    const body = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: now - 60, exp: now + 9 * 60, iss: settings.appId })}`;
    return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
  }

  async function call<T>(method: string, url: string, token: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await send(`${settings.apiUrl}${url}`, {
        method,
        signal: AbortSignal.timeout(20_000),
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'user-agent': 'docs-server',
          'x-github-api-version': '2022-11-28',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GitHubError('GitHub could not be reached.', 0);
    }
    const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!response.ok || data === null) {
      throw new GitHubError(
        `GitHub answered ${response.status}: ${data?.message ?? 'no details'}`,
        response.status,
      );
    }
    return data;
  }

  async function installationToken(installationId: string): Promise<string> {
    if (!/^\d+$/.test(installationId)) throw new GitHubError('That is not an installation id.', 404);
    const cached = tokens.get(installationId);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const data = await call<{ token: string; expires_at: string }>(
      'POST',
      `/app/installations/${installationId}/access_tokens`,
      appToken(),
    );
    tokens.set(installationId, { token: data.token, expiresAt: Date.parse(data.expires_at) });
    return data.token;
  }

  const toRepository = (r: { full_name: string; clone_url: string; default_branch: string }) => ({
    fullName: r.full_name,
    cloneUrl: r.clone_url,
    defaultBranch: r.default_branch,
  });
  type RawRepository = Parameters<typeof toRepository>[0];

  return {
    installationToken,

    /** The page where someone installs the App on their account. */
    async installUrl(): Promise<string> {
      const app = await call<{ html_url: string }>('GET', '/app', appToken());
      return `${app.html_url}/installations/new`;
    },

    async installations(): Promise<Installation[]> {
      const data = await call<{ id: number; account: { login: string } }[]>(
        'GET',
        '/app/installations?per_page=100',
        appToken(),
      );
      return data.map((i) => ({ id: String(i.id), account: i.account.login }));
    },

    /** Repositories the App was given, up to 500. */
    async repositories(installationId: string): Promise<GitHubRepository[]> {
      const token = await installationToken(installationId);
      const all: GitHubRepository[] = [];
      for (let page = 1; page <= 5; page++) {
        const data = await call<{ repositories: RawRepository[] }>(
          'GET',
          `/installation/repositories?per_page=100&page=${page}`,
          token,
        );
        all.push(...data.repositories.map(toRepository));
        if (data.repositories.length < 100) break;
      }
      return all;
    },

    async repository(installationId: string, fullName: string): Promise<GitHubRepository> {
      if (!isRepositoryName(fullName)) throw new GitHubError('Write the repository as owner/name.', 404);
      const data = await call<RawRepository>(
        'GET',
        `/repos/${fullName}`,
        await installationToken(installationId),
      );
      return toRepository(data);
    },

    /** The commit a branch points at, or null when the branch does not exist yet. */
    async branchHead(installationId: string, fullName: string, branch: string): Promise<string | null> {
      const token = await installationToken(installationId);
      try {
        // The branch is not escaped: GitHub reads everything after `heads/` as the ref, so
        // `heads/docs/fix-links` is the right path and `heads%2Fdocs%2Ffix-links` is not.
        const data = await call<{ object: { sha: string } }>(
          'GET',
          `/repos/${fullName}/git/ref/heads/${branch}`,
          token,
        );
        return data.object.sha;
      } catch (error) {
        if (error instanceof GitHubError && error.status === 404) return null;
        throw error;
      }
    },

    /** Starts a branch at the tip of another one. */
    async createBranch(
      installationId: string,
      fullName: string,
      branch: string,
      from: string,
    ): Promise<void> {
      const token = await installationToken(installationId);
      const head = await this.branchHead(installationId, fullName, from);
      if (!head) throw new GitHubError(`There is no branch called ${from}.`, 404);
      await call('POST', `/repos/${fullName}/git/refs`, token, {
        ref: `refs/heads/${branch}`,
        sha: head,
      });
    },

    /**
     * Writes several files as one commit.
     *
     * GitHub has no "commit these files" call, so this is the four steps its own clients
     * take: upload each file, build a tree on top of the branch, make the commit, then move
     * the branch to it. Doing it this way means the branch never shows a half-written
     * change, which matters when an agent edits ten pages at once.
     */
    async commitFiles(
      installationId: string,
      fullName: string,
      input: { branch: string; message: string; files: FileToCommit[] },
    ): Promise<{ commit: string }> {
      if (input.files.length === 0) throw new GitHubError('There is nothing to commit.', 400);
      const token = await installationToken(installationId);
      const head = await this.branchHead(installationId, fullName, input.branch);
      if (!head) throw new GitHubError(`There is no branch called ${input.branch}.`, 404);

      const parent = await call<{ tree: { sha: string } }>(
        'GET',
        `/repos/${fullName}/git/commits/${head}`,
        token,
      );
      const entries = [];
      for (const file of input.files) {
        if (file.content === null) {
          // A null sha in a tree removes the path.
          entries.push({ path: file.path, mode: '100644', type: 'blob', sha: null });
          continue;
        }
        const blob = await call<{ sha: string }>('POST', `/repos/${fullName}/git/blobs`, token, {
          content: file.content,
          encoding: 'utf-8',
        });
        entries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const tree = await call<{ sha: string }>('POST', `/repos/${fullName}/git/trees`, token, {
        base_tree: parent.tree.sha,
        tree: entries,
      });
      const commit = await call<{ sha: string }>('POST', `/repos/${fullName}/git/commits`, token, {
        message: input.message,
        tree: tree.sha,
        parents: [head],
      });
      await call('PATCH', `/repos/${fullName}/git/refs/heads/${input.branch}`, token, {
        sha: commit.sha,
        force: false,
      });
      return { commit: commit.sha };
    },

    /** Opens a pull request, or answers with the one already open for that branch. */
    async openPullRequest(
      installationId: string,
      fullName: string,
      input: { title: string; body: string; head: string; base: string },
    ): Promise<PullRequest> {
      const token = await installationToken(installationId);
      try {
        const data = await call<{ number: number; html_url: string }>(
          'POST',
          `/repos/${fullName}/pulls`,
          token,
          { title: input.title, body: input.body, head: input.head, base: input.base },
        );
        return { number: data.number, url: data.html_url };
      } catch (error) {
        // GitHub refuses a second pull request for the same branch; the first one is the
        // answer the caller wanted anyway.
        if (!(error instanceof GitHubError) || error.status !== 422) throw error;
        const open = await call<{ number: number; html_url: string }[]>(
          'GET',
          `/repos/${fullName}/pulls?state=open&head=${encodeURIComponent(`${fullName.split('/')[0]}:${input.head}`)}`,
          token,
        );
        const found = open[0];
        if (!found) throw error;
        return { number: found.number, url: found.html_url };
      }
    },

    /**
     * Opens an issue. Used by the feedback board, where a request becomes an issue so the
     * team can work on it where they already work.
     */
    async createIssue(
      installationId: string,
      fullName: string,
      input: { title: string; body: string; labels?: string[] },
    ): Promise<Issue> {
      const data = await call<{ number: number; html_url: string }>(
        'POST',
        `/repos/${fullName}/issues`,
        await installationToken(installationId),
        { title: input.title, body: input.body, labels: input.labels ?? [] },
      );
      return { number: data.number, url: data.html_url };
    },

    /** Adds a comment to an issue, which is how a decision is explained where it is read. */
    async commentOnIssue(
      installationId: string,
      fullName: string,
      number: number,
      body: string,
    ): Promise<void> {
      await call(
        'POST',
        `/repos/${fullName}/issues/${number}/comments`,
        await installationToken(installationId),
        { body },
      );
    },

    /** Closes or reopens an issue. */
    async setIssueState(
      installationId: string,
      fullName: string,
      number: number,
      state: 'open' | 'closed',
    ): Promise<void> {
      await call('PATCH', `/repos/${fullName}/issues/${number}`, await installationToken(installationId), {
        state,
      });
    },

    /** The coloured mark beside a commit or pull request. */
    async setStatus(
      installationId: string,
      fullName: string,
      commit: string,
      status: CommitStatus,
    ): Promise<void> {
      await call('POST', `/repos/${fullName}/statuses/${commit}`, await installationToken(installationId), {
        state: status.state,
        description: status.description.slice(0, 140),
        target_url: status.targetUrl,
        context: status.context,
      });
    },
  };
}
export type GitHubApp = ReturnType<typeof createGitHubApp>;

/** True only if GitHub signed this exact message with our shared secret. */
export function verifyWebhook(secret: string, body: Buffer, signature: string | undefined): boolean {
  if (!signature?.startsWith('sha256=')) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`);
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
