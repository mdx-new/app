/** The dashboard files, and the answers its screens are built on. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { PageList, Project, ProjectDetail, ReleaseList } from '@mdxnew/api-contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import { deploy } from '../../cli/src/commands/deploy.ts';
import { ADMIN, createClient, DOCS } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let dist: string;
let server: TestServer;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  dist = mkdtempSync(path.join(tmpdir(), 'docs-studio-'));
  mkdirSync(path.join(dist, 'assets'));
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Dashboard</title>');
  writeFileSync(path.join(dist, 'assets/app-abc123.js'), 'console.log("app")');
  server = await testServer({ STUDIO_DIR: dist });
});

afterAll(async () => {
  vi.restoreAllMocks();
  rmSync(dist, { recursive: true, force: true });
  await server.dispose();
});

const get = (url: string) => createClient(server.app).request(url);

describe('serving the dashboard', () => {
  it('sends the admin address to the dashboard', async () => {
    const response = await get(`${ADMIN}/`);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/_studio/');
    expect((await get(`${ADMIN}/_studio`)).headers.get('location')).toBe('/_studio/');
  });

  it('answers every screen address with the app, under a strict policy', async () => {
    for (const route of [
      '/_studio/',
      '/_studio/projects/abc/releases',
      '/_studio/sign-in?error=EXPIRED_TOKEN',
    ]) {
      const response = await get(`${ADMIN}${route}`);
      expect(response.status, route).toBe(200);
      expect(await response.text()).toContain('<title>Dashboard</title>');
      expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
      expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(response.headers.get('cache-control')).toBe('no-cache');
    }
  });

  it('keeps built files for good and never reaches outside its folder', async () => {
    const asset = await get(`${ADMIN}/_studio/assets/app-abc123.js`);
    expect(asset.headers.get('content-type')).toContain('javascript');
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect((await get(`${ADMIN}/_studio/assets/missing.js`)).status).toBe(404);
    const outside = await get(`${ADMIN}/_studio/assets/..%2F..%2F..%2Fetc%2Fpasswd`);
    expect(outside.status).toBe(404);
  });

  it('is not served from the address readers use', async () => {
    const response = await get(`${DOCS}/_studio/`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('<title>Dashboard</title>');
  });

  it('says what to do when the dashboard was never built', async () => {
    const bare = await testServer({ STUDIO_DIR: path.join(dist, 'nothing-here') });
    try {
      const response = await createClient(bare.app).request(`${ADMIN}/_studio/`);
      expect(response.status).toBe(503);
      expect(await response.text()).toContain('pnpm --filter @mdxnew/studio build');
    } finally {
      await bare.dispose();
    }
  });
});

describe('what the screens read', () => {
  let owner: Owner;
  let project: Project;
  let site: Fixture;
  const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;

  beforeAll(async () => {
    owner = await setUpOwner(server);
    project = (
      await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
        method: 'POST',
        json: { name: 'Kestrel' },
      })
    ).body;
    const { body } = await owner.client.json<{ token: string; id: string }>(api('/tokens'), {
      method: 'POST',
      json: { name: 'Nightly CI', kind: 'deploy' },
    });
    site = fixture({
      'docs.config.json': { name: 'Kestrel', basePath: '/docs/' },
      'docs/index.md': '# Welcome\n',
    });
    for (const environment of ['production', 'try-it']) {
      await deploy({
        root: site.root,
        outDir: path.join(site.root, 'dist'),
        server: ADMIN,
        project: project.id,
        token: body.token,
        environment,
        untrusted: false,
        fetch: async (input, init) => server.app.request(String(input), init),
      });
    }
    // A revoked token must still be named on the releases it published.
    await owner.client.request(api(`/tokens/${body.id}`), { method: 'DELETE' });
  });
  afterAll(() => site.dispose());

  it('gives each environment its own address', async () => {
    const { body } = await owner.client.json<ProjectDetail>(api());
    expect(body.role).toBe('owner');
    expect(Object.fromEntries(body.environments.map((e) => [e.name, e.url]))).toEqual({
      production: 'http://docs.localhost:3000',
      'try-it': 'http://try-it--kestrel.docs.localhost:3000',
    });
  });

  it('names who published instead of showing internal ids', async () => {
    const { body } = await owner.client.json<ReleaseList>(api('/releases'));
    expect(body.releases.map((r) => r.createdByName)).toEqual(['Token “Nightly CI”', 'Token “Nightly CI”']);
    expect(body.history[0]!.actorName).toBe('Token “Nightly CI”');
  });

  it('says which path the site lives under, so links to pages work', async () => {
    const { body } = await owner.client.json<PageList>(api('/pages'));
    expect(body.basePath).toBe('/docs/');
    expect(body.pages[0]).toMatchObject({ route: '/', title: 'Welcome', audiences: [] });
  });
});
