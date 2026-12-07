/** Which repository a project is built from, and how to reach it. */
import type { GitHubChoices, Repository } from '@mdxnew/api-contract';
import {
  GitError,
  type GitHubApp,
  GitHubError,
  isBranchName,
  isRepositoryName,
  type Remote,
  remoteHead,
} from '@mdxnew/git';
import { invalid, Problem } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';
import type { Platform } from '../../platform/index.ts';

export type ConnectInput = { branch: string; docsRoot: string } & (
  | { provider: 'github'; installationId: string; repository: string }
  | { provider: 'generic'; remote: string; token?: string }
);

/** A folder inside the repository, written without leading or trailing slashes. */
export function cleanFolder(value: string): string {
  const parts = value
    .trim()
    .split('/')
    .filter((part) => part !== '' && part !== '.');
  if (parts.some((part) => part === '..' || part.includes('\\') || part === '.git')) {
    throw invalid('Enter a folder inside the repository, such as “docs-site”.', { field: 'docsRoot' });
  }
  return parts.join('/');
}

/** Messages from Git and GitHub are written for people, so they are passed on. */
function explain(error: unknown, field: string): never {
  if (error instanceof GitError || error instanceof GitHubError) throw invalid(error.message, { field });
  throw error;
}

export function createConnections(platform: Platform, app: GitHubApp | null) {
  const { database, secrets, config } = platform;
  const { db } = database;
  const git = { allowLocal: config.allowLocalRepos };

  const row = (projectId: string) =>
    db.selectFrom('repository').selectAll().where('project_id', '=', projectId).executeTakeFirst();

  function requireApp(): GitHubApp {
    if (!app) throw new Problem(409, 'github_not_configured', 'This server has no GitHub App set up.');
    return app;
  }

  async function storedToken(secretId: string | null): Promise<string | undefined> {
    if (!secretId) return undefined;
    const secret = await db.selectFrom('secret').selectAll().where('id', '=', secretId).executeTakeFirst();
    return secret ? secrets.decrypt(secret.ciphertext) : undefined;
  }

  /** The address and a fresh credential for downloading a project's repository. */
  async function remoteFor(projectId: string): Promise<{ remote: Remote; branch: string; docsRoot: string }> {
    const found = await row(projectId);
    if (!found) throw new GitError('The repository was disconnected.');
    const shared = { branch: found.branch, docsRoot: found.docs_root };
    if (found.provider === 'github') {
      const github = requireApp();
      const repository = await github.repository(found.installation_id!, found.remote);
      const token = await github.installationToken(found.installation_id!);
      return { ...shared, remote: { url: repository.cloneUrl, token } };
    }
    return { ...shared, remote: { url: found.remote, token: await storedToken(found.secret_id) } };
  }

  async function remove(projectId: string): Promise<void> {
    await db.deleteFrom('repository').where('project_id', '=', projectId).execute();
    await db
      .deleteFrom('secret')
      .where('project_id', '=', projectId)
      .where('purpose', '=', 'repository')
      .execute();
  }

  return {
    row,
    remoteFor,
    remove,

    async get(projectId: string): Promise<Repository | null> {
      const found = await row(projectId);
      if (!found) return null;
      return {
        provider: found.provider === 'github' ? 'github' : 'generic',
        remote: found.remote,
        branch: found.branch,
        docsRoot: found.docs_root,
        installationId: found.installation_id,
        hasToken: found.secret_id !== null,
      };
    },

    async choices(): Promise<GitHubChoices> {
      const github = requireApp();
      try {
        const installations = await github.installations();
        return {
          installUrl: await github.installUrl(),
          installations: await Promise.all(
            installations.map(async (installation) => ({
              ...installation,
              repositories: (await github.repositories(installation.id)).map((r) => ({
                fullName: r.fullName,
                defaultBranch: r.defaultBranch,
              })),
            })),
          ),
        };
      } catch (error) {
        if (error instanceof GitHubError) throw new Problem(502, 'github_unavailable', error.message);
        throw error;
      }
    },

    /** Saves a connection after proving that the branch can really be read. */
    async connect(projectId: string, input: ConnectInput): Promise<void> {
      if (!isBranchName(input.branch))
        throw invalid('Enter a branch name, such as main.', { field: 'branch' });
      const docsRoot = cleanFolder(input.docsRoot);
      let remote: string;
      let token: string | undefined;
      let installationId: string | null = null;

      if (input.provider === 'github') {
        const github = requireApp();
        if (!isRepositoryName(input.repository)) {
          throw invalid('Write the repository as owner/name.', { field: 'repository' });
        }
        const repository = await github
          .repository(input.installationId, input.repository)
          .catch((error) => explain(error, 'repository'));
        const access = {
          url: repository.cloneUrl,
          token: await github.installationToken(input.installationId),
        };
        await remoteHead(access, input.branch, git).catch((error) => explain(error, 'branch'));
        remote = repository.fullName;
        installationId = input.installationId;
      } else {
        remote = input.remote.trim();
        const previous = await row(projectId);
        // Leaving the token empty keeps the stored one, but never sends it to a new address.
        token =
          input.token || (previous?.remote === remote ? await storedToken(previous.secret_id) : undefined);
        await remoteHead({ url: remote, token }, input.branch, git).catch((error) =>
          explain(error, String(error).includes('branch') ? 'branch' : 'remote'),
        );
      }

      await remove(projectId);
      let secretId: string | null = null;
      if (token) {
        secretId = newId();
        await db
          .insertInto('secret')
          .values({
            id: secretId,
            project_id: projectId,
            purpose: 'repository',
            ciphertext: secrets.encrypt(token),
            created_at: Date.now(),
          })
          .execute();
      }
      await db
        .insertInto('repository')
        .values({
          project_id: projectId,
          provider: input.provider,
          remote,
          branch: input.branch,
          docs_root: docsRoot,
          installation_id: installationId,
          secret_id: secretId,
          created_at: Date.now(),
        })
        .execute();
    },

    /** Projects built from a GitHub repository, found by what a webhook tells us. */
    async onGitHub(installationId: string, fullName: string) {
      const rows = await db
        .selectFrom('repository')
        .select(['project_id as projectId', 'remote', 'branch'])
        .where('provider', '=', 'github')
        .where('installation_id', '=', installationId)
        .execute();
      return rows.filter((r) => r.remote.toLowerCase() === fullName.toLowerCase());
    },

    async removeInstallation(installationId: string): Promise<void> {
      await db.deleteFrom('repository').where('installation_id', '=', installationId).execute();
    },
  };
}
export type Connections = ReturnType<typeof createConnections>;
