/**
 * The dashboard editor: read a page's file, preview an edit, save it as a proposal.
 * All of it needs the reviewer role, because it reads the repository and queues a change.
 */
import { z } from 'zod';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';

/** A Markdown file. The folder rules are checked again where the file is opened. */
const pageFile = z
  .string()
  .max(500)
  .regex(/\.mdx?$/i, 'Only .md and .mdx files can be edited here.');
const pageText = z.string().max(500_000);

export function editorRoutes(api: Api, services: Services): void {
  const { editor } = services.agents;
  const reviewer = { kind: 'project', role: 'reviewer' } as const;

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/source',
      summary: 'The file behind a page, from the newest commit of the repository',
      policy: reviewer,
      query: z.object({ route: z.string().min(1).max(500), version: z.string().max(60).optional() }),
    },
    async ({ project, query }) => editor.source(project.id, query.route, query.version),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/preview',
      summary: 'Draw an unsaved page with the project’s theme',
      policy: reviewer,
      body: z.object({ path: pageFile, content: pageText }),
    },
    async ({ project, body }) => editor.preview(project.id, body),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/preview.css',
      summary: 'The stylesheet a preview uses',
      policy: reviewer,
    },
    async ({ project }) =>
      new Response(await editor.stylesheet(project.id), {
        headers: { 'content-type': 'text/css; charset=utf-8' },
      }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes',
      summary: 'Save an edit as a proposed change',
      policy: reviewer,
      body: z.object({
        path: pageFile,
        content: pageText,
        title: z.string().trim().min(1).max(120),
        summary: z.string().trim().max(2_000).default(''),
      }),
    },
    async ({ project, body, user }) => editor.propose(project.id, body, `user:${user.id}`),
  );
}
