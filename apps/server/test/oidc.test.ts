/**
 * ACC-02: sign-in through an OpenID Connect provider, driven the way a browser
 * would drive it, against a local fake provider (no network).
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, DOCS } from './helpers/client.ts';
import { type FakeOidc, fakeOidc } from './helpers/fake-oidc.ts';
import { type TestServer, testServer } from './helpers/server.ts';

const CLIENT_ID = 'docs-test';
const CLIENT_SECRET = 'docs-test-secret';

let provider: FakeOidc;
let server: TestServer;
let folder: string;

type Client = ReturnType<typeof createClient>;

beforeAll(async () => {
  provider = await fakeOidc({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    profile: { sub: 'user-1', email: 'ada@kestrel.example', emailVerified: true, name: 'Ada Lovelace' },
  });
  folder = await mkdtemp(path.join(tmpdir(), 'docs-oidc-'));
  const file = path.join(folder, 'providers.json');
  await writeFile(
    file,
    JSON.stringify([
      {
        id: 'demo',
        label: 'Demo',
        discoveryUrl: `${provider.url}/.well-known/openid-configuration`,
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
      },
    ]),
  );
  server = await testServer({ OIDC_PROVIDERS_FILE: file });
});

afterAll(async () => {
  await server.dispose();
  await provider.close();
  await rm(folder, { recursive: true, force: true });
});

/**
 * Starts sign-in on the docs address, follows the redirect to the provider and
 * its redirect back to the callback, as a browser would. Returns the callback's answer.
 */
async function signIn(client: Client): Promise<Response> {
  const start = await client.request(`${DOCS}/_docs/auth/provider/demo?next=/`);
  expect(start.status).toBe(302);
  const providerUrl = start.headers.get('location');
  expect(providerUrl).toBeTruthy();
  const authorize = await fetch(providerUrl!, { redirect: 'manual' });
  expect(authorize.status).toBe(302);
  const back = authorize.headers.get('location');
  expect(back).toBeTruthy();
  return client.request(back!);
}

async function session(client: Client) {
  // With no session, the endpoint answers with a null body rather than an object.
  const response = await client.json<{
    user: { id: string; email: string; emailVerified: boolean };
  } | null>(`${DOCS}/_auth/get-session`);
  return response.body?.user ?? null;
}

describe('sign-in with an OpenID Connect provider', () => {
  it('signs a person in, and creates them once', async () => {
    provider.profile = {
      sub: 'user-1',
      email: 'ada@kestrel.example',
      emailVerified: true,
      name: 'Ada Lovelace',
    };
    const before = await server.services.identity.countUsers();

    const first = createClient(server.app);
    await signIn(first);
    const user = await session(first);
    expect(user).toMatchObject({ email: 'ada@kestrel.example', emailVerified: true });
    expect(await server.services.identity.providersOf(user!.id)).toContain('demo');
    expect(await server.services.identity.countUsers()).toBe(before + 1);

    // The same provider account signs in again: the same person, not a second one.
    const second = createClient(server.app);
    await signIn(second);
    expect(await session(second)).toMatchObject({ id: user!.id, email: 'ada@kestrel.example' });
    expect(await server.services.identity.countUsers()).toBe(before + 1);
  });

  it('asks the provider for openid, email and profile, with PKCE', async () => {
    const last = provider.authorizations.at(-1)!;
    expect(last.get('scope')!.split(' ')).toEqual(expect.arrayContaining(['openid', 'email', 'profile']));
    expect(last.get('code_challenge_method')).toBe('S256');
    expect(last.get('code_challenge')).toBeTruthy();
  });

  it('refuses a callback whose state was changed', async () => {
    const client = createClient(server.app);
    const start = await client.request(`${DOCS}/_docs/auth/provider/demo?next=/`);
    const authorize = await fetch(start.headers.get('location')!, { redirect: 'manual' });
    const back = new URL(authorize.headers.get('location')!);
    back.searchParams.set('state', 'changed-by-someone-else');

    const callback = await client.request(back.toString());
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toContain('error=state_mismatch');
    expect(await session(client)).toBeNull();
  });

  it('refuses an id_token signed by a key the provider does not publish', async () => {
    provider.profile = { sub: 'user-1', email: 'ada@kestrel.example', emailVerified: true };
    provider.signWithUnpublishedKey = true;
    try {
      const client = createClient(server.app);
      const before = await server.services.identity.countUsers();
      const callback = await signIn(client);
      expect(callback.headers.get('location')).toContain('error=unable_to_get_user_info');
      expect(await session(client)).toBeNull();
      expect(await server.services.identity.countUsers()).toBe(before);
    } finally {
      provider.signWithUnpublishedKey = false;
    }
  });

  it('records an unverified provider email as unverified, and still signs in', async () => {
    // The identity module sets no requireEmailVerification for provider sign-in, so an
    // unverified email does not block the session; the user row simply says unverified.
    provider.profile = { sub: 'user-2', email: 'grace@kestrel.example', emailVerified: false };
    const client = createClient(server.app);
    await signIn(client);
    expect(await session(client)).toMatchObject({
      email: 'grace@kestrel.example',
      emailVerified: false,
    });
  });

  it('does not link a second provider subject that claims an existing email', async () => {
    provider.profile = { sub: 'user-1', email: 'ada@kestrel.example', emailVerified: true };
    await signIn(createClient(server.app));
    const before = await server.services.identity.countUsers();

    provider.profile = { sub: 'user-9', email: 'ada@kestrel.example', emailVerified: true };
    const client = createClient(server.app);
    const callback = await signIn(client);
    expect(callback.headers.get('location')).toContain('error=account_not_linked');
    expect(await session(client)).toBeNull();
    expect(await server.services.identity.countUsers()).toBe(before);
  });
});
