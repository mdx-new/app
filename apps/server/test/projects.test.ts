import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Project } from '../src/modules/projects/index.ts';
import { type FakeBundle, fakeBundle, hashOf } from './helpers/bundle.ts';
import { ADMIN, createClient } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let server: TestServer;
let owner: Owner;
let project: Project;
let deployToken: string;
const api = (path = '') => `${ADMIN}/api/v1/projects/${project.id}${path}`;

beforeAll(async () => {
  server = await testServer();
  owner = await setUpOwner(server);
  const created = await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
    method: 'POST',
    json: { name: 'Kestrel API' },
  });
  project = created.body;
  const token = await owner.client.json<{ token: string }>(api('/tokens'), {
    method: 'POST',
    json: { name: 'CI', kind: 'deploy' },
  });
  deployToken = token.body.token;
});
afterAll(async () => {
  await server.dispose();
});

/** Uploads a bundle the way the CLI does, using only the token. */
async function deploy(bundle: FakeBundle, token = deployToken, environment = 'production') {
  const ci = createClient(server.app);
  const auth = { authorization: `Bearer ${token}` };
  const start = await ci.json<{ uploadId: string; missing: string[] }>(api('/ingest'), {
    method: 'POST',
    headers: auth,
    json: { environment, manifest: bundle.manifest },
  });
  if (start.status !== 200) return { start, commit: null };
  for (const hash of start.body.missing) {
    await ci.request(api(`/ingest/${start.body.uploadId}/files/${hash}`), {
      method: 'PUT',
      headers: auth,
      body: bundle.files.get(hash)!,
    });
  }
  const commit = await ci.json<{ releaseId: string; url: string }>(
    api(`/ingest/${start.body.uploadId}/commit`),
    {
      method: 'POST',
      headers: auth,
    },
  );
  return { start, commit };
}

describe('projects', () => {
  it('get a readable address', () => {
    expect(project.slug).toBe('kestrel-api');
  });

  it('accept a custom domain but not the server’s own address', async () => {
    const bad = await owner.client.json(api(), { method: 'PATCH', json: { domain: 'admin.localhost:3000' } });
    expect(bad.status).toBe(409);
    const invalid = await owner.client.json(api(), { method: 'PATCH', json: { domain: 'https://x' } });
    expect(invalid.status).toBe(400);
    expect(
      (await owner.client.json(api(), { method: 'PATCH', json: { domain: 'docs.kestrel.example' } })).status,
    ).toBe(204);
    await owner.client.json(api(), { method: 'PATCH', json: { domain: null } });
  });

  it('store only a hash of each token', async () => {
    const listed = await owner.client.json<{ tokens: { prefix: string }[] }>(api('/tokens'));
    expect(JSON.stringify(listed.body)).not.toContain(deployToken);
    const row = await server.platform.database.db
      .selectFrom('api_token')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(row.token_hash).toBe(hashOf(deployToken));
  });

  it('can only be deleted by typing the name', async () => {
    const other = await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Throwaway' },
    });
    const url = `${ADMIN}/api/v1/projects/${other.body.id}`;
    expect((await owner.client.json(url, { method: 'DELETE', json: { confirmName: 'nope' } })).status).toBe(
      400,
    );
    expect(
      (await owner.client.json(url, { method: 'DELETE', json: { confirmName: 'Throwaway' } })).status,
    ).toBe(204);
    expect((await owner.client.json(url)).status).toBe(404);
  });
});

describe('publishing', () => {
  const first = fakeBundle(
    [{ route: '/' }, { route: '/pricing' }, { route: '/runbook', access: ['staff'] }],
    'aaa1111',
  );

  it('uploads only the files the server is missing', async () => {
    const initial = await deploy(first);
    expect(initial.commit?.status).toBe(200);
    expect(initial.start.body.missing).toHaveLength(6);
    expect(initial.commit?.body.url).toBe('http://docs.localhost:3000');

    const second = fakeBundle(
      [{ route: '/' }, { route: '/pricing', body: 'new price' }, { route: '/runbook', access: ['staff'] }],
      'bbb2222',
    );
    const next = await deploy(second);
    expect(next.start.body.missing).toHaveLength(2);
  });

  it('lists what is live', async () => {
    const releases = await owner.client.json<{ releases: { commit: string }[]; history: object[] }>(
      api('/releases'),
    );
    expect(releases.body.releases.map((r) => r.commit)).toEqual(['bbb2222', 'aaa1111']);
    expect(releases.body.history).toHaveLength(2);
    const pages = await owner.client.json<{ pages: { route: string; audiences: string[] }[] }>(api('/pages'));
    expect(pages.body.pages).toContainEqual(
      expect.objectContaining({ route: '/runbook', audiences: ['staff'] }),
    );
  });

  it('rejects a file that does not match its fingerprint, and unsafe paths', async () => {
    const ci = createClient(server.app);
    const auth = { authorization: `Bearer ${deployToken}` };
    const bundle = fakeBundle([{ route: '/new', body: 'real' }]);
    const start = await ci.json<{ uploadId: string; missing: string[] }>(api('/ingest'), {
      method: 'POST',
      headers: auth,
      json: { manifest: bundle.manifest },
    });
    const wrong = await ci.request(api(`/ingest/${start.body.uploadId}/files/${start.body.missing[0]}`), {
      method: 'PUT',
      headers: auth,
      body: 'tampered',
    });
    expect(wrong.status).toBe(400);
    const early = await ci.json(api(`/ingest/${start.body.uploadId}/commit`), {
      method: 'POST',
      headers: auth,
    });
    expect(early.status).toBe(409);

    const unsafe = structuredClone(bundle.manifest);
    unsafe.pages[0]!.route = '/../../etc/passwd';
    const rejected = await ci.json(api('/ingest'), {
      method: 'POST',
      headers: auth,
      json: { manifest: unsafe },
    });
    expect(rejected.status).toBe(400);
  });

  it('refuses tokens that are not this project’s deploy token', async () => {
    const read = await owner.client.json<{ token: string }>(api('/tokens'), {
      method: 'POST',
      json: { name: 'agent', kind: 'read', audiences: ['staff'] },
    });
    expect((await deploy(first, read.body.token)).start.status).toBe(404);
    expect((await deploy(first, 'docs_deploy_wrong')).start.status).toBe(401);
  });

  it('keeps previews separate from production', async () => {
    const preview = await deploy(fakeBundle([{ route: '/' }], 'ccc3333'), deployToken, 'pr-7');
    expect(preview.commit?.body.url).toBe('http://pr-7--kestrel-api.docs.localhost:3000');
    const live = await server.services.publishing.current(project.id);
    expect(live?.manifest.commit).toBe('bbb2222');
  });

  it('warns before a rollback would make a private page public', async () => {
    const releases = await owner.client.json<{ releases: { id: string; commit: string }[] }>(
      api('/releases'),
    );
    const old = releases.body.releases.find((r) => r.commit === 'aaa1111')!;

    // First publish a release where the pricing page is restricted.
    await deploy(fakeBundle([{ route: '/' }, { route: '/pricing', access: ['customer'] }], 'ddd4444'));
    const blocked = await owner.client.json<{
      code: string;
      pages: { route: string; from: string; to: string }[];
    }>(api('/environments/production/rollback'), { method: 'POST', json: { releaseId: old.id } });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('access_would_widen');
    expect(blocked.body.pages).toContainEqual(
      expect.objectContaining({ route: '/pricing', from: 'customer', to: 'public' }),
    );

    const confirmed = await owner.client.json(api('/environments/production/rollback'), {
      method: 'POST',
      json: { releaseId: old.id, confirmAccessChanges: true },
    });
    expect(confirmed.status).toBe(204);
    expect((await server.services.publishing.current(project.id))?.manifest.commit).toBe('aaa1111');
  });

  it('removes releases beyond the retention limit and their unused files', async () => {
    for (let i = 0; i < 22; i++) await deploy(fakeBundle([{ route: '/', body: `build ${i}` }], `n${i}`));
    await server.platform.jobs.drain();
    const releases = await server.services.publishing.releases(project.id);
    // 20 recent ones, plus any that an environment (the preview) still shows.
    expect(releases.length).toBe(21);
    expect(await server.platform.blobs.has(hashOf('<h1>build 0</h1>'))).toBe(false);
    expect(await server.platform.blobs.has(hashOf('<h1>build 21</h1>'))).toBe(true);
    expect(await server.services.publishing.current(project.id, 'pr-7')).not.toBeNull();
  });
});

describe('who may read', () => {
  const grant = (json: object) => owner.client.json(api('/access/grants'), { method: 'POST', json });
  const readerFor = async (email: string, password = false) => {
    const user =
      (await server.services.identity.findByEmail(email)) ??
      (await server.services.identity.createUser({ email, name: '' }));
    return server.services.access.readerFor(project, { user, token: null, password });
  };

  it('follows email, domain and password rules', async () => {
    await grant({ audience: 'customer', kind: 'email_domain', value: '@Acme.example' });
    await grant({ audience: 'partner', kind: 'email', value: 'pat@partner.example' });
    await grant({ audience: 'customer', kind: 'password' });

    expect((await readerFor('a@acme.example')).audiences).toEqual(['customer']);
    expect((await readerFor('pat@partner.example')).audiences).toEqual(['partner']);
    expect((await readerFor('b@elsewhere.example')).audiences).toEqual([]);
    const gate = await server.services.access.readerFor(project, { user: null, token: null, password: true });
    expect(gate.audiences).toEqual(['customer']);
    expect((await readerFor('maya@kestrel.example')).all).toBe(true);
  });

  it('lets a granted reader sign in, without making them a member', async () => {
    const reader = await server.signIn('buyer@acme.example');
    const session = await reader.json<{ user: { email: string }; organizations: unknown[] }>(
      `${ADMIN}/api/v1/session`,
    );
    expect(session.body.user.email).toBe('buyer@acme.example');
    expect(session.body.organizations).toEqual([]);
    expect((await reader.json(api())).status).toBe(404);
  });

  it('ignores email rules for unverified addresses', async () => {
    const reader = await server.services.access.readerFor(project, {
      user: { id: 'u', email: 'a@acme.example', emailVerified: false, name: '', image: null },
      token: null,
      password: false,
    });
    expect(reader.audiences).toEqual([]);
  });

  it('limits a read token to its own audiences', async () => {
    const reader = await server.services.access.readerFor(project, {
      user: null,
      token: { tokenId: 't', projectId: project.id, kind: 'read', audiences: ['staff'] },
      password: false,
    });
    expect(reader).toMatchObject({ all: false, audiences: ['staff'] });
    const foreign = await server.services.access.readerFor(project, {
      user: null,
      token: { tokenId: 't', projectId: 'other', kind: 'read', audiences: ['staff'] },
      password: false,
    });
    expect(foreign.audiences).toEqual([]);
  });
});
