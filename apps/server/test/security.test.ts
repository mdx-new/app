/**
 * Security regression suite: HTTP security headers, CSRF Origin/Sec-Fetch-Site checks,
 * SSRF protection on model base URLs, agent run budget & rate limits, and expanded secret
 * scanning on proposals.
 */
import type { Project } from '@mdxnew/api-contract';
import { scanSecrets } from '@mdxnew/authoring';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, DOCS } from './helpers/client.ts';
import { setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let server: TestServer;
let owner: Awaited<ReturnType<typeof setUpOwner>>;
let project: Project;

beforeAll(async () => {
  // Default config: ALLOW_LOCAL_REPOS is off (production-like posture).
  server = await testServer();
  owner = await setUpOwner(server);
  project = (
    await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Security Test' },
    })
  ).body;
});

afterAll(async () => {
  await server.dispose();
});

describe('HTTP security headers', () => {
  it('sets defensive headers on health, API, and docs responses', async () => {
    const health = await server.app.fetch(new Request(`${ADMIN}/healthz`));
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(health.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(health.headers.get('permissions-policy')).toContain('camera=()');
    expect(health.headers.get('cross-origin-opener-policy')).toBe('same-origin');

    const api = await owner.client.request(`${ADMIN}/api/v1/session`);
    expect(api.headers.get('cache-control')).toBe('no-store');
    expect(api.headers.get('cross-origin-resource-policy')).toBe('same-origin');

    const docs = await server.app.fetch(new Request(`${DOCS}/`));
    expect(docs.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('CSRF protection on cookie-authenticated mutations', () => {
  const cookieHeader = () => {
    const jar = owner.client.jars.get('admin.localhost:3000') ?? new Map<string, string>();
    return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  };

  it('rejects missing Origin, cross-site Origin, malformed Origin, and cross-site Sec-Fetch-Site with 403', async () => {
    const endpoint = `${ADMIN}/api/v1/projects/${project.id}`;
    const body = JSON.stringify({ name: 'Hijacked' });

    const missing = await server.app.fetch(
      new Request(endpoint, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: cookieHeader() },
        body,
      }),
    );
    expect(missing.status).toBe(403);

    const foreign = await server.app.fetch(
      new Request(endpoint, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: cookieHeader(),
          origin: 'https://evil.example',
        },
        body,
      }),
    );
    expect(foreign.status).toBe(403);

    // Malformed Origin must return 403 Forbidden, never 500 Internal Server Error.
    const malformed = await server.app.fetch(
      new Request(endpoint, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: cookieHeader(),
          origin: 'not-a-valid-url',
        },
        body,
      }),
    );
    expect(malformed.status).toBe(403);

    const secFetchCrossSite = await server.app.fetch(
      new Request(endpoint, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: cookieHeader(),
          origin: ADMIN,
          'sec-fetch-site': 'cross-site',
        },
        body,
      }),
    );
    expect(secFetchCrossSite.status).toBe(403);
  });
});

describe('SSRF protection on custom model baseUrl', () => {
  const save = (payload: Record<string, unknown>) =>
    owner.client.json(`${ADMIN}/api/v1/projects/${project.id}/assistant`, {
      method: 'PUT',
      json: { enabled: true, model: 'test-model', ...payload },
    });

  it('blocks cloud metadata, private networks, loopback, non-HTTP schemes, and embedded credentials', async () => {
    const badUrls = [
      'http://169.254.169.254/latest/meta-data',
      'http://metadata.google.internal/computeMetadata/v1',
      'http://127.0.0.1:11434/v1',
      'http://localhost:11434/v1',
      'http://[::1]:11434/v1',
      'http://[::ffff:169.254.169.254]/latest',
      'http://10.0.0.1:8080/v1',
      'http://192.168.1.5:8080/v1',
      'http://172.16.0.10/v1',
      'http://user:pass@api.example.com/v1',
      'file:///etc/passwd',
    ];
    for (const baseUrl of badUrls) {
      const res = await save({ provider: 'openai-compatible', baseUrl });
      expect(res.status, `expected 400 for ${baseUrl}`).toBe(400);
    }

    // Hosted providers always block private/local URLs even when ALLOW_LOCAL_REPOS is true.
    const localServer = await testServer({ ALLOW_LOCAL_REPOS: 'true' });
    try {
      const localOwner = await setUpOwner(localServer);
      const localProj = (
        await localOwner.client.json<Project>(`${ADMIN}/api/v1/organizations/${localOwner.orgId}/projects`, {
          method: 'POST',
          json: { name: 'Local' },
        })
      ).body;

      // Cloud metadata is still blocked even with ALLOW_LOCAL_REPOS=true.
      const imds = await localOwner.client.json(`${ADMIN}/api/v1/projects/${localProj.id}/assistant`, {
        method: 'PUT',
        json: {
          enabled: true,
          provider: 'openai-compatible',
          model: 'llama3',
          baseUrl: 'http://169.254.169.254/latest/meta-data',
        },
      });
      expect(imds.status).toBe(400);

      // Hosted Anthropic provider refuses loopback even with ALLOW_LOCAL_REPOS=true.
      const hostedLoopback = await localOwner.client.json(
        `${ADMIN}/api/v1/projects/${localProj.id}/assistant`,
        {
          method: 'PUT',
          json: {
            enabled: true,
            provider: 'anthropic',
            model: 'claude-sonnet-4-5',
            baseUrl: 'http://127.0.0.1:9999',
          },
        },
      );
      expect(hostedLoopback.status).toBe(400);

      // Local Ollama with openai-compatible succeeds when ALLOW_LOCAL_REPOS=true.
      const ollama = await localOwner.client.json(`${ADMIN}/api/v1/projects/${localProj.id}/assistant`, {
        method: 'PUT',
        json: {
          enabled: true,
          provider: 'openai-compatible',
          model: 'llama3',
          baseUrl: 'http://127.0.0.1:11434/v1',
        },
      });
      expect(ollama.status).toBe(200);
    } finally {
      await localServer.dispose();
    }
  });
});

describe('agent run spend cap protection', () => {
  it('refuses built-in agent runs when the monthly budget cap has been reached', async () => {
    await server.services.assistantSettings.save(project.id, {
      enabled: true,
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      apiKey: 'sk-ant-test-key',
      monthlyCapMicros: 100,
    });
    await server.services.assistantSettings.record(project.id, {
      inputTokens: 1_000,
      outputTokens: 500,
      costMicros: 200,
      outcome: 'answered',
    });

    const res = await owner.client.json(`${ADMIN}/api/v1/projects/${project.id}/agent`, {
      method: 'POST',
      json: { task: 'Update the quickstart', stream: false },
    });
    expect(res.status).toBe(429);
  });
});

describe('expanded secret scanner', () => {
  it('detects and redacts Anthropic, Google, Stripe, GitHub OAuth, and JWT tokens without leaking values', () => {
    const anthropic = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz123456';
    const google = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';
    // Built from parts so the literal never sits in the file: push protection
    // (rightly) refuses a committed string that looks like a live key.
    const stripe = ['sk', 'live', '51AbCdEfGhIjKlMnOpQrStUvWxYz'].join('_');
    const ghOauth = 'gho_1234567890abcdefghijklmnopqrstuvwxyz';
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

    const text = [
      `anthropic = "${anthropic}"`,
      `google = "${google}"`,
      `stripe = "${stripe}"`,
      `github = "${ghOauth}"`,
      `bearer = "${jwt}"`,
    ].join('\n');

    const findings = scanSecrets(text);
    expect(findings.map((f) => f.kind)).toEqual([
      'anthropic key',
      'google api key',
      'stripe key',
      'github token',
      'jwt token',
    ]);
    for (const raw of [anthropic, google, stripe, ghOauth, jwt]) {
      for (const f of findings) {
        expect(f.excerpt).not.toContain(raw);
        expect(f.excerpt).toContain('[redacted]');
      }
    }
  });
});
