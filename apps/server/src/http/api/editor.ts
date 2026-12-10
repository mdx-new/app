/**
 * The dashboard editor: read a page's file, preview an edit, save it as a proposal, and
 * edit the project's visual theme.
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
const pageTemplate = z.enum([
  'quickstart',
  'api-endpoint',
  'how-to',
  'tutorial',
  'reference',
  'explanation',
  'migration',
  'troubleshooting',
  'changelog',
  'blank',
]);

export function editorRoutes(api: Api, services: Services): void {
  const { editor } = services.agents;
  const viewer = { kind: 'project', role: 'viewer' } as const;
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
      method: 'get',
      path: '/projects/:projectId/source/new',
      summary: 'Prepare a starter file for a brand-new page',
      policy: reviewer,
      query: z.object({
        route: z.string().min(1).max(500),
        title: z.string().trim().min(1).max(160),
        template: pageTemplate.default('blank'),
        version: z.string().max(60).optional(),
      }),
    },
    async ({ project, query }) => editor.newSource(project.id, query),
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
      policy: viewer,
      query: z.object({ theme: z.string().max(16_000).optional() }),
    },
    async ({ project, query }) =>
      new Response(await editor.stylesheet(project.id, query.theme), {
        headers: { 'content-type': 'text/css; charset=utf-8' },
      }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changes',
      summary: 'Save an edit or new page as a proposed change',
      policy: reviewer,
      body: z.object({
        path: pageFile,
        content: pageText,
        title: z.string().trim().min(1).max(120),
        summary: z.string().trim().max(2_000).default(''),
        operation: z.enum(['update', 'create']).default('update'),
      }),
    },
    async ({ project, body, user }) => editor.propose(project.id, body, `user:${user.id}`),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/theme',
      summary: 'Read the project’s theme settings for the visual theme editor',
      policy: reviewer,
    },
    async ({ project }) => editor.theme(project.id),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/theme/preview',
      summary: 'Render a sample page with unsaved theme settings',
      policy: reviewer,
      body: z.object({
        theme: z.record(z.string(), z.unknown()),
        route: z.string().max(500).optional(),
      }),
    },
    async ({ project, body }) =>
      editor.previewTheme(project.id, {
        theme: body.theme,
        route: body.route,
      }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/theme/propose',
      summary: 'Propose a theme.json change for review',
      policy: reviewer,
      body: z.object({
        theme: z.record(z.string(), z.unknown()),
        title: z.string().trim().min(1).max(120),
        summary: z.string().trim().max(2_000).default(''),
      }),
    },
    async ({ project, body, user }) =>
      editor.proposeTheme(
        project.id,
        {
          theme: body.theme,
          title: body.title,
          summary: body.summary,
        },
        `user:${user.id}`,
      ),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changes/:changeId/preview',
      summary: 'Render a proposed page or theme change visually for review',
      policy: viewer,
      query: z.object({ path: z.string().min(1).max(500) }),
    },
    async ({ project, param, query }) => editor.previewChange(project.id, param('changeId'), query.path),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/navigation',
      summary: 'Read sidebar folder structure and _meta.json files for the visual Navigation editor',
      policy: reviewer,
    },
    async ({ project }) => editor.navigation(project.id),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/navigation/propose',
      summary: 'Propose sidebar navigation (_meta.json) changes for review',
      policy: reviewer,
      body: z.object({
        title: z.string().trim().min(1).max(120),
        summary: z.string().trim().max(2_000).default(''),
        folders: z
          .array(
            z.object({
              folder: z.string().max(240),
              title: z.string().max(80).optional(),
              collapsed: z.boolean().optional(),
              order: z.array(z.string().min(1).max(120)).max(200),
            }),
          )
          .min(1)
          .max(100),
      }),
    },
    async ({ project, body, user }) => editor.proposeNavigation(project.id, body, `user:${user.id}`),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/media/svg',
      summary: 'Sanitize and propose uploading an SVG asset into docs/_assets/',
      policy: reviewer,
      body: z.object({
        name: z.string().trim().min(1).max(120),
        svg: z.string().min(1).max(500_000),
        title: z.string().trim().max(120).optional(),
      }),
    },
    async ({ project, body, user }) => editor.proposeSvgAsset(project.id, body, `user:${user.id}`),
  );
}
