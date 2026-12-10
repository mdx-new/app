/**
 * The dashboard editor, end to end: read a page from the repository, preview an edit with
 * the real renderer, and save it as a proposal that waits for a person.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type {
  AgentChange,
  PagePreview,
  PageSource,
  Project,
  ThemePreview,
  ThemeSource,
} from '@mdxnew/api-contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ADMIN, createClient } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let folder: string;
let origin: string;
let server: TestServer;
let owner: Owner;
let project: Project;

const git = (...args: string[]) =>
  execFileSync(
    'git',
    [
      '-C',
      origin,
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'user.name=Maya',
      '-c',
      'user.email=maya@kestrel.example',
      ...args,
    ],
    { stdio: 'ignore' },
  );

const page = '---\ntitle: Install\ndescription: Two minutes.\n---\n\nRun the installer.\n';
const api = (route: string) => `${ADMIN}/api/v1/projects/${project.id}${route}`;
const post = <T>(route: string, json: unknown) => owner.client.json<T>(api(route), { method: 'POST', json });

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  folder = mkdtempSync(path.join(tmpdir(), 'docs-editor-'));
  origin = path.join(folder, 'origin');
  mkdirSync(path.join(origin, 'docs/guide'), { recursive: true });
  writeFileSync(path.join(origin, 'docs.config.json'), JSON.stringify({ name: 'Kestrel' }));
  writeFileSync(path.join(origin, 'theme.json'), JSON.stringify({ brand: '#1F6FEB' }));
  writeFileSync(path.join(origin, 'docs/index.md'), '# Welcome\n');
  writeFileSync(path.join(origin, 'docs/guide/install.md'), page);
  git('init', '--quiet', '--initial-branch=main');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'docs: start');

  server = await testServer({ ALLOW_LOCAL_REPOS: 'true' });
  owner = await setUpOwner(server);
  project = (
    await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Kestrel' },
    })
  ).body;
  const connected = await owner.client.request(api('/repository'), {
    method: 'PUT',
    json: { provider: 'generic', remote: origin, branch: 'main', docsRoot: '' },
  });
  if (connected.status !== 204) throw new Error(`Connecting failed: ${await connected.text()}`);
  await server.platform.jobs.drain();
});

afterAll(async () => {
  await server.dispose();
  rmSync(folder, { recursive: true, force: true });
});

describe('editor', () => {
  it('reads the file behind a page', async () => {
    const source = await owner.client.json<PageSource>(api('/source?route=/guide/install'));
    expect(source.status).toBe(200);
    expect(source.body).toMatchObject({ path: 'docs/guide/install.md', content: page, branch: 'main' });
    expect((await owner.client.json(api('/source?route=/nowhere'))).status).toBe(404);
  });

  it('previews with the published renderer and the project theme', async () => {
    const preview = await post<PagePreview>('/preview', {
      path: 'docs/guide/install.mdx',
      content: `${page}\n<Callout type="warning">Careful.</Callout>\n\n<Nope />\n`,
    });
    expect(preview.body.document).toContain('<h1>Install</h1>');
    expect(preview.body.document).toContain('ds-callout--warning');
    expect(preview.body.diagnostics).toContainEqual(
      expect.objectContaining({ message: expect.stringContaining('Nope') }),
    );
    const css = await owner.client.request(api('/preview.css'));
    expect(css.headers.get('content-type')).toContain('text/css');
    expect(await css.text()).toContain('url("/_studio/theme-fonts/');
  });

  it('reports links and sections that lead nowhere, as a build would', async () => {
    const preview = await post<PagePreview>('/preview', {
      path: 'docs/guide/install.md',
      content: `${page}\n## Next\n\n[Home](/) [Here](#next) [Gone](/nowhere) [Missing](#absent)\n`,
    });
    expect(preview.body.diagnostics.map((problem) => problem.message)).toEqual([
      expect.stringContaining('"/nowhere" leads to a page that does not exist'),
      expect.stringContaining('There is no section "#absent"'),
    ]);
  });

  it('saves an edit as a proposal and leaves the repository alone', async () => {
    const content = page.replace('Run the installer.', 'Run the installer, then restart.');
    const saved = await post<AgentChange>('/changes', {
      path: 'docs/guide/install.md',
      content,
      title: 'Mention the restart',
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      status: 'proposed',
      title: 'Mention the restart',
      additions: 1,
      deletions: 1,
    });
    expect(saved.body.actor).toMatch(/^user:/);
    expect(readFileSync(path.join(origin, 'docs/guide/install.md'), 'utf8')).toBe(page);
  });

  it('refuses files outside the documentation folder, other kinds of file, and no change', async () => {
    const save = (path: string, content = 'x') => post('/changes', { path, content, title: 'x' });
    expect((await save('docs/../../secret.md')).status).toBeGreaterThanOrEqual(400);
    expect((await save('docs.config.json', '{}')).status).toBe(400);
    expect((await save('docs/guide/install.md', page)).status).toBe(400);
  });

  it('prepares a starter draft for a new page and proposes creating it', async () => {
    const draft = await owner.client.json<PageSource>(
      api('/source/new?route=/guide/webhooks&title=Webhooks&template=how-to'),
    );
    expect(draft.status).toBe(200);
    expect(draft.body).toMatchObject({
      path: 'docs/guide/webhooks.mdx',
      route: '/guide/webhooks',
      branch: 'main',
    });
    expect(draft.body.content).toContain('title: "Webhooks"');
    expect(draft.body.content).toContain('pageType: how-to');

    // Existing routes cannot be created twice.
    const taken = await owner.client.json(
      api('/source/new?route=/guide/install&title=Install&template=blank'),
    );
    expect(taken.status).toBe(409);

    const created = await post<AgentChange>('/changes', {
      path: draft.body.path,
      content: draft.body.content,
      title: 'Add Webhooks guide',
      operation: 'create',
    });
    expect(created.status).toBe(200);
    expect(created.body.files).toEqual([
      expect.objectContaining({ path: 'docs/guide/webhooks.mdx', operation: 'create' }),
    ]);

    // Reviewers can preview the newly proposed page visually.
    const rendered = await owner.client.json<PagePreview>(
      api(`/changes/${created.body.id}/preview?path=${encodeURIComponent(draft.body.path)}`),
    );
    expect(rendered.status).toBe(200);
    expect(rendered.body.document).toContain('<h1>Webhooks</h1>');
  });

  it('reads, previews, warns on low contrast, and proposes theme.json changes', async () => {
    const source = await owner.client.json<ThemeSource>(api('/theme'));
    expect(source.status).toBe(200);
    expect(source.body.exists).toBe(true);
    expect(source.body.theme.brand).toBe('#1F6FEB');
    expect(source.body.routes).toContain('/');

    const preview = await post<ThemePreview>('/theme/preview', {
      theme: {
        preset: 'meadow',
        accent: { light: '#EEEEEE' },
        font: 'editorial',
        radius: 'round',
        density: 'compact',
      },
      route: '/guide/install',
    });
    expect(preview.status).toBe(200);
    expect(preview.body.document).toContain('<h1>Install</h1>');
    expect(preview.body.document).toContain('/preview.css?theme=');
    expect(preview.body.warnings.length).toBeGreaterThan(0);
    expect(preview.body.fixedTheme).toBeDefined();

    // Applying the suggested contrast fix clears all contrast warnings.
    const fixedPreview = await post<ThemePreview>('/theme/preview', {
      theme: preview.body.fixedTheme,
      route: '/guide/install',
    });
    expect(fixedPreview.status).toBe(200);
    expect(fixedPreview.body.warnings).toEqual([]);

    // The theme stylesheet URL embedded in the preview document resolves to real CSS.
    const match = /href="([^"]*preview\.css\?theme=[^"]+)"/.exec(preview.body.document);
    expect(match).not.toBeNull();
    const cssRes = await owner.client.request(`${ADMIN}${match![1]}`);
    expect(cssRes.status).toBe(200);
    expect(await cssRes.text()).toContain('--accent: #EEEEEE');

    // Proposing a theme change creates a reviewable theme.json proposal without writing to origin.
    const proposed = await post<AgentChange>('/theme/propose', {
      theme: { preset: 'graphite', brand: '#2F4DBA', radius: 'square', callouts: 'bar' },
      title: 'Switch to Graphite theme',
      summary: 'Tighter look for API docs.',
    });
    expect(proposed.status).toBe(200);
    expect(proposed.body.files).toEqual([
      expect.objectContaining({ path: 'theme.json', operation: 'update' }),
    ]);
    expect(readFileSync(path.join(origin, 'theme.json'), 'utf8')).toBe(JSON.stringify({ brand: '#1F6FEB' }));

    // A reviewer can visually preview the proposed theme.json change too.
    const themeChangePreview = await owner.client.json<PagePreview>(
      api(`/changes/${proposed.body.id}/preview?path=theme.json`),
    );
    expect(themeChangePreview.status).toBe(200);
    expect(themeChangePreview.body.document).toContain('/preview.css?theme=');
  });

  it('generates valid rich starter content for all 10 page templates', async () => {
    const templates = [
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
    ] as const;
    for (const template of templates) {
      const draft = await owner.client.json<PageSource>(
        api(
          `/source/new?route=/templates/${template}&title=${encodeURIComponent(template)}&template=${template}`,
        ),
      );
      expect(draft.status, template).toBe(200);
      expect(draft.body.content, template).toContain(`title: "${template}"`);
      const preview = await post<PagePreview>('/preview', {
        path: draft.body.path,
        content: draft.body.content,
      });
      expect(preview.status, template).toBe(200);
      expect(
        preview.body.diagnostics.filter((d) => d.severity === 'error'),
        template,
      ).toEqual([]);
    }
  });

  it('reads folder structure and proposes navigation (_meta.json) updates', async () => {
    const nav = await owner.client.json<{
      branch: string;
      folders: { folder: string; metaPath: string; entries: { slug: string; kind: string }[] }[];
    }>(api('/navigation'));
    expect(nav.status).toBe(200);
    expect(nav.body.branch).toBe('main');
    const rootFolder = nav.body.folders.find((f) => f.folder === '');
    expect(rootFolder?.entries.map((e) => e.slug)).toContain('index');
    expect(rootFolder?.entries.map((e) => e.slug)).toContain('guide');

    const proposed = await post<AgentChange>('/navigation/propose', {
      title: 'Order top-level sidebar',
      summary: 'Put guide first.',
      folders: [{ folder: '', title: 'Docs', order: ['guide', 'index'] }],
    });
    expect(proposed.status).toBe(200);
    expect(proposed.body.files).toEqual([
      expect.objectContaining({ path: 'docs/_meta.json', operation: 'create' }),
    ]);
  });

  it('sanitizes uploaded SVG assets before proposing them', async () => {
    const malicious =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><rect width="10" height="10" /></svg>';
    const res = await post<{ change: AgentChange; assetPath: string; markdown: string }>('/media/svg', {
      name: 'Flow Diagram.svg',
      svg: malicious,
    });
    expect(res.status).toBe(200);
    expect(res.body.assetPath).toBe('docs/_assets/flow-diagram.svg');
    expect(res.body.markdown).toBe('![flow-diagram](./_assets/flow-diagram.svg)');
    const diff = res.body.change.files[0]?.diff ?? '';
    expect(diff).toContain('<rect');
    expect(diff).not.toContain('<script>');
    expect(diff).not.toContain('onload');
  });

  it('needs someone signed in', async () => {
    const stranger = createClient(server.app);
    expect((await stranger.request(api('/source?route=/guide/install'))).status).toBe(401);
    expect((await stranger.request(api('/theme'))).status).toBe(401);
  });
});
