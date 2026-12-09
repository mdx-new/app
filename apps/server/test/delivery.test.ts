/**
 * Publishing a real project and reading it back as different people. The private parts
 * contain made-up words; if one of those words reaches someone who should not see it,
 * through any address at all, the test fails (architecture/08 §5).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { AgentChange } from '@mdxnew/api-contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import { deploy } from '../../cli/src/commands/deploy.ts';
import type { Project } from '../src/modules/projects/index.ts';
import { ADMIN, createClient, DOCS, linkIn } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

// Each of these appears only in something private.
const PAGE_SECRET = 'zanzibar';
const TITLE_SECRET = 'Quetzal';
const BLOCK_SECRET = 'marmalade';
const FILE_SECRET = 'periwinkle';
const SECRETS = [PAGE_SECRET, TITLE_SECRET, BLOCK_SECRET, FILE_SECRET];

let server: TestServer;
let owner: Owner;
let project: Project;
let site: Fixture;
let deployToken: string;
const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;

const publish = (environment = 'production') =>
  deploy({
    root: site.root,
    outDir: path.join(site.root, 'dist'),
    server: ADMIN,
    project: project.id,
    token: deployToken,
    environment,
    untrusted: false,
    fetch: async (input, init) => server.app.request(String(input), init),
  });

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  server = await testServer({ ALLOW_LOCAL_REPOS: 'true' });
  owner = await setUpOwner(server);
  project = (
    await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Kestrel' },
    })
  ).body;
  deployToken = (
    await owner.client.json<{ token: string }>(api('/tokens'), {
      method: 'POST',
      json: { name: 'CI', kind: 'deploy' },
    })
  ).body.token;

  site = fixture({
    'docs.config.json': { name: 'Kestrel', audiences: ['staff'], url: 'http://docs.localhost:3000' },
    'redirects.txt': '/old /guide\n',
    'docs/index.md': '# Welcome\n\nPublic home.\n',
    'docs/guide.mdx': `---\ntitle: Guide\n---\n\nPublic text.\n\n<Audience only="staff">\nThe code word is ${BLOCK_SECRET}.\n</Audience>\n`,
    'docs/team/_meta.json': { title: `${TITLE_SECRET} team`, audience: 'staff' },
    'docs/team/runbook.md': `---\ntitle: ${TITLE_SECRET} runbook\ndescription: How ${PAGE_SECRET} works\ntags: [${PAGE_SECRET}]\n---\n\nRestart ${PAGE_SECRET} first.\n\n![diagram](./plan.svg)\n`,
    'docs/team/plan.svg': `<svg xmlns="http://www.w3.org/2000/svg"><text>${FILE_SECRET}</text></svg>`,
  });
  // The suggestion form turns a reader's edit into a proposed change, and a change is
  // checked against a checkout. So the same folder is also a repository, connected below.
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-C', site.root, '-c', 'user.name=Kestrel', '-c', 'user.email=docs@kestrel.example', ...args],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  git('init', '--quiet', '--initial-branch=main');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'docs: first');
  // Written straight into the database, as the feedback test does: connecting through the
  // API would also queue a build, and this test is about the suggestion, not the build.
  await server.platform.database.db
    .insertInto('repository')
    .values({
      project_id: project.id,
      provider: 'generic',
      remote: site.root,
      branch: 'main',
      docs_root: '',
      installation_id: null,
      secret_id: null,
      created_at: Date.now(),
    })
    .execute();
  expect(await publish()).toBe(0);
});

afterAll(async () => {
  vi.restoreAllMocks();
  site.dispose();
  await server.dispose();
});

/** Every address the published release knows about, plus the usual extras. */
async function addresses(): Promise<string[]> {
  const live = await server.services.publishing.current(project.id, 'production');
  const { pages, files } = live!.manifest;
  return [
    ...pages.flatMap((p) => [p.route, p.route === '/' ? '/index.md' : `${p.route}.md`]),
    ...files.map((f) => f.path),
    '/llms.txt',
    '/llms-full.txt',
    '/sitemap.xml',
    '/robots.txt',
    '/old',
    '/nowhere',
    '/team',
    '/team/runbook',
  ];
}

async function everythingSeenBy(client: ReturnType<typeof createClient>, headers: HeadersInit = {}) {
  let seen = '';
  for (const route of await addresses()) {
    for (const accept of ['text/html', 'text/markdown']) {
      const response = await client.request(DOCS + route, { headers: { accept, ...headers } });
      const location = response.headers.get('location') ?? '';
      seen += `\n${route} ${response.status} ${location}\n${await response.text()}`;
    }
  }
  return seen;
}

/** What the search box answers for each private word, misspelt, half-typed or whole. */
async function everythingFoundBy(client: ReturnType<typeof createClient>, headers: HeadersInit = {}) {
  let found = '';
  const guesses = SECRETS.flatMap((word) => [word, word.slice(0, 4), `${word.slice(0, -2)}x${word.at(-1)} `]);
  for (const query of [...guesses, 'public', 'code word', 'restart']) {
    for (const version of ['', '&version=all']) {
      const address = `${DOCS}/_search?q=${encodeURIComponent(query)}${version}`;
      const response = await client.request(address, { headers });
      found += `\n${response.status} ${await response.text()}`;
    }
  }
  return found.toLowerCase();
}

describe('an anonymous reader', () => {
  it('sees the public pages, with navigation and security headers', async () => {
    const response = await createClient(server.app).request(`${DOCS}/guide`);
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('Public text.');
    expect(body).toContain('class="dx-nav-link"');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'self'");
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('cannot find a private word through any address', async () => {
    const seen = await everythingSeenBy(createClient(server.app));
    expect(seen).toContain('Public text.');
    for (const secret of SECRETS) expect(seen.toLowerCase()).not.toContain(secret.toLowerCase());
  });

  it('cannot find a private word, tag or page with search', async () => {
    const found = await everythingFoundBy(createClient(server.app));
    expect(found).toContain('/guide');
    for (const secret of SECRETS) expect(found).not.toContain(secret.toLowerCase());
    expect(found).not.toContain('/team');
  });

  it('cannot tell a private page from one that does not exist', async () => {
    const client = createClient(server.app);
    const hidden = await client.request(`${DOCS}/team/runbook`);
    const missing = await client.request(`${DOCS}/team/nothing`);
    expect([hidden.status, missing.status]).toEqual([401, 401]);
    const strip = (body: string) => body.replace(/name="next" value="[^"]*"|next=[^"&]*/g, '');
    expect(strip(await hidden.text())).toBe(strip(await missing.text()));
  });

  it('gets Markdown on request and follows redirects', async () => {
    const client = createClient(server.app);
    const markdown = await client.request(`${DOCS}/guide`, { headers: { accept: 'text/markdown' } });
    expect(markdown.headers.get('content-type')).toContain('text/markdown');
    expect(await markdown.text()).toContain('# Guide');
    const moved = await client.request(`${DOCS}/old`);
    expect([moved.status, moved.headers.get('location')]).toEqual([301, '/guide']);
  });

  it('is not told anything by a forged token or cookie', async () => {
    const client = createClient(server.app);
    const token = await client.request(`${DOCS}/team/runbook`, { headers: { authorization: 'Bearer nope' } });
    expect(token.status).toBe(401);
    const cookie = await client.request(`${DOCS}/team/runbook`, {
      headers: { cookie: 'docs_pw=forged.value' },
    });
    expect(cookie.status).toBe(401);
    expect(await cookie.text()).not.toContain(PAGE_SECRET);
  });
});

describe('readers with access', () => {
  it('members see everything', async () => {
    const member = await server.signIn('maya@kestrel.example', DOCS);
    const seen = await everythingSeenBy(member);
    for (const secret of SECRETS) expect(seen).toContain(secret);
    const found = await everythingFoundBy(member);
    for (const secret of [PAGE_SECRET, TITLE_SECRET, BLOCK_SECRET]) {
      expect(found).toContain(secret.toLowerCase());
    }
  });

  it('an invited email domain gets its audience, by sign-in link', async () => {
    await owner.client.json(api('/access/grants'), {
      method: 'POST',
      json: { audience: 'staff', kind: 'email_domain', value: 'partner.example' },
    });
    const client = createClient(server.app);
    const before = server.outbox.length;
    const asked = await client.request(`${DOCS}/_docs/auth/link`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'sam@partner.example', next: '/team/runbook' }).toString(),
    });
    expect(asked.status).toBe(200);
    const mail = server.outbox.slice(before).find((m) => m.to === 'sam@partner.example')!;
    await client.open(linkIn(mail.text));
    const page = await client.request(`${DOCS}/team/runbook`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(PAGE_SECRET);
  });

  it('the site password grants its audience until the password changes', async () => {
    await owner.client.json(api('/access/password'), { method: 'PUT', json: { password: 'correct horse' } });
    await owner.client.json(api('/access/grants'), {
      method: 'POST',
      json: { audience: 'staff', kind: 'password' },
    });
    const client = createClient(server.app);
    const submit = (password: string, next = '/team/runbook') =>
      client.request(`${DOCS}/_docs/auth/password`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ password, next }).toString(),
      });

    const gate = await client.request(`${DOCS}/team/runbook`);
    expect(await gate.text()).toContain('Site password');
    expect((await submit('wrong')).status).toBe(401);
    const right = await submit('correct horse', '//evil.example/x');
    // The return address can never leave the site.
    expect([right.status, right.headers.get('location')]).toEqual([303, '/']);
    expect(await client.request(`${DOCS}/guide`).then((r) => r.text())).toContain(BLOCK_SECRET);

    await owner.client.json(api('/access/password'), { method: 'PUT', json: { password: 'another one' } });
    expect((await client.request(`${DOCS}/team/runbook`)).status).toBe(401);
  });

  it('a read token gets exactly its audiences', async () => {
    const { body } = await owner.client.json<{ token: string }>(api('/tokens'), {
      method: 'POST',
      json: { name: 'Agent', kind: 'read', audiences: ['staff'] },
    });
    const response = await createClient(server.app).request(`${DOCS}/team/runbook.md`, {
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(await response.text()).toContain(PAGE_SECRET);
    const found = await everythingFoundBy(createClient(server.app), {
      authorization: `Bearer ${body.token}`,
    });
    expect(found).toContain('/team/runbook');
  });

  it('an agent token reads its own project, and only while it lives', async () => {
    const { body } = await owner.client.json<{ id: string; token: string }>(api('/agent-tokens'), {
      method: 'POST',
      json: { name: 'MCP client', scopes: ['read'] },
    });
    const client = createClient(server.app);
    const response = await client.request(`${DOCS}/team/runbook.md`, {
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(await response.text()).toContain(PAGE_SECRET);
    // Using it is recorded, so an unused token can be spotted in the dashboard.
    const list = await owner.client.json<{ tokens: { lastUsedAt: number | null }[] }>(api('/agent-tokens'));
    expect(list.body.tokens[0]!.lastUsedAt).not.toBeNull();

    // Revoked: from now on it is refused like any other bad credential.
    await owner.client.json(api(`/agent-tokens/${body.id}`), { method: 'DELETE' });
    const after = await client.request(`${DOCS}/team/runbook.md`, {
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(after.status).toBe(401);
  });
});

describe('request body limits', () => {
  it('refuses an oversized question with a problem, not a crash', async () => {
    const response = await createClient(server.app).request(`${DOCS}/_ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'x'.repeat(70 * 1024) }),
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ status: 413, code: 'too_large' });
  });

  it('refuses an oversized sign-in form and still accepts a normal one', async () => {
    const client = createClient(server.app);
    const form = (fields: Record<string, string>) =>
      client.request(`${DOCS}/_docs/auth/link`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      });

    const huge = await form({ email: 'sam@example.com', next: '/', pad: 'x'.repeat(300 * 1024) });
    expect(huge.status).toBe(413);

    const normal = await form({ email: 'sam@example.com', next: '/' });
    expect(normal.status).toBe(200);
  });
});

describe('suggesting a change from a page', () => {
  /** Posts the suggestion form as a reader would, from this site unless told otherwise. */
  const suggest = (
    client: ReturnType<typeof createClient>,
    fields: Record<string, string>,
    headers: Record<string, string> = {},
  ) =>
    client.request(`${DOCS}/_suggest`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(fields).toString(),
    });

  const proposed = async () =>
    (await owner.client.json<{ changes: AgentChange[] }>(api('/changes'))).body.changes;

  it('opens from the page, prefilled with its Markdown, and becomes a proposal', async () => {
    const client = createClient(server.app);
    const page = await client.request(`${DOCS}/guide`);
    expect(await page.text()).toContain('/_suggest?path=%2Fguide');

    const form = await client.request(`${DOCS}/_suggest?path=%2Fguide`);
    expect(form.status).toBe(200);
    expect(await form.text()).toContain('Public text.');

    const sent = await suggest(client, {
      path: '/guide',
      page: '# Guide\n\nPublic text, with the typo fixed.\n',
      note: 'A typo in the first paragraph.',
    });
    expect(sent.status).toBe(303);

    const change = (await proposed()).find((c) => c.title === 'Suggested edit on /guide');
    expect(change).toMatchObject({
      summary: 'A typo in the first paragraph.',
      status: 'proposed',
    });
    // A short random name, never the reader's address.
    expect(change!.actor).toMatch(/^reader:[0-9a-f]{12}$/);
    expect(change!.files[0]!.path).toBe('docs/guide.mdx');
  });

  it('scans the suggested text for secrets like any proposal', async () => {
    const sent = await suggest(createClient(server.app), {
      path: '/guide',
      page: '# Guide\n\naws_access_key_id = AKIAIOSFODNN7EXAMPLE\n',
      note: 'Add an example key.',
    });
    expect(sent.status).toBe(303);
    const change = (await proposed()).find((c) => c.summary === 'Add an example key.');
    expect(change!.notes.join('\n')).toContain('Possible secret (aws access key)');
  });

  it('answers a private page as it answers a missing one', async () => {
    const client = createClient(server.app);
    const hidden = await suggest(client, { path: '/team/runbook', page: 'x', note: '' });
    const missing = await suggest(client, { path: '/team/nothing', page: 'x', note: '' });
    expect([hidden.status, missing.status]).toEqual([401, 401]);
    const strip = (body: string) => body.replace(/name="next" value="[^"]*"|next=[^"&]*/g, '');
    expect(strip(await hidden.text())).toBe(strip(await missing.text()));
  });

  it('a member may suggest on a private page', async () => {
    const member = await server.signIn('maya@kestrel.example', DOCS);
    const sent = await suggest(member, {
      path: '/team/runbook',
      page: 'Restart the service first, then the cache.\n',
      note: 'The order was wrong.',
    });
    expect(sent.status).toBe(303);
    const change = (await proposed()).find((c) => c.summary === 'The order was wrong.');
    expect(change).toMatchObject({ actor: expect.stringMatching(/^reader:/), status: 'proposed' });
    expect(change!.files[0]!.path).toBe('docs/team/runbook.md');
  });

  it('refuses another origin, and an oversized body', async () => {
    const client = createClient(server.app);
    const offSite = await suggest(
      client,
      { path: '/guide', page: '# Other\n', note: '' },
      { origin: 'http://evil.example' },
    );
    expect(offSite.status).toBe(403);
    const huge = await suggest(client, { path: '/guide', page: 'x'.repeat(300 * 1024), note: '' });
    expect(huge.status).toBe(413);
  });
});

describe('previews and static output', () => {
  it('previews are for members only', async () => {
    expect(await publish('pr-7')).toBe(0);
    const preview = `http://pr-7--${project.slug}.docs.localhost:3000`;
    const anonymous = await createClient(server.app).request(`${preview}/guide`);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.text()).not.toContain('Public text.');
    const member = await server.signIn('maya@kestrel.example', preview);
    const page = await member.request(`${preview}/guide`);
    expect([page.status, page.headers.get('x-robots-tag')]).toEqual([200, 'noindex']);
  });

  it('the static site holds no private file at all', () => {
    const folder = path.join(site.root, 'dist/site');
    expect(existsSync(path.join(folder, 'guide/index.html'))).toBe(true);
    const all = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(path.join(entry.parentPath, entry.name), 'utf8'))
      .join('\n');
    for (const secret of SECRETS) expect(all).not.toContain(secret);
  });
});
