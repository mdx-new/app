/**
 * The dashboard editor, end to end: read a page from the repository, preview an edit with
 * the real renderer, and save it as a proposal that waits for a person.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AgentChange, PagePreview, PageSource, Project } from '@mdxnew/api-contract';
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

  it('needs someone signed in', async () => {
    const stranger = createClient(server.app);
    expect((await stranger.request(api('/source?route=/guide/install'))).status).toBe(401);
  });
});
