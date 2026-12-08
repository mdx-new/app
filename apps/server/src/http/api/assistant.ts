/** The reader assistant: which model answers, what it may cost, and what it has cost. */
import type { AssistantSettings, AssistantUsage } from '@mdxnew/api-contract';
import { z } from 'zod';
import { createQuestions } from '../../modules/assistant/index.ts';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';

const provider = z.enum(['anthropic', 'openai', 'google', 'openai-compatible']);
/** Millionths of a currency unit, so a price of $3 per million tokens is 3_000_000. */
const micros = z.number().int().min(0).max(1_000_000_000);

export function assistantRoutes(api: Api, services: Services): void {
  const { assistantSettings } = services;
  const questions = createQuestions(services.platform.database.db);
  const viewer = { kind: 'project', role: 'viewer' } as const;
  const reviewer = { kind: 'project', role: 'reviewer' } as const;
  const admin = { kind: 'project', role: 'admin' } as const;

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/assistant',
      summary: 'The assistant settings and this month’s cost',
      policy: viewer,
    },
    async ({ project }): Promise<{ settings: AssistantSettings | null; usage: AssistantUsage }> => ({
      settings: await assistantSettings.get(project.id),
      usage: await assistantSettings.usage(project.id),
    }),
  );

  api.route(
    {
      method: 'put',
      path: '/projects/:projectId/assistant',
      summary: 'Turn the assistant on and choose its model',
      policy: admin,
      body: z.object({
        enabled: z.boolean().optional(),
        provider: provider.optional(),
        model: z.string().trim().max(120).optional(),
        baseUrl: z.string().trim().max(300).nullable().optional(),
        /** A new key. An empty string removes the stored one; leaving it out keeps it. */
        apiKey: z.string().max(400).optional(),
        storeConversations: z.boolean().optional(),
        monthlyCapMicros: micros.nullable().optional(),
        inputPriceMicros: micros.optional(),
        outputPriceMicros: micros.optional(),
      }),
    },
    async ({ project, body }) => assistantSettings.save(project.id, body),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/assistant',
      summary: 'Remove the assistant and its stored key',
      policy: admin,
    },
    async ({ project }) => {
      await assistantSettings.remove(project.id);
    },
  );

  // ---- unanswered questions ---------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/questions',
      summary: 'Questions the assistant could not answer, most recently asked first',
      policy: viewer,
    },
    async ({ project }) => ({
      questions: (await questions.list(project.id)).map((row) => ({
        id: row.id,
        question: row.question,
        kind: row.kind,
        asks: row.asks,
        firstAskedAt: row.first_asked_at,
        lastAskedAt: row.last_asked_at,
      })),
    }),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/questions/:questionId',
      summary: 'Dismiss a question the writers have handled',
      policy: reviewer,
    },
    async ({ project, param }) => ({
      removed: await questions.dismiss(project.id, param('questionId')),
    }),
  );
}
