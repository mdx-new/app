/**
 * Building from a repository, with a real Git repository on disk and a stand-in for
 * GitHub's API. Nothing here reaches the internet.
 */
import { execFileSync } from 'node:child_process';
import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type {
  Build,
  BuildDetail,
  GitHubChoices,
  Organization,
  Project,
  ProjectDetail,
  RepositorySettings,
} from '@mdxnew/api-contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createClient, DOCS } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

const SECRET = 'webhook-secret-for-tests';
let folder: string;
let origin: string;
let github: Server;
let server: TestServer;
let owner: Owner;
let project: Project;
const statuses: { sha: string; state: string; context: string; target_url?: string }[] = [];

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
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();

function commit(files: Record<string, string | null>, message = 'docs: change'): string {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(origin, name);
    mkdirSync(path.dirname(file), { recursive: true });
    if (content === null) rmSync(file, { force: true });
    else writeFileSync(file, content);
  }
  git('add', '-A');
  git('commit', '--quiet', '-m', message);
  return git('rev-parse', 'HEAD');
}

/** Just enough of GitHub: one installation with one repository, which lives on our disk. */
function fakeGitHub(): Promise<Server> {
  const repository = () => ({ full_name: 'kestrel/docs', clone_url: origin, default_branch: 'main' });
  const app = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const send = (status: number, value: unknown) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(value));
      };
      const url = request.url!.split('?')[0]!;
      if (!request.headers.authorization) return send(401, { message: 'no credentials' });
      if (url === '/app') return send(200, { html_url: 'https://github.example/apps/docs' });
      if (url === '/app/installations') return send(200, [{ id: 42, account: { login: 'kestrel' } }]);
      if (url === '/app/installations/42/access_tokens') {
        return send(201, { token: 'ghs_test', expires_at: new Date(Date.now() + 3_600_000).toISOString() });
      }
      if (url === '/installation/repositories') return send(200, { repositories: [repository()] });
      if (url === '/repos/kestrel/docs') return send(200, repository());
      const status = /^\/repos\/kestrel\/docs\/statuses\/(\w+)$/.exec(url);
      if (status) {
        statuses.push({ sha: status[1]!, ...JSON.parse(body) });
        return send(201, {});
      }
      return send(404, { message: 'Not Found' });
    });
  });
  return new Promise((resolve) => app.listen(0, '127.0.0.1', () => resolve(app)));
}

const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;
const builds = async () => (await owner.client.json<{ builds: Build[] }>(api('/builds'))).body.builds;
const log = async (id: string) => (await owner.client.json<BuildDetail>(api(`/builds/${id}`))).body.log;
const page = async (host: string, route: string) => (await owner.client.request(`${host}${route}`)).text();
const environments = async () =>
  (await owner.client.json<ProjectDetail>(api())).body.environments.map((e) => e.name);

async function deliver(event: string, payload: unknown, options: { secret?: string; id?: string } = {}) {
  const body = JSON.stringify(payload);
  return createClient(server.app).json<{ result?: string; code?: string }>(`${ADMIN}/_webhooks/github`, {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': options.id ?? randomUUID(),
      'x-hub-signature-256': `sha256=${createHmac('sha256', options.secret ?? SECRET)
        .update(body)
        .digest('hex')}`,
    },
  });
}
const from = {
  installation: { id: 42 },
  repository: { full_name: 'kestrel/docs' },
  sender: { login: 'maya' },
};

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'docs-repo-'));
  origin = path.join(folder, 'origin');
  mkdirSync(origin);
  git('init', '--quiet', '--initial-branch=main');
  commit({
    'site/docs.config.json': JSON.stringify({ name: 'Kestrel' }),
    'site/docs/index.md': '# Welcome\n\nBuilt by the server.\n',
  });

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyFile = path.join(folder, 'app.pem');
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  github = await fakeGitHub();
  const address = github.address() as { port: number };

  server = await testServer({
    ALLOW_LOCAL_REPOS: 'true',
    GITHUB_API_URL: `http://127.0.0.1:${address.port}`,
    GITHUB_APP_ID: '1234',
    GITHUB_APP_PRIVATE_KEY_FILE: keyFile,
    GITHUB_WEBHOOK_SECRET: SECRET,
  });
  owner = await setUpOwner(server);
  project = (
    await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Kestrel' },
    })
  ).body;
});

afterAll(async () => {
  github.close();
  await server.dispose();
  rmSync(folder, { recursive: true, force: true });
});

describe('connecting a repository', () => {
  const connect = (input: Record<string, unknown>) =>
    owner.client.json<{ detail: string; field: string }>(api('/repository'), { method: 'PUT', json: input });

  it('explains a wrong branch or folder instead of saving it', async () => {
    const wrongBranch = await connect({
      provider: 'generic',
      remote: origin,
      branch: 'nope',
      docsRoot: 'site',
    });
    expect(wrongBranch.status).toBe(400);
    expect(wrongBranch.body).toMatchObject({ field: 'branch', detail: expect.stringContaining('no branch') });
    const outside = await connect({ provider: 'generic', remote: origin, branch: 'main', docsRoot: '../..' });
    expect(outside.body.field).toBe('docsRoot');
  });

  it('builds and publishes the newest commit', async () => {
    expect(
      (await connect({ provider: 'generic', remote: origin, branch: 'main', docsRoot: '/site/' })).status,
    ).toBe(204);
    await server.platform.jobs.drain();
    const [build] = await builds();
    expect(build).toMatchObject({
      status: 'passed',
      environment: 'production',
      createdByName: 'Maya Reyes',
      errors: 0,
    });
    expect(build!.commit).toBe(git('rev-parse', 'HEAD'));
    expect(await log(build!.id)).toContain('Published 1 pages to production.');
    expect(await page(DOCS, '/')).toContain('Built by the server.');
  });

  it('keeps the live site when the new commit has errors', async () => {
    commit({ 'site/docs/broken.md': '# Broken\n\n[gone](/nowhere)\n' });
    await owner.client.request(api('/builds'), { method: 'POST', json: {} });
    await server.platform.jobs.drain();
    const [build] = await builds();
    expect(build!.status).toBe('failed');
    expect(await log(build!.id)).toContain('site/docs/broken.md'.slice('site/'.length));
    expect((await createClient(server.app).request(`${DOCS}/broken`)).status).toBe(404);
  });

  it('never runs code from the repository and never downloads for it', async () => {
    const marker = path.join(folder, 'it-ran');
    commit({
      'site/docs/broken.md': null,
      'site/plugins/evil.mjs': `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'x');\nexport default { name: 'evil', apiVersion: 1 };\n`,
      'site/docs.config.json': JSON.stringify({
        name: 'Kestrel',
        plugins: ['./plugins/evil.mjs'],
        openapi: [{ spec: 'http://127.0.0.1:9/internal.json', path: 'api' }],
      }),
    });
    await owner.client.request(api('/builds'), { method: 'POST', json: {} });
    await server.platform.jobs.drain();
    const [build] = await builds();
    expect(existsSync(marker)).toBe(false);
    expect(await log(build!.id)).toContain('do not download from the internet');
    commit({ 'site/docs.config.json': JSON.stringify({ name: 'Kestrel' }), 'site/plugins/evil.mjs': null });
  });

  it('stores an access token without ever sending it back', async () => {
    const response = await connect({
      provider: 'generic',
      remote: origin,
      branch: 'main',
      docsRoot: 'site',
      token: 'very-secret-token',
    });
    expect(response.status).toBe(204);
    const settings = await owner.client.request(api('/repository'));
    const text = await settings.text();
    expect(text).not.toContain('very-secret-token');
    expect((JSON.parse(text) as RepositorySettings).repository).toMatchObject({
      hasToken: true,
      docsRoot: 'site',
    });
    const stored = await server.platform.database.db.selectFrom('secret').selectAll().execute();
    expect(JSON.stringify(stored)).not.toContain('very-secret-token');
    await server.platform.jobs.drain();
  });
});

describe('GitHub', () => {
  beforeAll(async () => {
    const choices = await owner.client.json<GitHubChoices>(
      `${ADMIN}/api/v1/organizations/${owner.orgId}/github`,
    );
    expect(choices.body.installations).toEqual([
      { id: '42', account: 'kestrel', repositories: [{ fullName: 'kestrel/docs', defaultBranch: 'main' }] },
    ]);
    const connected = await owner.client.request(api('/repository'), {
      method: 'PUT',
      json: {
        provider: 'github',
        installationId: '42',
        repository: 'kestrel/docs',
        branch: 'main',
        docsRoot: 'site',
      },
    });
    expect(connected.status).toBe(204);
    await server.platform.jobs.drain();
  });

  it('refuses a message that GitHub did not sign', async () => {
    const response = await deliver(
      'push',
      { ...from, ref: 'refs/heads/main', after: 'a'.repeat(40) },
      { secret: 'guess' },
    );
    expect(response.status).toBe(401);
  });

  it('publishes a push, reports back on the commit and ignores a repeat', async () => {
    const sha = commit({ 'site/docs/index.md': '# Welcome\n\nPushed to main.\n' });
    const payload = { ...from, ref: 'refs/heads/main', after: sha };
    const id = randomUUID();
    statuses.length = 0;
    expect((await deliver('push', payload, { id })).body.result).toBe('queued 1');
    expect((await deliver('push', payload, { id })).body.result).toBe('already handled');
    await server.platform.jobs.drain();
    expect(await page(DOCS, '/')).toContain('Pushed to main.');
    expect((await builds())[0]!.createdByName).toBe('maya on GitHub');
    expect(statuses.map((s) => [s.sha, s.state, s.context])).toEqual([
      [sha, 'pending', 'docs/publish'],
      [sha, 'success', 'docs/publish'],
    ]);
  });

  it('skips a waiting build when a newer one for the same place arrives', async () => {
    const first = commit({ 'site/docs/index.md': '# Welcome\n\nOne.\n' });
    const second = commit({ 'site/docs/index.md': '# Welcome\n\nTwo.\n' });
    await deliver('push', { ...from, ref: 'refs/heads/main', after: first });
    await deliver('push', { ...from, ref: 'refs/heads/main', after: second });
    await server.platform.jobs.drain();
    expect((await builds()).slice(0, 2).map((b) => b.status)).toEqual(['passed', 'skipped']);
    expect(await page(DOCS, '/')).toContain('Two.');
  });

  it('previews a pull request for members, and removes it when closed', async () => {
    git('checkout', '--quiet', '-b', 'new-guide');
    const sha = commit({ 'site/docs/guide.md': '# Guide\n\nStill being written.\n' });
    git('checkout', '--quiet', 'main');
    const pull = (action: string, repo = 'kestrel/docs', number = 7) => ({
      ...from,
      action,
      number,
      pull_request: { head: { sha, ref: 'new-guide', repo: { full_name: repo } }, base: { ref: 'main' } },
    });

    expect((await deliver('pull_request', pull('opened', 'stranger/docs', 8))).body.result).toBe('handled 0');
    expect((await deliver('pull_request', pull('opened'))).body.result).toBe('handled 1');
    await server.platform.jobs.drain();
    expect(await environments()).toEqual(['pr-7', 'production']);
    const preview = 'http://pr-7--kestrel.docs.localhost:3000';
    expect(statuses.at(-1)).toMatchObject({ context: 'docs/preview', state: 'success', target_url: preview });
    // Previews are for members: a passer-by sees nothing of the unfinished page.
    expect(await (await createClient(server.app).request(`${preview}/guide`)).text()).not.toContain(
      'Still being written',
    );
    expect((await createClient(server.app).request(`${DOCS}/guide`)).status).toBe(404);

    expect((await deliver('pull_request', pull('closed'))).body.result).toBe('handled 1');
    expect(await environments()).toEqual(['production']);
  });

  it('is only offered to the organization that runs the server', async () => {
    const other = (
      await owner.client.json<Organization>(`${ADMIN}/api/v1/organizations`, {
        method: 'POST',
        json: { name: 'Other' },
      })
    ).body;
    const theirs = (
      await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${other.id}/projects`, {
        method: 'POST',
        json: { name: 'Theirs' },
      })
    ).body;
    expect((await owner.client.request(`${ADMIN}/api/v1/organizations/${other.id}/github`)).status).toBe(403);
    const connect = await owner.client.request(`${ADMIN}/api/v1/projects/${theirs.id}/repository`, {
      method: 'PUT',
      json: { provider: 'github', installationId: '42', repository: 'kestrel/docs', branch: 'main' },
    });
    expect(connect.status).toBe(403);
  });

  it('disconnects when the App is uninstalled', async () => {
    expect((await deliver('installation', { action: 'deleted', installation: { id: 42 } })).body.result).toBe(
      'disconnected',
    );
    expect((await owner.client.json<RepositorySettings>(api('/repository'))).body.repository).toBeNull();
    // The published site stays.
    expect(await page(DOCS, '/')).toContain('Two.');
  });
});
