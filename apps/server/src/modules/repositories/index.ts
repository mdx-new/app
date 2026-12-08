/** Connecting repositories and building them on the server. */
import type { PullRequestPort } from '@mdxnew/authoring';
import { createGitHubApp, verifyWebhook } from '@mdxnew/git';
import type { Platform } from '../../platform/index.ts';
import { forgetCheckout } from '../agents/index.ts';
import type { Publishing } from '../publishing/index.ts';
import { type BuildsDeps, createBuilds } from './builds.ts';
import { createConnections } from './connections.ts';
import { createWebhooks } from './webhooks.ts';

/**
 * What the feedback board needs from GitHub, and what GitHub tells it back.
 *
 * The board is a separate module, so it is handed these as functions rather than importing
 * this one. `onIssue` is set by the composition root after both modules exist, which is the
 * one place allowed to know about both.
 */
export interface IssueEvent {
  projectId: string;
  number: number;
  action: string;
  stateReason: string | null;
  actor: string;
}

export interface IssueHooks {
  onIssue?(event: IssueEvent): Promise<string>;
}

export function createRepositories(
  platform: Platform,
  publishing: Publishing,
  siteUrl: BuildsDeps['siteUrl'],
  hooks: IssueHooks = {},
) {
  const settings = platform.config.github;
  const github = settings ? createGitHubApp(settings) : null;
  const connections = createConnections(platform, github);
  const builds = createBuilds({ platform, publishing, connections, github, siteUrl });
  const webhooks = createWebhooks(platform, publishing, connections, builds, hooks);

  return {
    connections,
    builds,
    webhooks,
    githubConfigured: github !== null,

    /** The address and a fresh credential for downloading a project's repository. */
    remoteFor: (projectId: string) => connections.remoteFor(projectId),

    /** The branch a pull request should merge into: the one the site is built from. */
    async defaultBranch(projectId: string): Promise<string | null> {
      const found = await connections.row(projectId);
      return found?.branch ?? null;
    },

    /**
     * The four GitHub calls a pull request needs, bound to one project.
     *
     * Null when the project is not connected through the GitHub App, because a pull request
     * needs a credential that can write to the repository, and only the App has one.
     */
    async pullRequestPort(projectId: string): Promise<PullRequestPort | null> {
      const found = await connections.row(projectId);
      if (found?.provider !== 'github' || !found.installation_id || !github) return null;
      const installationId = found.installation_id;
      const fullName = found.remote;
      return {
        branchHead: (branch) => github.branchHead(installationId, fullName, branch),
        createBranch: (branch, from) => github.createBranch(installationId, fullName, branch, from),
        commitFiles: (input) => github.commitFiles(installationId, fullName, input),
        openPullRequest: (input) => github.openPullRequest(installationId, fullName, input),
      };
    },
    /**
     * The three GitHub calls the feedback board needs, bound to one project.
     *
     * Null when the project is not connected through the GitHub App, because opening an
     * issue needs a credential that can write to the repository.
     */
    async issuePort(projectId: string) {
      const found = await connections.row(projectId);
      if (found?.provider !== 'github' || !found.installation_id || !github) return null;
      const installationId = found.installation_id;
      const fullName = found.remote;
      return {
        createIssue: (input: { title: string; body: string; labels: string[] }) =>
          github.createIssue(installationId, fullName, input),
        commentOnIssue: (number: number, body: string) =>
          github.commentOnIssue(installationId, fullName, number, body),
        setIssueState: (number: number, state: 'open' | 'closed') =>
          github.setIssueState(installationId, fullName, number, state),
      };
    },
    isFromGitHub: (body: Buffer, signature: string | undefined) =>
      settings !== null && verifyWebhook(settings.webhookSecret, body, signature),

    /** Disconnects a project and deletes the downloaded copies. */
    async disconnect(projectId: string): Promise<void> {
      await connections.remove(projectId);
      await builds.forget(projectId);
      // The agent's copy of the repository belongs to the agents module, so it removes
      // it. Deleting a project goes through here too, so both paths are covered.
      await forgetCheckout(platform, projectId);
    },
  };
}
export type Repositories = ReturnType<typeof createRepositories>;
