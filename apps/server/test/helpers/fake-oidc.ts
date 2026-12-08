/**
 * A small OpenID Connect provider for tests: discovery, a key set, an authorize
 * endpoint that hands back a code, a token endpoint that signs an id_token, and
 * a userinfo endpoint. It listens on 127.0.0.1, so nothing leaves the machine.
 */
import { createHash, generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

export interface FakeProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export interface FakeOidc {
  /** The issuer address, for example http://127.0.0.1:53211 */
  url: string;
  /** What the next id_token says. Change it between sign-ins. */
  profile: FakeProfile;
  /** Sign the next id_token with a key the key set does not publish. */
  signWithUnpublishedKey: boolean;
  /** Every authorize request, in order, as received. */
  authorizations: URLSearchParams[];
  close(): Promise<void>;
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A compact RS256 token. The key id is always the one the key set publishes. */
function signedToken(payload: Record<string, unknown>, key: KeyObject): string {
  const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-key' }));
  const body = base64url(JSON.stringify(payload));
  const signature = sign('sha256', Buffer.from(`${head}.${body}`), key);
  return `${head}.${body}.${base64url(signature)}`;
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

export async function fakeOidc(options: {
  clientId: string;
  clientSecret: string;
  profile: FakeProfile;
}): Promise<FakeOidc> {
  const published = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const unpublished = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicJwk = published.publicKey.export({ format: 'jwk' });

  const codes = new Map<
    string,
    { nonce?: string; challenge: string | null; redirect: string; scope: string }
  >();
  const accessTokens = new Map<string, Record<string, unknown>>();
  let counter = 0;

  const json = (response: ServerResponse, status: number, value: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };

  const provider: FakeOidc = {
    url: '',
    profile: options.profile,
    signWithUnpublishedKey: false,
    authorizations: [],
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };

  const server = createServer(async (request, response) => {
    const origin = provider.url;
    const url = new URL(request.url ?? '/', origin);

    if (url.pathname === '/.well-known/openid-configuration') {
      return json(response, 200, {
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        userinfo_endpoint: `${origin}/userinfo`,
        jwks_uri: `${origin}/jwks`,
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
      });
    }

    if (url.pathname === '/jwks') {
      return json(response, 200, { keys: [{ ...publicJwk, kid: 'test-key', alg: 'RS256', use: 'sig' }] });
    }

    if (url.pathname === '/authorize') {
      provider.authorizations.push(url.searchParams);
      const code = `code-${++counter}`;
      const redirect = url.searchParams.get('redirect_uri') ?? '';
      codes.set(code, {
        nonce: url.searchParams.get('nonce') ?? undefined,
        challenge: url.searchParams.get('code_challenge'),
        redirect,
        scope: url.searchParams.get('scope') ?? 'openid',
      });
      const back = new URL(redirect);
      back.searchParams.set('code', code);
      const state = url.searchParams.get('state');
      if (state) back.searchParams.set('state', state);
      response.writeHead(302, { location: back.toString() });
      return response.end();
    }

    if (url.pathname === '/token' && request.method === 'POST') {
      const form = new URLSearchParams(await readBody(request));
      const code = form.get('code') ?? '';
      const pending = codes.get(code);
      codes.delete(code);
      if (!pending) return json(response, 400, { error: 'invalid_grant' });
      if (form.get('client_id') !== options.clientId || form.get('client_secret') !== options.clientSecret) {
        return json(response, 401, { error: 'invalid_client' });
      }
      if (pending.challenge) {
        const digest = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (digest !== pending.challenge) {
          return json(response, 400, { error: 'invalid_grant', error_description: 'PKCE check failed' });
        }
      }
      const now = Math.floor(Date.now() / 1000);
      const claims = {
        iss: origin,
        aud: options.clientId,
        sub: provider.profile.sub,
        email: provider.profile.email,
        email_verified: provider.profile.emailVerified,
        name: provider.profile.name ?? provider.profile.email,
        nonce: pending.nonce,
        iat: now,
        exp: now + 300,
      };
      const key = provider.signWithUnpublishedKey ? unpublished.privateKey : published.privateKey;
      const accessToken = `access-${code}`;
      accessTokens.set(accessToken, claims);
      return json(response, 200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 300,
        scope: pending.scope,
        id_token: signedToken(claims, key),
      });
    }

    if (url.pathname === '/userinfo') {
      const bearer = (request.headers.authorization ?? '').replace(/^Bearer /, '');
      const claims = accessTokens.get(bearer);
      if (!claims) return json(response, 401, { error: 'invalid_token' });
      return json(response, 200, {
        sub: claims.sub,
        email: claims.email,
        email_verified: claims.email_verified,
        name: claims.name,
      });
    }

    return json(response, 404, { error: 'not_found' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The fake provider did not get a port.');
  provider.url = `http://127.0.0.1:${address.port}`;
  return provider;
}
