import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createClient, DOCS } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let server: TestServer;
let owner: Owner;
const org = () => `${ADMIN}/api/v1/organizations/${owner.orgId}`;

beforeAll(async () => {
  server = await testServer();
  owner = await setUpOwner(server);
});
afterAll(async () => {
  await server.dispose();
});

describe('first-run setup', () => {
  it('signs the first owner in with a host-only session cookie', async () => {
    const session = await owner.client.json<{ user: { email: string }; organizations: object[] }>(
      `${ADMIN}/api/v1/session`,
    );
    expect(session.body.user.email).toBe('maya@kestrel.example');
    expect(session.body.organizations).toMatchObject([{ name: 'Kestrel', role: 'owner' }]);
    expect(owner.client.jars.get('admin.localhost:3000')?.size).toBeGreaterThan(0);
  });

  it('works only once', async () => {
    expect(await server.services.identity.prepareSetup()).toBeNull();
    const again = await createClient(server.app).json(`${ADMIN}/api/v1/setup`, {
      method: 'POST',
      json: { token: 'setup_guess', email: 'x@example.com', name: 'X', organization: 'X' },
    });
    expect(again.status).toBe(403);
  });
});

describe('sign-in', () => {
  it('does not email strangers, and answers them the same way', async () => {
    const client = createClient(server.app);
    const before = server.outbox.length;
    const response = await client.request(`${ADMIN}/_auth/sign-in/magic-link`, {
      method: 'POST',
      json: { email: 'stranger@example.com', callbackURL: '/' },
    });
    expect(response.status).toBe(200);
    expect(server.outbox.length).toBe(before);
  });

  it('refuses a forged Host name', async () => {
    const response = await createClient(server.app).request('http://evil.example/_auth/sign-in/magic-link', {
      method: 'POST',
      json: { email: 'maya@kestrel.example', callbackURL: '/' },
    });
    const link = server.outbox.at(-1)?.text ?? '';
    expect(link).not.toContain('evil.example');
    expect(response.status).toBeLessThan(500);
  });

  it('limits repeated requests from one address', async () => {
    const client = createClient(server.app);
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const response = await client.request(`${ADMIN}/_auth/sign-in/magic-link`, {
        method: 'POST',
        json: { email: 'stranger@example.com', callbackURL: '/' },
      });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[6]).toBe(429);
  });

  it('signs out', async () => {
    const client = await server.signIn('maya@kestrel.example');
    await client.request(`${ADMIN}/_auth/sign-out`, { method: 'POST', json: {} });
    const session = await client.json<{ user: unknown }>(`${ADMIN}/api/v1/session`);
    expect(session.body.user).toBeNull();
  });
});

describe('members and roles', () => {
  it('turns an invitation into a membership after sign-in', async () => {
    const invited = await owner.client.json<{ emailed: boolean }>(`${org()}/invitations`, {
      method: 'POST',
      json: { email: 'Dmitri@kestrel.example', role: 'editor' },
    });
    expect(invited.body.emailed).toBe(true);

    const editor = await server.signIn('dmitri@kestrel.example');
    const session = await editor.json<{ organizations: { role: string }[] }>(`${ADMIN}/api/v1/session`);
    expect(session.body.organizations).toMatchObject([{ role: 'editor' }]);

    // An editor can look at members but not change them.
    expect((await editor.json(`${org()}/members`)).status).toBe(200);
    const tries = await editor.json(`${org()}/invitations`, {
      method: 'POST',
      json: { email: 'friend@example.com', role: 'viewer' },
    });
    expect(tries.status).toBe(403);
    expect(
      (await editor.json(`${ADMIN}/api/v1/organizations`, { method: 'POST', json: { name: 'Mine' } })).status,
    ).toBe(403);
  });

  it('keeps at least one owner and stops admins climbing', async () => {
    const members = await owner.client.json<{ members: { userId: string; email: string }[] }>(
      `${org()}/members`,
    );
    const me = members.body.members.find((m) => m.email === 'maya@kestrel.example')!;
    const demote = await owner.client.json<{ code: string }>(`${org()}/members/${me.userId}`, {
      method: 'PATCH',
      json: { role: 'admin' },
    });
    expect(demote.status).toBe(409);

    await owner.client.json(`${org()}/invitations`, {
      method: 'POST',
      json: { email: 'sam@kestrel.example', role: 'admin' },
    });
    const admin = await server.signIn('sam@kestrel.example');
    await admin.json(`${ADMIN}/api/v1/session`);
    const climb = await admin.json(`${org()}/invitations`, {
      method: 'POST',
      json: { email: 'o@example.com', role: 'owner' },
    });
    expect(climb.status).toBe(403);
    expect((await admin.json(`${org()}/members/${me.userId}`, { method: 'DELETE' })).status).toBe(403);
  });

  it('hides an organization from people outside it', async () => {
    const outsider = await server.services.identity.createUser({ email: 'out@example.com', name: 'Out' });
    await server.services.organizations.create('Other', outsider.id);
    const client = await server.signIn('out@example.com');
    expect((await client.json(`${org()}/members`)).status).toBe(404);
    expect((await createClient(server.app).json(`${org()}/members`)).status).toBe(401);
  });
});

describe('request safety', () => {
  it('refuses changes that come from another site', async () => {
    const response = await owner.client.json<{ code: string }>(`${org()}/invitations`, {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      json: { email: 'a@example.com', role: 'viewer' },
    });
    expect(response.status).toBe(403);
  });

  it('does not offer the management API on the docs address', async () => {
    const response = await owner.client.request(`${DOCS}/api/v1/session`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/html');
  });

  it('answers bad input with a sentence that says what to fix', async () => {
    const response = await owner.client.json<{ detail: string; field: string }>(`${org()}/invitations`, {
      method: 'POST',
      json: { email: 'not-an-email', role: 'viewer' },
    });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe('email');
    expect(response.body.detail).toContain('valid email');
    expect(response.headers.get('content-type')).toContain('application/problem+json');
  });

  it('documents every route with who may call it', async () => {
    const spec = await owner.client.json<{ paths: Record<string, Record<string, { 'x-policy': unknown }>> }>(
      `${ADMIN}/api/v1/openapi.json`,
    );
    const documented = Object.entries(spec.body.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((m) => `${m.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`),
    );
    const registered = server.app.routes
      .filter((r) => r.path.startsWith('/api/v1/') && r.method !== 'ALL' && !r.path.endsWith('openapi.json'))
      .map((r) => `${r.method} ${r.path}`);
    expect(new Set(registered)).toEqual(new Set(documented));
    for (const methods of Object.values(spec.body.paths)) {
      for (const operation of Object.values(methods)) expect(operation['x-policy']).toBeDefined();
    }
  });
});
