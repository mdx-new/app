/**
 * Agent-native documentation: tokens, proposals, approvals, the audit log, pull requests and
 * the built-in agent.
 *
 * The module owns one idea: an agent proposes, a person decides. Everything here exists to
 * make that true in practice. A token says what an agent may do. A change is stored as
 * operations and checked again when it is applied, so a stale proposal cannot overwrite
 * newer work. The audit log records refusals as well as successes. And a pull request is
 * the review a team already has, so an agent's work can arrive there instead of as a push.
 */

import type { ModelPort } from '@mdxnew/agent-core';
import type { AgentChange } from '@mdxnew/api-contract';
import {
  checkChanges,
  fileWorkspace,
  isLeakNote,
  type OpenedPullRequest,
  openChangePullRequest,
} from '@mdxnew/authoring';
import { conflict } from '../../platform/http/errors.ts';
import type { Platform } from '../../platform/index.ts';
import { createAudit } from './audit.ts';
import { createAgentChanges } from './changes.ts';
import { createCheckouts, type RepositorySource } from './checkouts.ts';
import { createEditor } from './editor.ts';
import { type RunInput, runDocumentationAgent } from './run.ts';
import { createAgentTokens } from './tokens.ts';

export type { AgentChange, AuditEntry, ChangeFile, ChangeStatus } from '@mdxnew/api-contract';
export { type AuditInput, type AuditOutcome, createAudit } from './audit.ts';
export { type AgentChanges, createAgentChanges } from './changes.ts';
export { type Checkout, type Checkouts, createCheckouts, forgetCheckout } from './checkouts.ts';
export {
  type AgentCaller,
  type AgentReportStore,
  type CallerInfo,
  createAgentReport,
  type WatchedSource,
} from './report.ts';
export { type RunInput, runDocumentationAgent } from './run.ts';
export {
  AGENT_SCOPES,
  type AgentPrincipal,
  type AgentToken,
  type AgentTokenScope,
  type AgentTokens,
  allows,
  createAgentTokens,
} from './tokens.ts';
export {
  createLeakLedger,
  documentationTools,
  type LeakLedger,
  type ReadRecord,
  type ToolDependencies,
} from './tools.ts';

/** What the repositories module must provide. */
export interface PullRequestSource extends RepositorySource {
  defaultBranch(projectId: string): Promise<string | null>;
  pullRequestPort(projectId: string): Promise<import('@mdxnew/authoring').PullRequestPort | null>;
}

export interface AgentDependencies {
  platform: Platform;
  repositories: PullRequestSource;
  /** The model this project chose, or null when none is set up. */
  modelFor(projectId: string): Promise<ModelPort | null>;
}

export function createAgents(deps: AgentDependencies) {
  const { platform, repositories } = deps;
  const { db } = platform.database;
  const tokens = createAgentTokens(db);
  const audit = createAudit(db);
  const checkouts = createCheckouts(platform, repositories);
  const changes = createAgentChanges({
    db,
    audit,
    workspaceFor: (projectId) => checkouts.ensure(projectId),
  });

  /**
   * The gate for a change that may copy restricted text: refused until a person confirms,
   * whichever way it would reach a branch (accepting it, or opening a pull request for it),
   * with the confirmation written to the audit log.
   */
  async function confirmLeaks(
    projectId: string,
    change: { id: string; title: string; notes: string[] },
    actor: string,
    options: { confirmLeak?: boolean },
    through: 'apply' | 'pull_request',
  ): Promise<void> {
    const leakNotes = change.notes.filter(isLeakNote);
    if (leakNotes.length === 0) return;
    if (!options.confirmLeak)
      throw conflict(
        `This change may copy restricted text. ${leakNotes.join(' ')} Do it again with confirmation if that is intended.`,
      );
    await audit.record(projectId, {
      actor,
      action: 'change.leak_confirmed',
      subject: change.id,
      detail: { title: change.title, notes: leakNotes, through },
    });
  }

  return {
    tokens,
    audit,
    changes,
    checkouts,
    editor: createEditor({ checkouts, changes }),

    /** Runs the built-in agent. The caller writes the events out as they arrive. */
    run(input: RunInput) {
      return runDocumentationAgent({ changes, checkouts, audit, modelFor: deps.modelFor }, input);
    },

    /**
     * Accepts a change: commits it to a docs branch and opens a pull request.
     *
     * This is the only way a change reaches the repository, because the production branch
     * is never written to directly. The change is checked against the checkout as it is
     * now, so a proposal that no longer applies is refused with a reason instead of
     * overwriting newer work.
     */
    async accept(
      projectId: string,
      changeId: string,
      actor: string,
      options: { confirmLeak?: boolean } = {},
    ): Promise<AgentChange> {
      const change = await changes.get(projectId, changeId);
      if (change.status !== 'proposed') throw conflict(`That change was already ${change.status}.`);
      // Opening the pull request is where the leak gate sits, so it is not repeated here.
      const opened = await this.openPullRequest(projectId, changeId, actor, options);
      return changes.markApplied(projectId, changeId, actor, {
        url: opened.url,
        number: opened.number,
      });
    },

    /**
     * Opens a pull request for a change without deciding it.
     *
     * A reviewer may want to see the checks run before accepting, so this leaves the change
     * proposed. The branch is written from the change set, so the folder on the server and
     * the branch on GitHub both start from the same commit and a reviewer sees exactly what
     * the agent proposed.
     */
    async openPullRequest(
      projectId: string,
      changeId: string,
      actor: string,
      options: { confirmLeak?: boolean } = {},
    ): Promise<OpenedPullRequest> {
      const change = await changes.get(projectId, changeId);
      if (change.status === 'rejected') throw conflict('That change was rejected.');
      // Text copied out of a restricted page into a more public one needs a person to say
      // they mean it, and this writes the text to a branch just as accepting does. The
      // notes name the page and its labels, never the text itself.
      await confirmLeaks(projectId, change, actor, options, 'pull_request');
      const port = await repositories.pullRequestPort(projectId);
      if (!port) {
        throw conflict(
          'This project is not connected through the GitHub App, so a pull request cannot be opened. Connect GitHub, or apply the change with the command line against your own checkout.',
        );
      }
      const base = await repositories.defaultBranch(projectId);
      if (!base) throw conflict('This project has no branch to merge into.');
      const { docsRoot } = await repositories.remoteFor(projectId);
      const set = await changes.set(projectId, changeId);
      // The checkout is fetched again and checked in one go, so the files the change is
      // validated against are the files the branch is written from.
      let refreshed = false;
      const result = await checkouts
        .withFresh(projectId, async (checkout) => {
          refreshed = true;
          const workspace = fileWorkspace(checkout.root, checkout.contentDir);
          // Checked before anything is committed, so a stale proposal never reaches a branch.
          try {
            await checkChanges(workspace, set);
            await changes.stillApplies(set, workspace);
          } catch (error) {
            const message = error instanceof Error ? error.message : 'unknown';
            await audit.record(projectId, {
              actor,
              action: 'change.pull_request',
              subject: changeId,
              outcome: 'failed',
              detail: { message },
            });
            throw conflict(`That change no longer applies: ${message}`);
          }
          return openChangePullRequest(port, workspace, set, {
            base,
            prefix: docsRoot,
            footer: `Proposed by ${actor} through the documentation agent.`,
          });
        })
        .catch((error: unknown) => {
          if (refreshed) throw error;
          throw conflict(
            `The repository could not be read before applying the change: ${
              error instanceof Error ? error.message : 'unknown'
            }`,
          );
        });
      await changes.attachPullRequest(projectId, changeId, { url: result.url, number: result.number }, actor);
      return result;
    },
  };
}

export type Agents = ReturnType<typeof createAgents>;
