/**
 * Agent-native documentation, end to end.
 *
 * Three things are being proved here, and they are the three that matter:
 *
 *  - an agent can only do what its token allows, and a person's role decides the rest;
 *  - a proposal is checked against the folder as it is when it is accepted, so a stale one
 *    is refused instead of overwriting newer work;
 *  - accepting a change reaches the repository as a pull request, because the production
 *    branch is never written to directly.
 *
 * The model is a small fake that speaks the OpenAI shape, so the built-in agent runs through
 * the real provider code without any network. GitHub is a fake port, so the pull request is
 * checked without an App.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ModelPort, ModelRequest } from '@mdxnew/agent-core';
import type {
  AgentChange,
  AgentRunEvent,
  AgentToken,
  AuditEntry,
  ChangeComment,
  Project,
} from '@mdxnew/api-contract';
import type { PullRequestFile, PullRequestPort } from '@mdxnew/authoring';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { allows, createAgents } from '../src/modules/agents/index.ts';
import { runDocumentationAgent } from '../src/modules/agents/run.ts';
import { ADMIN, createClient } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

let folder: string;
let origin: string;
let model: Server;
let server: TestServer;
let owner: Owner;
let project: Project;

/** Long, distinctive lines for the leak guard: one from a staff page, one from a public page. */
const RESTRICTED_LINE = 'The backup key is kept in the on-call vault, behind the second door.';
/** A line from a page only its folder's `_meta.json` restricts. */
const FOLDER_LINE = 'The rotation schedule lives in the section binder, on the third shelf.';
const PUBLIC_LINE = 'Anyone may read the release checklist, and it is short.';
const LEAK_NOTE = 'This change copies text from /team/runbook, which only staff may read.';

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

/**
 * A model that answers in the OpenAI streaming shape.
 *
 * The first request gets a tool call, and every request after that gets a sentence, which is
 * what a real model does when it has seen the tool result. The requests are kept so a test
 * can check what the model was actually told.
 */
const modelRequests: { messages?: { role: string; content: string }[] }[] = [];

function fakeModel(): Promise<Server> {
  const app = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const parsed = JSON.parse(body || '{}') as { messages?: { role: string; content: string }[] };
      modelRequests.push(parsed);
      const answered = (parsed.messages ?? []).some((message) => message.role === 'tool');
      const chunks = answered
        ? [
            { choices: [{ delta: { content: 'I proposed a page. A person needs to accept it.' } }] },
            { choices: [{ delta: {}, finish_reason: 'stop' }] },
            { usage: { prompt_tokens: 200, completion_tokens: 20 } },
          ]
        : [
            {
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        id: 'call_1',
                        function: {
                          name: 'propose_changes',
                          arguments: JSON.stringify({
                            title: 'Document webhook retries',
                            summary: 'Retries are new and undocumented.',
                            operations: [
                              {
                                kind: 'create',
                                path: 'docs/guide/retries.md',
                                content: '# Retries\n\nA webhook is retried three times.\n',
                              },
                            ],
                            notes: ['Confirm the count with the API team.'],
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            },
            { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
            { usage: { prompt_tokens: 120, completion_tokens: 40 } },
          ];
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      for (const chunk of chunks) response.write(`data: ${JSON.stringify(chunk)}\n\n`);
      response.write('data: [DONE]\n\n');
      response.end();
    });
  });
  return new Promise((resolve) => app.listen(0, '127.0.0.1', () => resolve(app)));
}

/** A model that asks for one tool and then stops, so a test can watch what was offered. */
function scriptedModel(steps: { text?: string; calls?: { name: string; arguments: unknown }[] }[]) {
  const requests: ModelRequest[] = [];
  let index = 0;
  const port: ModelPort & { requests: ModelRequest[] } = {
    provider: 'Scripted',
    model: 'scripted-1',
    requests,
    async *stream(request) {
      requests.push(request);
      const step = steps[Math.min(index++, steps.length - 1)] ?? {};
      if (step.text) yield { type: 'text', text: step.text };
      for (const [at, call] of (step.calls ?? []).entries()) {
        yield { type: 'tool_call', call: { id: `call_${at}`, name: call.name, arguments: call.arguments } };
      }
      yield { type: 'done', stopReason: step.calls?.length ? 'tool_use' : 'end_turn' };
      yield { type: 'usage', inputTokens: 100, outputTokens: 20 };
    },
  };
  return port;
}

/** A GitHub that records what it was asked to write. */
function fakeGitHub() {
  const commits: { branch: string; message: string; files: PullRequestFile[] }[] = [];
  const port: PullRequestPort = {
    async branchHead() {
      return null;
    },
    async createBranch() {},
    async commitFiles(input) {
      commits.push(input);
      return { commit: 'commit1' };
    },
    async openPullRequest() {
      return { number: 12, url: 'https://github.example/kestrel/docs/pull/12' };
    },
  };
  return { port, commits };
}

const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;

const changeSet = (overrides: Record<string, unknown> = {}) => ({
  id: 'change_test',
  title: 'Add a page about retries',
  summary: 'Retries are new.',
  operations: [
    { kind: 'create' as const, path: 'docs/guide/retries.md', content: '# Retries\n\nThree times.\n' },
  ],
  notes: ['Check the count.'],
  createdAt: Date.now(),
  ...overrides,
});

const changes = async (query = '') =>
  (await owner.client.json<{ changes: AgentChange[] }>(api(`/changes${query}`))).body.changes;

const audit = async () => (await owner.client.json<{ entries: AuditEntry[] }>(api('/audit'))).body.entries;

const actions = (entries: AuditEntry[]) => entries.map((entry) => entry.action);

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  folder = mkdtempSync(path.join(tmpdir(), 'docs-agents-'));
  origin = path.join(folder, 'origin');
  mkdirSync(origin);
  git('init', '--quiet', '--initial-branch=main');
  commit({
    'site/docs.config.json': JSON.stringify({ name: 'Kestrel' }),
    'site/docs/index.md': '# Welcome\n\nBuilt by the server.\n',
    'site/docs/guide/install.md': '# Install\n\nRun the installer.\n',
    'site/docs/guide/public.md':
      '# Public notes\n\nAnyone may read the release checklist, and it is short.\n',
    // Pages only staff may read, for the leak guard.
    'site/docs/team/runbook.md': `---\ntitle: Team runbook\naudience: [staff]\n---\n\n# Team runbook\n\n${RESTRICTED_LINE}\n`,
    'site/docs/team/notes.md':
      '---\ntitle: Team notes\naudience: [staff]\n---\n\n# Team notes\n\nNothing yet.\n',
    // A page restricted only by its folder, with nothing in its own front matter.
    'site/docs/section/_meta.json': JSON.stringify({ audience: ['staff'] }),
    'site/docs/section/secret.md': `# Section secret\n\n${FOLDER_LINE}\n`,
  });

  model = await fakeModel();
  const address = model.address() as { port: number };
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
    json: { provider: 'generic', remote: origin, branch: 'main', docsRoot: 'site' },
  });
  if (connected.status !== 204) throw new Error(`Connecting failed: ${await connected.text()}`);
  await server.platform.jobs.drain();

  // The built-in agent uses the assistant's model settings, so this is how a project points
  // it at a model. The address is a local fake that speaks the OpenAI shape.
  const saved = await owner.client.json(api('/assistant'), {
    method: 'PUT',
    json: {
      enabled: true,
      provider: 'openai-compatible',
      model: 'fake-1',
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
    },
  });
  if (saved.status !== 200) throw new Error(`Assistant settings failed: ${JSON.stringify(saved.body)}`);
});

afterAll(async () => {
  model.close();
  await server.dispose();
  rmSync(folder, { recursive: true, force: true });
});

describe('tokens', () => {
  it('shows a token once and remembers only its prefix', async () => {
    const created = await owner.client.json<{ id: string; token: string; record: AgentToken }>(
      api('/agent-tokens'),
      { method: 'POST', json: { name: 'Claude Code', scopes: ['read', 'write'] } },
    );
    expect(created.status).toBe(200);
    expect(created.body.token).toMatch(/^docs_agent_/);
    expect(created.body.record).toMatchObject({ name: 'Claude Code', scopes: ['read', 'write'] });

    const listed = await owner.client.json<{ tokens: AgentToken[] }>(api('/agent-tokens'));
    expect(listed.body.tokens).toHaveLength(1);
    expect(listed.body.tokens[0]).toMatchObject({ prefix: created.body.record.prefix });
    expect(JSON.stringify(listed.body)).not.toContain(created.body.token);

    const principal = await server.services.agents.tokens.verify(`Bearer ${created.body.token}`);
    expect(principal).toMatchObject({ projectId: project.id, scopes: ['read', 'write'] });
  });

  it('stops working the moment it is revoked', async () => {
    const created = await owner.client.json<{ id: string; token: string }>(api('/agent-tokens'), {
      method: 'POST',
      json: { name: 'Codex', scopes: ['read'] },
    });
    const header = `Bearer ${created.body.token}`;
    expect(await server.services.agents.tokens.verify(header)).not.toBeNull();

    const revoked = await owner.client.json<{ revoked: boolean }>(api(`/agent-tokens/${created.body.id}`), {
      method: 'DELETE',
    });
    expect(revoked.body.revoked).toBe(true);
    expect(await server.services.agents.tokens.verify(header)).toBeNull();
    expect(actions(await audit())).toEqual(expect.arrayContaining(['token.created', 'token.revoked']));
  });

  it('lets a token do exactly what its scopes allow on the agent API', async () => {
    const make = async (name: string, scopes: string[]) =>
      (
        await owner.client.json<{ token: string }>(api('/agent-tokens'), {
          method: 'POST',
          json: { name, scopes },
        })
      ).body.token;
    const reader = await make('Reader', ['read']);
    const decider = await make('Decider', ['apply']);
    const client = createClient(server.app);
    const as = (token: string) => ({ authorization: `Bearer ${token}` });

    expect((await client.json(api('/changes'), { headers: as(reader) })).status).toBe(200);
    expect((await client.json(api('/audit'), { headers: as(reader) })).status).toBe(200);
    // A token never administers tokens, whatever its scope.
    expect((await client.json(api('/agent-tokens'), { headers: as(decider) })).status).toBe(401);

    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Document the scopes',
        operations: [{ kind: 'create', path: 'docs/guide/scopes.md', content: '# Scopes\n' }],
      }),
      'agent:test',
    );
    const refused = await client.json(api(`/changes/${change.id}/apply`), {
      method: 'POST',
      headers: as(reader),
      json: {},
    });
    expect(refused.status).toBe(403);
    const allowed = await client.json(api(`/changes/${change.id}/apply`), {
      method: 'POST',
      headers: as(decider),
      json: {},
    });
    // The scope was accepted; without a GitHub App it is the pull request that fails.
    expect(allowed.status).not.toBe(403);

    // A token speaks only for its own project: another one is answered as not existing.
    const other = await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Other' },
    });
    const away = await client.json(`${ADMIN}/api/v1/projects/${other.body.id}/changes`, {
      headers: as(reader),
    });
    expect(away.status).toBe(404);
  });

  it('treats apply as permission to write, and write as permission to read', () => {
    expect(allows(['apply'], 'write')).toBe(true);
    expect(allows(['apply'], 'read')).toBe(true);
    expect(allows(['write'], 'read')).toBe(true);
    expect(allows(['write'], 'apply')).toBe(false);
    expect(allows(['read'], 'write')).toBe(false);
    expect(allows(['read'], 'pull_request')).toBe(false);
    // The same chain continues: a token that may open pull requests can do what leads to one.
    expect(allows(['pull_request'], 'apply')).toBe(true);
    expect(allows(['pull_request'], 'write')).toBe(true);
    expect(allows(['pull_request'], 'read')).toBe(true);
    expect(allows(['apply'], 'pull_request')).toBe(false);
  });
});

describe('proposals', () => {
  it('stores a proposal without writing a file, and shows the diff', async () => {
    const change = await server.services.agents.changes.propose(project.id, changeSet(), 'agent:test');
    expect(change).toMatchObject({ status: 'proposed', actor: 'agent:test', additions: 3 });
    expect(change.files).toMatchObject([{ path: 'docs/guide/retries.md', operation: 'create' }]);
    expect(change.files[0]!.diff).toContain('+Three times.');

    const checkout = await server.services.agents.checkouts.current(project.id);
    expect(existsSync(path.join(checkout!.root, 'docs/guide/retries.md'))).toBe(false);

    const listed = await changes();
    expect(listed.map((entry) => entry.id)).toContain(change.id);
    expect(actions(await audit())).toContain('change.proposed');
  });

  it('notes a possible secret instead of refusing the proposal', async () => {
    const key = 'AKIAIOSFODNN7EXAMPLE';
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Document the key format',
        operations: [
          {
            kind: 'create',
            path: 'docs/guide/keys.md',
            content: `# Keys\n\nAn access key looks like ${key}.\n`,
          },
        ],
        notes: [],
      }),
      'agent:test',
    );
    // Still proposed: a person decides, and the note is there for them.
    expect(change.status).toBe('proposed');
    const notes = change.notes.join('\n');
    expect(notes).toContain('Possible secret (aws access key)');
    expect(notes).toContain('[redacted]');
    expect(notes).not.toContain(key);

    const entry = (await audit()).find(
      (item) => item.action === 'change.proposed' && item.subject === change.id,
    );
    expect(JSON.stringify(entry?.detail)).toContain('aws access key');
    expect(JSON.stringify(entry?.detail)).not.toContain(key);
  });

  it('refuses a proposal that names a path outside the documentation folder', async () => {
    const attempt = server.services.agents.changes.propose(
      project.id,
      changeSet({
        operations: [{ kind: 'create', path: '../outside.md', content: '# No\n' }],
      }),
      'agent:test',
    );
    await expect(attempt).rejects.toThrow(/outside the documentation folder/);
  });

  it('refuses a change that no longer applies, and says why', async () => {
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a stale page',
        operations: [{ kind: 'create', path: 'docs/guide/stale.md', content: '# Stale\n' }],
      }),
      'agent:test',
    );
    // Someone else commits the same file first, so the proposal is now out of date.
    commit({ 'site/docs/guide/stale.md': '# Written by a person\n' });

    const github = fakeGitHub();
    const agents = createAgents({
      platform: server.platform,
      repositories: { ...server.services.repositories, pullRequestPort: async () => github.port },
      modelFor: async () => null,
    });
    const refused = await agents.accept(project.id, change.id, 'user:maya').catch((error) => error);
    expect(String(refused)).toContain('no longer applies');
    // Nothing reached the branch, and the change is still waiting for a decision.
    expect(github.commits).toHaveLength(0);
    expect((await changes()).find((entry) => entry.id === change.id)?.status).toBe('proposed');
    expect(actions(await audit())).toContain('change.pull_request');
  });

  it('refuses an edit whose file changed after it was proposed', async () => {
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Update the install page',
        operations: [
          {
            kind: 'update',
            path: 'docs/guide/install.md',
            content: '# Install\n\nRun the new installer.\n',
          },
        ],
      }),
      'agent:test',
    );
    // Someone merges a different edit to the same file while the proposal waits. The file
    // still exists, so only comparing its text catches this.
    commit({ 'site/docs/guide/install.md': '# Install\n\nRun the newer installer.\n' });

    const github = fakeGitHub();
    const agents = createAgents({
      platform: server.platform,
      repositories: { ...server.services.repositories, pullRequestPort: async () => github.port },
      modelFor: async () => null,
    });
    const refused = await agents.accept(project.id, change.id, 'user:maya').catch((error) => error);
    expect(String(refused)).toContain('no longer applies');
    expect(String(refused)).toContain('install.md');
    // Nothing reached the branch, so the newer edit is untouched.
    expect(github.commits).toHaveLength(0);
  });

  it('rejects a change, and refuses to accept it afterwards', async () => {
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a rejected page',
        operations: [{ kind: 'create', path: 'docs/guide/rejected.md', content: '# No\n' }],
      }),
      'agent:test',
    );
    const rejected = await owner.client.json<AgentChange>(api(`/changes/${change.id}/reject`), {
      method: 'POST',
    });
    expect(rejected.body.status).toBe('rejected');

    const applied = await owner.client.json<{ detail: string }>(api(`/changes/${change.id}/apply`), {
      method: 'POST',
    });
    expect(applied.status).toBe(409);
    expect(applied.body.detail).toContain('rejected');
  });

  it('cannot open a pull request without the GitHub App', async () => {
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a page for a pull request',
        operations: [{ kind: 'create', path: 'docs/guide/pr.md', content: '# PR\n' }],
      }),
      'agent:test',
    );
    const opened = await owner.client.json<{ detail: string }>(api(`/changes/${change.id}/pull-request`), {
      method: 'POST',
    });
    expect(opened.status).toBe(409);
    expect(opened.body.detail).toContain('GitHub App');
  });
});

describe('accepting a change', () => {
  it('commits to a docs branch and opens a pull request', async () => {
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Document retries properly',
        operations: [
          { kind: 'create', path: 'docs/guide/retries.md', content: '# Retries\n\nThree times.\n' },
        ],
      }),
      'agent:test',
    );
    const github = fakeGitHub();
    const agents = createAgents({
      platform: server.platform,
      repositories: {
        ...server.services.repositories,
        pullRequestPort: async () => github.port,
      },
      modelFor: async () => null,
    });

    const accepted = await agents.accept(project.id, change.id, 'user:maya');
    expect(accepted).toMatchObject({
      status: 'applied',
      decidedBy: 'user:maya',
      pullRequestNumber: 12,
      pullRequestUrl: 'https://github.example/kestrel/docs/pull/12',
    });
    // The commit writes the path as the repository sees it, not as the folder does.
    expect(github.commits).toHaveLength(1);
    expect(github.commits[0]!.files).toEqual([
      { path: 'site/docs/guide/retries.md', content: '# Retries\n\nThree times.\n' },
    ]);
    expect(github.commits[0]!.message).toBe('Document retries properly');
    expect(actions(await audit())).toEqual(expect.arrayContaining(['change.pull_request', 'change.applied']));

    const again = await agents.accept(project.id, change.id, 'user:maya').catch((error) => error);
    expect(String(again)).toContain('already applied');
  });
});

describe('the built-in agent', () => {
  it('proposes a change from a task and records what it did', async () => {
    const before = modelRequests.length;
    const run = await owner.client.json<{ events: AgentRunEvent[] }>(api('/agent'), {
      method: 'POST',
      json: { task: 'Document the new webhook retries.', stream: false },
    });
    expect(run.status).toBe(200);

    const done = run.body.events.find((event) => event.type === 'done');
    expect(done).toMatchObject({ outcome: 'answered', changes: [{ title: 'Document webhook retries' }] });
    expect(run.body.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'tool', name: 'propose_changes', status: 'ok' }),
      ]),
    );

    // The model was told which tools exist, and saw the tool result before answering.
    const first = modelRequests[before]!;
    // The first message is the system prompt; the task is the one after it.
    expect(first.messages?.[1]?.content).toContain('Document the new webhook retries.');
    const proposed = (await changes()).find((entry) => entry.title === 'Document webhook retries');
    expect(proposed).toMatchObject({ status: 'proposed', actor: expect.stringMatching(/^user:/) });

    const entries = await audit();
    expect(actions(entries)).toEqual(expect.arrayContaining(['agent.run', 'agent.finished']));
    expect(entries.find((entry) => entry.action === 'agent.finished')?.detail).toMatchObject({
      outcome: 'answered',
      changes: [proposed!.id],
    });
  });

  it('never offers a write tool to a token that may only read', async () => {
    const scripted = scriptedModel([
      { calls: [{ name: 'create_page', arguments: { route: '/guide/new', title: 'New', body: '# New\n' } }] },
      { text: 'I cannot write, so I stopped.' },
    ]);
    const agents = createAgents({
      platform: server.platform,
      repositories: server.services.repositories,
      modelFor: async () => scripted,
    });

    const events: AgentRunEvent[] = [];
    for await (const event of agents.run({
      projectId: project.id,
      task: 'Add a page about the new endpoint.',
      actor: 'agent:read-only',
      scopes: ['read'],
    })) {
      events.push(event);
    }

    const offered = (scripted.requests[0]!.tools ?? []).map((tool) => tool.name);
    expect(offered).toContain('read_page');
    expect(offered).not.toContain('create_page');
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'tool', name: 'create_page', status: 'error' }),
      ]),
    );
    expect(events.find((event) => event.type === 'done')).toMatchObject({ changes: [] });
  });

  it('says what is missing when the project has no model', async () => {
    const bare = (
      await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
        method: 'POST',
        json: { name: 'Bare' },
      })
    ).body;
    const run = await owner.client.json<{ events: AgentRunEvent[] }>(
      `${ADMIN}/api/v1/projects/${bare.id}/agent`,
      { method: 'POST', json: { task: 'Write something.', stream: false } },
    );
    expect(run.body.events.find((event) => event.type === 'done')).toMatchObject({
      outcome: 'failed',
      reason: expect.stringContaining('no model'),
    });
  });
});

describe('permissions', () => {
  it('lets a viewer read but not decide', async () => {
    await owner.client.json(`${ADMIN}/api/v1/organizations/${owner.orgId}/invitations`, {
      method: 'POST',
      json: { email: 'viewer@kestrel.example', role: 'viewer' },
    });
    const viewer = await server.signIn('viewer@kestrel.example');
    expect((await viewer.json(api('/changes'))).status).toBe(200);
    expect((await viewer.json(api('/audit'))).status).toBe(200);

    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a page a viewer cannot accept',
        operations: [{ kind: 'create', path: 'docs/guide/viewer.md', content: '# Viewer\n' }],
      }),
      'agent:test',
    );
    const applied = await viewer.json<{ detail: string }>(api(`/changes/${change.id}/apply`), {
      method: 'POST',
    });
    expect(applied.status).toBe(403);
    expect(applied.body.detail).toContain('reviewer');

    const token = await viewer.json(api('/agent-tokens'), {
      method: 'POST',
      json: { name: 'Mine', scopes: ['read'] },
    });
    expect(token.status).toBe(403);

    const run = await viewer.json(api('/agent'), { method: 'POST', json: { task: 'Do it.' } });
    expect(run.status).toBe(403);
  });

  it('keeps one project out of another', async () => {
    const other = (
      await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
        method: 'POST',
        json: { name: 'Other' },
      })
    ).body;
    const change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a page in Kestrel',
        operations: [{ kind: 'create', path: 'docs/guide/other.md', content: '# Other\n' }],
      }),
      'agent:test',
    );
    const wrong = await owner.client.json(`${ADMIN}/api/v1/projects/${other.id}/changes/${change.id}`);
    expect(wrong.status).toBe(404);
  });
});

describe('the leak guard', () => {
  /** Runs the built-in agent over a scripted conversation. */
  const runAgent = async (steps: { text?: string; calls?: { name: string; arguments: unknown }[] }[]) => {
    const scripted = scriptedModel(steps);
    const agents = createAgents({
      platform: server.platform,
      repositories: server.services.repositories,
      modelFor: async () => scripted,
    });
    for await (const event of agents.run({
      projectId: project.id,
      task: 'Follow the runbook.',
      actor: 'agent:leak',
      scopes: ['read', 'write'],
    })) {
      void event;
    }
  };

  const proposed = async (title: string) => {
    const found = (await changes()).find((change) => change.title === title);
    if (!found) throw new Error(`No change called "${title}" was proposed.`);
    return found;
  };

  const leakNotes = (change: AgentChange) =>
    change.notes.filter((note) => note.startsWith('This change copies text from '));

  it('flags staff-only text proposed for a public page, and accepts it only when confirmed', async () => {
    await runAgent([
      { calls: [{ name: 'read_page', arguments: { route: '/team/runbook' } }] },
      {
        calls: [
          {
            name: 'propose_changes',
            arguments: {
              title: 'Backup notes',
              operations: [
                {
                  kind: 'create',
                  path: 'docs/guide/backup.md',
                  content: `# Backup\n\n${RESTRICTED_LINE}\n`,
                },
              ],
            },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    const change = await proposed('Backup notes');
    expect(leakNotes(change)).toEqual([LEAK_NOTE]);

    // The API refuses it without confirmation, with a reason naming the page.
    const refused = await owner.client.json<{ detail: string }>(api(`/changes/${change.id}/apply`), {
      method: 'POST',
      json: {},
    });
    expect(refused.status).toBe(409);
    expect(refused.body.detail).toContain('/team/runbook');

    const github = fakeGitHub();
    const deciding = createAgents({
      platform: server.platform,
      repositories: { ...server.services.repositories, pullRequestPort: async () => github.port },
      modelFor: async () => null,
    });
    const unconfirmed = await deciding.accept(project.id, change.id, 'user:maya').catch((error) => error);
    expect(String(unconfirmed)).toContain('confirm');
    expect(github.commits).toHaveLength(0);

    // Opening a pull request writes the same text to a branch, so it needs the same gate.
    const unconfirmedPr = await deciding
      .openPullRequest(project.id, change.id, 'user:maya')
      .catch((error) => error);
    expect(String(unconfirmedPr)).toContain('confirm');
    expect(github.commits).toHaveLength(0);
    const opened = await deciding.openPullRequest(project.id, change.id, 'user:maya', {
      confirmLeak: true,
    });
    expect(opened.url).toBeTruthy();
    expect(github.commits.length).toBeGreaterThan(0);

    const accepted = await deciding.accept(project.id, change.id, 'user:maya', { confirmLeak: true });
    expect(accepted.status).toBe('applied');
    expect(actions(await audit())).toContain('change.leak_confirmed');
  });

  it('does not flag the same line when the target page is staff-only too', async () => {
    await runAgent([
      { calls: [{ name: 'read_page', arguments: { route: '/team/runbook' } }] },
      {
        calls: [
          {
            name: 'update_page',
            arguments: { route: '/team/notes', body: `# Team notes\n\n${RESTRICTED_LINE}\n` },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    expect(leakNotes(await proposed('Update /team/notes'))).toEqual([]);
  });

  it('never flags text from a page anyone may read', async () => {
    await runAgent([
      { calls: [{ name: 'read_page', arguments: { route: '/guide/public' } }] },
      {
        calls: [
          {
            name: 'propose_changes',
            arguments: {
              title: 'Public checklist',
              operations: [
                {
                  kind: 'create',
                  path: 'docs/guide/checklist.md',
                  content: `# Checklist\n\n${PUBLIC_LINE}\n`,
                },
              ],
            },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    expect(leakNotes(await proposed('Public checklist'))).toEqual([]);
  });

  it('flags text from a page only its folder keeps staff-only', async () => {
    await runAgent([
      { calls: [{ name: 'read_page', arguments: { route: '/section/secret' } }] },
      {
        calls: [
          {
            name: 'propose_changes',
            arguments: {
              title: 'Folder copy',
              operations: [
                {
                  kind: 'create',
                  path: 'docs/guide/folder-copy.md',
                  content: `# Copy\n\n${FOLDER_LINE}\n`,
                },
              ],
            },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    expect(leakNotes(await proposed('Folder copy'))).toEqual([
      'This change copies text from /section/secret, which only staff may read.',
    ]);
  });

  it('does not flag text proposed into a folder that is staff-only', async () => {
    await runAgent([
      { calls: [{ name: 'read_page', arguments: { route: '/team/runbook' } }] },
      {
        calls: [
          {
            name: 'propose_changes',
            arguments: {
              title: 'Restricted target',
              operations: [
                {
                  kind: 'create',
                  path: 'docs/section/target.md',
                  content: `# Target\n\n${RESTRICTED_LINE}\n`,
                },
              ],
            },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    expect(leakNotes(await proposed('Restricted target'))).toEqual([]);
  });

  it('cannot flag text the agent never read', async () => {
    await runAgent([
      {
        calls: [
          {
            name: 'propose_changes',
            arguments: {
              title: 'Unread notes',
              operations: [
                {
                  kind: 'create',
                  path: 'docs/guide/unread.md',
                  content: `# Unread\n\n${RESTRICTED_LINE}\n`,
                },
              ],
            },
          },
        ],
      },
      { text: 'Proposed.' },
    ]);
    expect(leakNotes(await proposed('Unread notes'))).toEqual([]);
  });
});

describe('the checkout', () => {
  it('reads the site from the folder the repository keeps it in', async () => {
    const checkout = await server.services.agents.checkouts.refresh(project.id);
    expect(checkout).toMatchObject({ name: 'Kestrel', contentDir: 'docs', branch: 'main' });
    expect(readFileSync(path.join(checkout.root, 'docs/index.md'), 'utf8')).toContain('Welcome');
    expect(checkout.commit).toBe(git('rev-parse', 'HEAD'));
  });

  it('makes a read wait for a refresh instead of seeing it half done', async () => {
    const events: string[] = [];
    const held = server.services.agents.checkouts.withFresh(project.id, async () => {
      events.push('refresh started');
      await new Promise((resolve) => setTimeout(resolve, 50));
      events.push('refresh finished');
    });
    const read = server.services.agents.checkouts.current(project.id).then(() => events.push('read'));
    await Promise.all([held, read]);
    expect(events).toEqual(['refresh started', 'refresh finished', 'read']);
  });

  it('refreshes several times at once without breaking the folder', async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() => server.services.agents.checkouts.refresh(project.id)),
    );
    for (const checkout of results) {
      expect(readFileSync(path.join(checkout.root, 'docs/index.md'), 'utf8')).toContain('Welcome');
    }
  });
});

describe('comments on a change', () => {
  let viewer: ReturnType<typeof createClient>;
  let change: AgentChange;

  /** The signed-in person's id, which is what a comment stores as its author. */
  const userId = async (client: ReturnType<typeof createClient>) =>
    (await client.json<{ user: { id: string } }>(`${ADMIN}/api/v1/session`)).body.user.id;

  const commentsOf = async (changeId: string, projectId = project.id) =>
    (
      await owner.client.json<{ comments: ChangeComment[] }>(
        `${ADMIN}/api/v1/projects/${projectId}/changes/${changeId}/comments`,
      )
    ).body.comments;

  beforeAll(async () => {
    await owner.client.json(`${ADMIN}/api/v1/organizations/${owner.orgId}/invitations`, {
      method: 'POST',
      json: { email: 'commenter@kestrel.example', role: 'viewer' },
    });
    viewer = await server.signIn('commenter@kestrel.example');
    change = await server.services.agents.changes.propose(
      project.id,
      changeSet({
        title: 'Add a page to comment on',
        operations: [{ kind: 'create', path: 'docs/guide/commented.md', content: '# Commented\n' }],
      }),
      'agent:test',
    );
  });

  it('adds a comment and lists the thread in order', async () => {
    const first = await owner.client.json<{ comment: ChangeComment }>(api(`/changes/${change.id}/comments`), {
      method: 'POST',
      json: { body: 'Is the retry count right?' },
    });
    expect(first.status).toBe(200);
    expect(first.body.comment).toMatchObject({
      author: await userId(owner.client),
      body: 'Is the retry count right?',
    });

    await viewer.json(api(`/changes/${change.id}/comments`), {
      method: 'POST',
      json: { body: '  Three is what the API team said.  ' },
    });
    const listed = await commentsOf(change.id);
    expect(listed.map((comment) => comment.body)).toEqual([
      'Is the retry count right?',
      // Trimmed when stored, so a pasted blank line does not become part of the thread.
      'Three is what the API team said.',
    ]);
  });

  it('lets the author delete their own comment', async () => {
    const mine = await viewer.json<{ comment: ChangeComment }>(api(`/changes/${change.id}/comments`), {
      method: 'POST',
      json: { body: 'A note I may take back.' },
    });
    const removed = await viewer.json(api(`/changes/${change.id}/comments/${mine.body.comment.id}`), {
      method: 'DELETE',
    });
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ removed: true });
    expect((await commentsOf(change.id)).map((comment) => comment.id)).not.toContain(mine.body.comment.id);
  });

  it('refuses a delete from another viewer, while a reviewer may delete', async () => {
    const byOwner = await owner.client.json<{ comment: ChangeComment }>(
      api(`/changes/${change.id}/comments`),
      {
        method: 'POST',
        json: { body: 'A reviewer wrote this.' },
      },
    );
    const refused = await viewer.json<{ detail: string }>(
      api(`/changes/${change.id}/comments/${byOwner.body.comment.id}`),
      { method: 'DELETE' },
    );
    expect(refused.status).toBe(403);
    expect(refused.body.detail).toContain('author or a reviewer');

    const allowed = await owner.client.json(
      api(`/changes/${change.id}/comments/${byOwner.body.comment.id}`),
      {
        method: 'DELETE',
      },
    );
    expect(allowed.status).toBe(200);
  });

  it('does not find a comment through another project', async () => {
    const other = (
      await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
        method: 'POST',
        json: { name: 'Elsewhere' },
      })
    ).body;
    const wrong = await owner.client.json(
      `${ADMIN}/api/v1/projects/${other.id}/changes/${change.id}/comments`,
    );
    expect(wrong.status).toBe(404);
  });

  it('refuses a body that is too long', async () => {
    const tooLong = await owner.client.json<{ detail: string }>(api(`/changes/${change.id}/comments`), {
      method: 'POST',
      json: { body: 'x'.repeat(2_001) },
    });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.detail).toContain('body');
  });

  it('answers 404 for a change that does not exist', async () => {
    const missing = await owner.client.json(api('/changes/change_missing/comments'));
    expect(missing.status).toBe(404);
    const write = await owner.client.json(api('/changes/change_missing/comments'), {
      method: 'POST',
      json: { body: 'Anyone there?' },
    });
    expect(write.status).toBe(404);
  });
});

describe('full-control safe agent tools', () => {
  it('supports theme updates with WCAG auto-fix, redirects, navigation, config read, and SEO audit', async () => {
    const events = await Array.fromAsync(
      runDocumentationAgent(
        {
          changes: server.services.agents.changes,
          checkouts: server.services.agents.checkouts,
          audit: server.services.agents.audit,
          modelFor: async () =>
            scriptedModel([
              { calls: [{ name: 'get_site_config', arguments: {} }] },
              { calls: [{ name: 'get_navigation', arguments: {} }] },
              { calls: [{ name: 'audit_seo', arguments: {} }] },
              {
                calls: [
                  {
                    name: 'update_theme',
                    arguments: {
                      title: 'Switch to Minimal with auto-fixed accent',
                      settings: { preset: 'minimal', accent: { light: '#FFEE55' } },
                      autoFixContrast: true,
                    },
                  },
                ],
              },
              {
                calls: [
                  {
                    name: 'add_redirect',
                    arguments: { from: '/old-install', to: '/guide/install' },
                  },
                ],
              },
              { text: 'Audited SEO, updated theme with WCAG auto-fix, and added redirect.' },
            ]),
        },
        { projectId: project.id, task: 'Full control test', actor: 'user:maya', scopes: ['read', 'write'] },
      ),
    );

    const toolEvents = events.filter((e) => e.type === 'tool');
    expect(toolEvents.find((e) => e.name === 'get_site_config' && e.status === 'ok')?.result).toContain(
      'Kestrel',
    );
    expect(toolEvents.find((e) => e.name === 'audit_seo' && e.status === 'ok')?.result).toContain('Audited');
    expect(toolEvents.find((e) => e.name === 'update_theme' && e.status === 'ok')?.result).toContain(
      'theme.json',
    );
    expect(toolEvents.find((e) => e.name === 'add_redirect' && e.status === 'ok')?.result).toContain(
      'redirects.txt',
    );

    const done = events.find((e) => e.type === 'done');
    expect(done?.type === 'done' && done.changes.length).toBe(2);

    // Verify theme proposal had contrast auto-fixed (zero contrast warnings in notes)
    const listed = await changes();
    const themeProposal = listed.find((c) => c.title === 'Switch to Minimal with auto-fixed accent');
    expect(themeProposal?.notes).toEqual([]);
    expect(themeProposal?.files[0]?.diff).not.toContain('#FFEE55');
  });
});

describe('cleanup', () => {
  it('removes the checkout when the repository is disconnected', async () => {
    await server.services.agents.checkouts.refresh(project.id);
    const where = server.services.agents.checkouts.folder(project.id);
    expect(existsSync(where)).toBe(true);
    await server.services.repositories.disconnect(project.id);
    expect(existsSync(where)).toBe(false);
  });
});
