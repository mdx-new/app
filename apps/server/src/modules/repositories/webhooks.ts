/**
 * What happens when GitHub tells us something changed. The signature is checked before
 * this is called; repeated deliveries are recognised and ignored.
 */
import { z } from 'zod';
import type { Platform } from '../../platform/index.ts';
import { PRODUCTION, type Publishing } from '../publishing/index.ts';
import type { Builds } from './builds.ts';
import type { Connections } from './connections.ts';
import type { IssueHooks } from './index.ts';

const common = {
  installation: z.object({ id: z.number() }),
  repository: z.object({ full_name: z.string() }),
  sender: z.object({ login: z.string() }),
};
const push = z.object({ ...common, ref: z.string(), after: z.string(), deleted: z.boolean().default(false) });
const pullRequest = z.object({
  ...common,
  action: z.string(),
  number: z.number().int().positive(),
  pull_request: z.object({
    head: z.object({
      sha: z.string(),
      ref: z.string(),
      repo: z.object({ full_name: z.string() }).nullable(),
    }),
    base: z.object({ ref: z.string() }),
  }),
});
const installation = z.object({ action: z.string(), installation: z.object({ id: z.number() }) });
const issue = z.object({
  ...common,
  action: z.string(),
  issue: z.object({
    number: z.number().int().positive(),
    state_reason: z.string().nullable().default(null),
  }),
});

export function createWebhooks(
  platform: Platform,
  publishing: Publishing,
  connections: Connections,
  builds: Builds,
  hooks: IssueHooks = {},
) {
  const { db } = platform.database;

  async function firstTime(deliveryId: string): Promise<boolean> {
    const now = Date.now();
    await db
      .deleteFrom('webhook_delivery')
      .where('received_at', '<', now - 7 * 86_400_000)
      .execute();
    const result = await db
      .insertInto('webhook_delivery')
      .values({ provider: 'github', delivery_id: deliveryId, received_at: now })
      .onConflict((c) => c.columns(['provider', 'delivery_id']).doNothing())
      .executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0) > 0;
  }

  async function onPush(payload: z.infer<typeof push>): Promise<number> {
    if (payload.deleted) return 0;
    const projects = await connections.onGitHub(
      String(payload.installation.id),
      payload.repository.full_name,
    );
    const wanted = projects.filter((p) => payload.ref === `refs/heads/${p.branch}`);
    for (const project of wanted) {
      await builds.queue(project.projectId, {
        environment: PRODUCTION,
        branch: project.branch,
        commit: payload.after,
        createdBy: `github:${payload.sender.login}`,
      });
    }
    return wanted.length;
  }

  async function onPullRequest(payload: z.infer<typeof pullRequest>): Promise<number> {
    const { head, base } = payload.pull_request;
    const projects = await connections.onGitHub(
      String(payload.installation.id),
      payload.repository.full_name,
    );
    const wanted = projects.filter((p) => p.branch === base.ref);
    const environment = `pr-${payload.number}`;
    let acted = 0;
    for (const project of wanted) {
      if (payload.action === 'closed') {
        await builds.cancelWaiting(project.projectId, environment);
        await publishing.removeEnvironment(project.projectId, environment);
        acted++;
      } else if (['opened', 'reopened', 'synchronize'].includes(payload.action)) {
        // A pull request from a fork is written by someone outside the team: no preview.
        if (head.repo?.full_name !== payload.repository.full_name) continue;
        await builds.queue(project.projectId, {
          environment,
          branch: head.ref,
          commit: head.sha,
          createdBy: `github:${payload.sender.login}`,
        });
        acted++;
      }
    }
    return acted;
  }

  /**
   * An issue was closed or reopened. The feedback board decides what that means; this only
   * finds which projects the repository belongs to and passes the news on.
   */
  async function onIssue(payload: z.infer<typeof issue>): Promise<number> {
    if (!hooks.onIssue) return 0;
    const projects = await connections.onGitHub(
      String(payload.installation.id),
      payload.repository.full_name,
    );
    let acted = 0;
    for (const project of projects) {
      const result = await hooks.onIssue({
        projectId: project.projectId,
        number: payload.issue.number,
        action: payload.action,
        stateReason: payload.issue.state_reason,
        actor: `github:${payload.sender.login}`,
      });
      if (result !== 'ignored' && result !== 'no request for that issue') acted++;
    }
    return acted;
  }

  return {
    /** Returns what was done, which GitHub shows in its delivery log. */
    async receive(event: string, deliveryId: string, body: unknown): Promise<string> {
      if (!(await firstTime(deliveryId))) return 'already handled';
      if (event === 'push') {
        const parsed = push.safeParse(body);
        return parsed.success ? `queued ${await onPush(parsed.data)}` : 'ignored';
      }
      if (event === 'pull_request') {
        const parsed = pullRequest.safeParse(body);
        return parsed.success ? `handled ${await onPullRequest(parsed.data)}` : 'ignored';
      }
      if (event === 'installation') {
        const parsed = installation.safeParse(body);
        if (parsed.success && ['deleted', 'suspend'].includes(parsed.data.action)) {
          await connections.removeInstallation(String(parsed.data.installation.id));
          return 'disconnected';
        }
      }
      if (event === 'issues') {
        const parsed = issue.safeParse(body);
        return parsed.success ? `handled ${await onIssue(parsed.data)}` : 'ignored';
      }
      return 'ignored';
    },
  };
}
