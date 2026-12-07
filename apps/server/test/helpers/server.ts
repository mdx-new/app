/** A complete in-memory server with an owner already set up. */
import { type App, createApp } from '../../src/app.ts';
import { ADMIN, createClient, linkIn } from './client.ts';
import { type TestPlatform, testPlatform } from './platform.ts';

export interface TestServer extends TestPlatform, App {
  /** Signs a person in on the admin address and returns their client. */
  signIn(email: string, base?: string): Promise<ReturnType<typeof createClient>>;
}

export async function testServer(env: Record<string, string> = {}): Promise<TestServer> {
  const base = await testPlatform(env);
  const app = await createApp(base.platform);
  return {
    ...base,
    ...app,
    async signIn(email, origin = ADMIN) {
      const client = createClient(app.app);
      const before = base.outbox.length;
      const response = await client.request(`${origin}/_auth/sign-in/magic-link`, {
        method: 'POST',
        json: { email, callbackURL: '/' },
      });
      if (!response.ok)
        throw new Error(`Sign-in request failed: ${response.status} ${await response.text()}`);
      const mail = base.outbox.slice(before).find((m) => m.to === email);
      if (!mail) throw new Error(`No sign-in mail was sent to ${email}`);
      await client.open(linkIn(mail.text));
      return client;
    },
  };
}

export interface Owner {
  client: ReturnType<typeof createClient>;
  orgId: string;
}

export async function setUpOwner(server: TestServer, email = 'maya@kestrel.example'): Promise<Owner> {
  const token = await server.services.identity.prepareSetup();
  const client = createClient(server.app);
  const setup = await client.json<{ signInUrl: string }>(`${ADMIN}/api/v1/setup`, {
    method: 'POST',
    json: { token, email, name: 'Maya Reyes', organization: 'Kestrel' },
  });
  if (setup.status !== 200) throw new Error(`Setup failed: ${JSON.stringify(setup.body)}`);
  await client.open(setup.body.signInUrl);
  const session = await client.json<{ organizations: { id: string }[] }>(`${ADMIN}/api/v1/session`);
  return { client, orgId: session.body.organizations[0]!.id };
}
