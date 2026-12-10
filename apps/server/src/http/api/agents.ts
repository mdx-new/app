/**
 * The agent API: tokens, proposed changes, approvals, pull requests, the audit log and the
 * built-in agent.
 *
 * Every route is a project route, so the same rule applies as everywhere else: you must be
 * a member of the organization that owns the project. Reading a change needs the viewer
 * role; deciding one needs the reviewer role, because applying a change writes files and
 * opening a pull request writes to a repository.
 */
import { roleAtLeast } from '@mdxnew/access-policy';
import type { AgentRunEvent, AgentTokenScope } from '@mdxnew/api-contract';
import { z } from 'zod';
import { createAgentReport } from '../../modules/agents/index.ts';
import { Problem } from '../../platform/http/errors.ts';
import { hit } from '../../platform/ratelimit.ts';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';

const scope = z.enum(['read', 'write', 'apply', 'pull_request']);

export function agentRoutes(api: Api, services: Services): void {
  const { agents } = services;
  const viewer = { kind: 'project', role: 'viewer' } as const;
  const admin = { kind: 'project', role: 'admin' } as const;
  // These also take an agent token whose scope fits: a person needs the role, a token
  // needs the scope, and a token can never administer other tokens.
  const agentReader = { kind: 'project-agent', role: 'viewer', scope: 'read' } as const;
  const agentWriter = { kind: 'project-agent', role: 'reviewer', scope: 'write' } as const;
  const agentDecider = { kind: 'project-agent', role: 'reviewer', scope: 'apply' } as const;
  const agentPuller = { kind: 'project-agent', role: 'reviewer', scope: 'pull_request' } as const;

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/agent-tokens',
      summary: 'The tokens agents use for this project',
      policy: viewer,
    },
    async ({ project }) => ({ tokens: await agents.tokens.list(project.id) }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/agent-tokens',
      summary: 'Make a token for an agent. The token is shown once.',
      policy: admin,
      body: z.object({
        name: z.string().trim().min(1).max(80),
        scopes: z.array(scope).min(1).max(4),
        /** Days until it stops working. Left out, it does not expire. */
        expiresInDays: z.number().int().min(1).max(3650).optional(),
      }),
    },
    async ({ project, body, user }) => {
      const created = await agents.tokens.create({
        projectId: project.id,
        name: body.name,
        scopes: body.scopes as AgentTokenScope[],
        createdBy: user.id,
        expiresAt: body.expiresInDays ? Date.now() + body.expiresInDays * 86_400_000 : null,
      });
      await agents.audit.record(project.id, {
        actor: `user:${user.id}`,
        action: 'token.created',
        subject: created.record.id,
        detail: { name: body.name, scopes: body.scopes },
      });
      return { id: created.record.id, token: created.token, record: created.record };
    },
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/agent-tokens/:tokenId',
      summary: 'Stop a token from working',
      policy: admin,
    },
    async ({ project, param, user }) => {
      const revoked = await agents.tokens.revoke(project.id, param('tokenId'));
      await agents.audit.record(project.id, {
        actor: `user:${user.id}`,
        action: 'token.revoked',
        subject: param('tokenId'),
        outcome: revoked ? 'ok' : 'failed',
      });
      if (!revoked) return { revoked: false };
      return { revoked: true };
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changes',
      summary: 'Changes agents proposed, newest first',
      policy: agentReader,
      query: z.object({ status: z.enum(['proposed', 'applied', 'rejected']).optional() }),
    },
    async ({ project, query }) => ({
      changes: await agents.changes.list(project.id, query.status ? { status: query.status } : {}),
    }),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changes/:changeId',
      summary: 'One proposed change, with its diff',
      policy: agentReader,
    },
    async ({ project, param }) => agents.changes.get(project.id, param('changeId')),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changes/:changeId/comments',
      summary: 'The conversation on a change, oldest first',
      policy: viewer,
    },
    async ({ project, param }) => ({
      comments: await agents.changes.comments(project.id, param('changeId')),
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes/:changeId/comments',
      summary: 'Comment on a change. Any member who may read it may write here.',
      policy: viewer,
      body: z.object({ body: z.string().trim().min(1).max(2_000) }),
    },
    async ({ project, param, body, user }) => ({
      comment: await agents.changes.addComment(project.id, param('changeId'), user.id, body.body),
    }),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/changes/:changeId/comments/:commentId',
      summary: 'Delete a comment: its author, or a reviewer',
      policy: viewer,
    },
    async ({ project, param, user, role }) => {
      await agents.changes.removeComment(project.id, param('changeId'), param('commentId'), {
        userId: user.id,
        reviewer: roleAtLeast(role, 'reviewer'),
      });
      return { removed: true };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes/:changeId/apply',
      summary: 'Accept a proposed change: commit it to a docs branch and open a pull request',
      policy: agentDecider,
    },
    async ({ project, param, actor, c }) => {
      // Read by hand rather than through a body schema: the field is optional, and an
      // apply with no body at all must keep working as it did.
      const body = (await c.req.json().catch(() => ({}))) as { confirmLeak?: boolean };
      return agents.accept(project.id, param('changeId'), actor, {
        ...(body.confirmLeak === true ? { confirmLeak: true } : {}),
      });
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes/:changeId/reject',
      summary: 'Throw a proposed change away',
      policy: agentDecider,
    },
    async ({ project, param, actor }) => agents.changes.reject(project.id, param('changeId'), actor),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes/:changeId/pull-request',
      summary: 'Open a pull request for a proposed change without accepting it',
      policy: agentPuller,
    },
    async ({ project, param, actor, c }) => {
      // Read by hand like the apply route: the confirmation is optional, and a request
      // with no body at all must keep working.
      const body = (await c.req.json().catch(() => ({}))) as { confirmLeak?: boolean };
      return agents.openPullRequest(project.id, param('changeId'), actor, {
        ...(body.confirmLeak === true ? { confirmLeak: true } : {}),
      });
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/audit',
      summary: 'What agents did, newest first',
      policy: agentReader,
      query: z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
    },
    async ({ project, query }) => ({
      entries: await agents.audit.list(project.id, query.limit ? { limit: query.limit } : {}),
    }),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/agent-report',
      summary: 'What agents read through MCP: totals by tool, the top pages and recent failures',
      policy: viewer,
      query: z.object({ days: z.coerce.number().int().min(1).max(90).optional() }),
    },
    async ({ project, query }) =>
      createAgentReport(services.platform.database.db).summary(
        project.id,
        query.days ? { days: query.days } : {},
      ),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/agent',
      summary: 'Ask the built-in documentation agent to do something',
      policy: agentWriter,
      body: z.object({
        task: z.string().trim().min(1).max(4_000),
        /** Answer with one JSON object instead of a stream of events. */
        stream: z.boolean().optional(),
      }),
    },
    async ({ project, body, actor, c }) => {
      const limit = await hit(services.platform.database.db, `agent:${project.id}`, 30, 3_600_000);
      if (!limit.allowed) {
        c.header('retry-after', String(limit.retryAfterSeconds));
        throw new Problem(429, 'rate_limited', 'Too many agent runs this hour. Try again shortly.');
      }

      const settings = await services.assistantSettings.get(project.id);
      if (settings?.monthlyCapMicros !== null && settings?.monthlyCapMicros !== undefined) {
        const usage = await services.assistantSettings.usage(project.id);
        if (usage.costMicros >= settings.monthlyCapMicros) {
          await agents.audit.record(project.id, {
            actor,
            action: 'agent.run',
            outcome: 'refused',
            detail: { reason: 'monthly cap reached' },
          });
          throw new Problem(
            429,
            'budget_reached',
            'This project reached its monthly AI budget cap. Increase the limit in Assistant settings.',
          );
        }
      }

      const recordUsage = async (event: AgentRunEvent) => {
        if (event.type !== 'done' || (!event.inputTokens && !event.outputTokens)) return;
        const inputRate = settings?.inputPriceMicros ?? 0;
        const outputRate = settings?.outputPriceMicros ?? 0;
        const costMicros = Math.round(
          (event.inputTokens * inputRate + event.outputTokens * outputRate) / 1_000_000,
        );
        await services.assistantSettings.record(project.id, {
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          costMicros,
          outcome: event.outcome === 'failed' ? 'error' : 'answered',
        });
      };

      const events = agents.run({
        projectId: project.id,
        task: body.task,
        actor,
        scopes: ['read', 'write'],
        signal: c.req.raw.signal,
      });

      if (body.stream === false) {
        const all: AgentRunEvent[] = [];
        for await (const event of events) {
          all.push(event);
          await recordUsage(event);
        }
        return { events: all };
      }

      // Server-sent events, so the dashboard can show the agent working rather than wait.
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            for await (const event of events) {
              await recordUsage(event);
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : 'The run failed.';
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', message })}\n\n`));
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
          // Tells nginx to pass each step on at once instead of collecting the whole answer.
          'x-accel-buffering': 'no',
        },
      });
    },
  );
}
