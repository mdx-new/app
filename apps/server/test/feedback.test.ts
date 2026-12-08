/**
 * The community feedback board, end to end: a reader posts and votes on the public page, a
 * team member decides, and GitHub is told about it.
 *
 * The GitHub API is a stand-in on localhost, so nothing here reaches the internet. The
 * repository row is written straight into the database rather than connected through the
 * real flow, because connecting needs a cloneable remote and this test is about issues.
 */
import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type {
  ChangelogEntry,
  DuplicateCandidate,
  FeedbackAnalytics,
  FeedbackBoard,
  FeedbackComment,
  FeedbackEvent,
  FeedbackPost,
  FeedbackSettings,
  Project,
  RoadmapView,
} from '@mdxnew/api-contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createClient, DOCS } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

const SECRET = 'feedback-webhook-secret';
let folder: string;
let github: Server;
let server: TestServer;
let owner: Owner;
let project: Project;

const created: { number: number; title: string; body: string; labels: string[] }[] = [];
const commented: { number: number; body: string }[] = [];
const states: { number: number; state: string }[] = [];
let nextIssue = 7;

/** Just enough of GitHub: one installation, one repository, and its issues. */
function fakeGitHub(): Promise<Server> {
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
      if (url === '/app/installations/42/access_tokens') {
        return send(201, { token: 'ghs_test', expires_at: new Date(Date.now() + 3_600_000).toISOString() });
      }
      if (url === '/repos/kestrel/docs/issues' && request.method === 'POST') {
        const input = JSON.parse(body) as { title: string; body: string; labels: string[] };
        const number = nextIssue++;
        created.push({ number, ...input });
        return send(201, { number, html_url: `https://github.example/kestrel/docs/issues/${number}` });
      }
      const comment = /^\/repos\/kestrel\/docs\/issues\/(\d+)\/comments$/.exec(url);
      if (comment && request.method === 'POST') {
        commented.push({ number: Number(comment[1]), body: (JSON.parse(body) as { body: string }).body });
        return send(201, {});
      }
      const issue = /^\/repos\/kestrel\/docs\/issues\/(\d+)$/.exec(url);
      if (issue && request.method === 'PATCH') {
        states.push({ number: Number(issue[1]), state: (JSON.parse(body) as { state: string }).state });
        return send(200, {});
      }
      return send(404, { message: 'Not Found' });
    });
  });
  return new Promise((resolve) => app.listen(0, '127.0.0.1', () => resolve(app)));
}

const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;
const board = async (query = '') => (await owner.client.json<FeedbackBoard>(api(`/feedback${query}`))).body;
const settings = async (changes: Partial<FeedbackSettings>) =>
  (
    await owner.client.json<{ settings: FeedbackSettings }>(api('/feedback/settings'), {
      method: 'PUT',
      json: changes,
    })
  ).body.settings;
const submit = async (title: string, body = '', kind: 'feature' | 'bug' = 'feature') =>
  (
    await owner.client.json<{ post: FeedbackPost }>(api('/feedback'), {
      method: 'POST',
      json: { title, body, kind },
    })
  ).body.post;
const decide = async (postId: string, input: { status: string; roadmap?: string | null; note?: string }) =>
  (
    await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${postId}/decision`), {
      method: 'POST',
      json: input,
    })
  ).body.post;

/** A reader with their own cookie jar, so votes are counted per browser. */
const reader = () => createClient(server.app);

async function postForm(
  client: ReturnType<typeof createClient>,
  action: string,
  fields: Record<string, string>,
) {
  return client.request(`${DOCS}${action}`, {
    method: 'POST',
    body: new URLSearchParams(fields).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
}

async function deliver(event: string, payload: unknown) {
  const body = JSON.stringify(payload);
  return createClient(server.app).json<{ result?: string }>(`${ADMIN}/_webhooks/github`, {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': randomUUID(),
      'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`,
    },
  });
}

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'docs-feedback-'));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyFile = path.join(folder, 'app.pem');
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  github = await fakeGitHub();
  const address = github.address() as { port: number };

  server = await testServer({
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

  // The board opens issues through the GitHub App, so the project has to look connected.
  await server.platform.database.db
    .insertInto('repository')
    .values({
      project_id: project.id,
      provider: 'github',
      remote: 'kestrel/docs',
      branch: 'main',
      docs_root: '',
      installation_id: '42',
      secret_id: null,
      created_at: Date.now(),
    })
    .execute();
});

afterAll(async () => {
  github.close();
  await server.dispose();
  rmSync(folder, { recursive: true, force: true });
});

describe('turning the board on', () => {
  it('is off until a project asks for it', async () => {
    const current = await owner.client.json<{ settings: FeedbackSettings }>(api('/feedback/settings'));
    expect(current.body.settings).toMatchObject({ enabled: false, allowAnonymous: true, moderation: false });
    // The public address says nothing rather than showing an empty board.
    expect((await reader().request(`${DOCS}/_feedback`)).status).toBe(404);
  });

  it('only lets an admin turn it on', async () => {
    await owner.client.json(`${ADMIN}/api/v1/organizations/${owner.orgId}/invitations`, {
      method: 'POST',
      json: { email: 'viewer@kestrel.example', role: 'viewer' },
    });
    const member = await server.signIn('viewer@kestrel.example');
    const refused = await member.json(api('/feedback/settings'), {
      method: 'PUT',
      json: { enabled: true },
    });
    expect(refused.status).toBe(403);
    expect((await settings({ enabled: true })).enabled).toBe(true);
  });

  it('serves the board and its stylesheet', async () => {
    const page = await reader().request(`${DOCS}/_feedback`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Feedback');
    expect(html).toContain('Ask for something, or report a bug');
    const css = await reader().request(`${DOCS}/_feedback.css`);
    expect(css.status).toBe(200);
    expect(await css.text()).toContain('.fb-item');
  });
});

describe('requests, votes and comments', () => {
  let first: FeedbackPost;

  it('records a request from the public page', async () => {
    const client = reader();
    const response = await postForm(client, '/_feedback/request', {
      kind: 'feature',
      title: 'Dark mode for the sidebar',
      body: 'The sidebar is bright at night and it hurts.',
      name: 'Ada',
    });
    expect(response.status).toBe(303);
    const location = response.headers.get('location')!;
    expect(location).toContain('/_feedback?post=');

    const listed = await board();
    expect(listed.posts).toHaveLength(1);
    first = listed.posts[0]!;
    expect(first).toMatchObject({
      kind: 'feature',
      title: 'Dark mode for the sidebar',
      status: 'open',
      votes: 0,
      authorName: 'Ada',
      visible: true,
    });
    expect(first.author).toMatch(/^reader:/);
  });

  it('counts one vote per browser and lets it be taken back', async () => {
    const client = reader();
    await postForm(client, '/_feedback/vote', { post: first.id, next: '/_feedback' });
    expect((await board()).posts[0]!.votes).toBe(1);

    // The same browser pressing again removes the vote rather than adding a second.
    await postForm(client, '/_feedback/vote', { post: first.id, next: '/_feedback' });
    expect((await board()).posts[0]!.votes).toBe(0);

    // A different browser is a different person.
    await postForm(reader(), '/_feedback/vote', { post: first.id, next: '/_feedback' });
    expect((await board()).posts[0]!.votes).toBe(1);
  });

  it('keeps the return address on this site', async () => {
    const client = reader();
    const offSite = await postForm(client, '/_feedback/vote', {
      post: first.id,
      next: 'https://evil.example',
    });
    expect(offSite.status).toBe(303);
    expect(offSite.headers.get('location')).toBe('/_feedback');

    const onSite = await postForm(client, '/_feedback/vote', {
      post: first.id,
      next: '/_feedback?post=abc',
    });
    expect(onSite.headers.get('location')).toBe('/_feedback?post=abc');
  });

  it('refuses an oversized form but accepts a long real one', async () => {
    const huge = await postForm(reader(), '/_feedback/request', {
      kind: 'feature',
      title: 'A request with a giant body',
      body: 'x'.repeat(300 * 1024),
    });
    expect(huge.status).toBe(413);
    expect(await huge.json()).toMatchObject({ status: 413 });

    const ok = await postForm(reader(), '/_feedback/request', {
      kind: 'feature',
      title: 'A long but real request',
      body: 'y'.repeat(19_000),
      name: 'Ada',
    });
    expect(ok.status).toBe(303);
  });

  it('lets a reader forget the browser without losing the vote', async () => {
    const client = reader();
    await postForm(client, '/_feedback/vote', { post: first.id, next: '/_feedback' });
    const before = (await board()).posts[0]!.votes;

    const page = await (await client.request(`${DOCS}/_feedback`)).text();
    expect(page).toContain('Forget this browser');

    const forgotten = await postForm(client, '/_feedback/forget', {});
    expect(forgotten.status).toBe(303);
    expect(forgotten.headers.getSetCookie().join(';')).toContain('docs_voter=');

    // The vote stays counted; only the browser stops being recognised, so it can vote again.
    expect((await board()).posts[0]!.votes).toBe(before);
    await postForm(client, '/_feedback/vote', { post: first.id, next: '/_feedback' });
    expect((await board()).posts[0]!.votes).toBe(before + 1);
  });

  it('shows a comment to everyone and keeps an internal note to the team', async () => {
    await postForm(reader(), '/_feedback/comment', {
      post: first.id,
      body: 'Same here, especially on the phone.',
      next: '/_feedback',
    });
    const publicPage = await (await reader().request(`${DOCS}/_feedback?post=${first.id}`)).text();
    expect(publicPage).toContain('Same here, especially on the phone.');

    const note = await owner.client.json<{ comment: FeedbackComment }>(
      api(`/feedback/${first.id}/comments`),
      { method: 'POST', json: { body: 'Blocked on the theme rewrite.', internal: true } },
    );
    expect(note.body.comment.internal).toBe(true);

    const afterNote = await (await reader().request(`${DOCS}/_feedback?post=${first.id}`)).text();
    expect(afterNote).not.toContain('Blocked on the theme rewrite.');
    // The team still sees it, and the public count ignores it.
    const detail = await owner.client.json<{ comments: FeedbackComment[] }>(api(`/feedback/${first.id}`));
    expect(detail.body.comments.map((c) => c.body)).toContain('Blocked on the theme rewrite.');
    expect((await board()).posts[0]!.comments).toBe(1);
  });

  it('refuses a vote on a request that was declined', async () => {
    const declined = await submit('Export the sidebar as a PDF');
    await decide(declined.id, { status: 'declined', note: 'Not something we can do well.' });
    const response = await postForm(reader(), '/_feedback/vote', {
      post: declined.id,
      next: '/_feedback',
    });
    // The page still answers, but the vote is not recorded.
    expect(response.status).toBe(303);
    const listed = await board();
    expect(listed.posts.find((p) => p.id === declined.id)!.votes).toBe(0);
  });
});

describe('duplicate detection', () => {
  it('suggests an existing request before writing a new one', async () => {
    const client = reader();
    const response = await postForm(client, '/_feedback/request', {
      kind: 'feature',
      title: 'Dark mode for the sidebar please',
      body: 'The sidebar is bright at night.',
      name: 'Bo',
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Is this already asked for?');
    expect(html).toContain('Dark mode for the sidebar');
    // Nothing was written yet.
    expect((await board()).posts.filter((p) => p.title.includes('please'))).toHaveLength(0);
  });

  it('posts it anyway when the reader says it is different', async () => {
    const client = reader();
    const response = await postForm(client, '/_feedback/request', {
      kind: 'feature',
      title: 'Dark mode for the sidebar please',
      body: 'The sidebar is bright at night.',
      name: 'Bo',
      confirm: '1',
    });
    expect(response.status).toBe(303);
    expect((await board()).posts.filter((p) => p.title.includes('please'))).toHaveLength(1);
  });

  it('answers the same question over the API, with the reason', async () => {
    const found = await owner.client.json<{ candidates: DuplicateCandidate[] }>(
      api('/feedback/duplicates?title=Dark%20mode%20for%20the%20sidebar&kind=feature'),
    );
    expect(found.body.candidates.length).toBeGreaterThan(0);
    expect(found.body.candidates[0]!.score).toBeGreaterThan(0.5);
    expect(found.body.candidates[0]!.shared).toContain('dark');
  });

  it('does not suggest a bug report for a feature request', async () => {
    const found = await owner.client.json<{ candidates: DuplicateCandidate[] }>(
      api('/feedback/duplicates?title=Dark%20mode%20for%20the%20sidebar&kind=bug'),
    );
    expect(found.body.candidates).toHaveLength(0);
  });
});

describe('decisions and the roadmap', () => {
  let post: FeedbackPost;

  it('puts a planned request on the roadmap with a reason', async () => {
    post = await submit('Keyboard shortcuts for search', 'Press / to search.');
    const planned = await decide(post.id, {
      status: 'planned',
      roadmap: 'next',
      note: 'Cheap to add and asked for twice.',
    });
    expect(planned).toMatchObject({
      status: 'planned',
      roadmap: 'next',
      decisionNote: 'Cheap to add and asked for twice.',
    });

    const roadmap = await owner.client.json<RoadmapView>(api('/roadmap'));
    const next = roadmap.body.columns.find((c) => c.id === 'next')!;
    expect(next.posts.map((p) => p.id)).toContain(post.id);

    const events = await owner.client.json<{ events: FeedbackEvent[] }>(api(`/feedback/${post.id}/events`));
    const status = events.body.events.find((e) => e.kind === 'status')!;
    expect(status.detail).toMatchObject({
      from: 'open',
      to: 'planned',
      note: 'Cheap to add and asked for twice.',
    });
    expect(events.body.events.some((e) => e.kind === 'roadmap')).toBe(true);
  });

  it('defaults a planned request to the next column rather than nowhere', async () => {
    const other = await submit('Show the last updated date');
    const planned = await decide(other.id, { status: 'planned' });
    expect(planned.roadmap).toBe('next');
  });

  it('refuses a column that is not on this roadmap', async () => {
    const other = await submit('A column that does not exist');
    const refused = await owner.client.json<{ detail: string }>(api(`/feedback/${other.id}/decision`), {
      method: 'POST',
      json: { status: 'planned', roadmap: 'someday' },
    });
    expect(refused.status).toBe(400);
  });

  it('shows the roadmap to readers', async () => {
    const html = await (await reader().request(`${DOCS}/_feedback?view=roadmap`)).text();
    expect(html).toContain('Roadmap');
    expect(html).toContain('Keyboard shortcuts for search');
    expect(html).toContain('Next');
  });

  it('only lets a reviewer decide', async () => {
    const viewer = await server.signIn('viewer@kestrel.example');
    const refused = await viewer.json(api(`/feedback/${post.id}/decision`), {
      method: 'POST',
      json: { status: 'shipped' },
    });
    expect(refused.status).toBe(403);
  });
});

describe('merging duplicates', () => {
  it('moves the votes and marks the request as merged', async () => {
    const original = await submit('Search should remember the last query');
    const copy = await submit('Remember my last search');
    await postForm(reader(), '/_feedback/vote', { post: original.id, next: '/_feedback' });
    await postForm(reader(), '/_feedback/vote', { post: copy.id, next: '/_feedback' });

    const merged = await owner.client.json<{ merged: FeedbackPost; into: FeedbackPost; movedVotes: number }>(
      api(`/feedback/${copy.id}/merge`),
      { method: 'POST', json: { into: original.id } },
    );
    expect(merged.body.movedVotes).toBe(1);
    expect(merged.body.merged).toMatchObject({ status: 'duplicate', duplicateOf: original.id, votes: 0 });
    expect(merged.body.into.votes).toBe(2);

    // The merged request is gone from the public board, and its votes are not counted twice.
    const listed = await board();
    expect(listed.posts.some((p) => p.id === copy.id)).toBe(false);
    expect(listed.posts.find((p) => p.id === original.id)!.votes).toBe(2);
  });

  it('refuses to merge a request into itself', async () => {
    const post = await submit('Merge me into myself');
    const refused = await owner.client.json<{ detail: string }>(api(`/feedback/${post.id}/merge`), {
      method: 'POST',
      json: { into: post.id },
    });
    expect(refused.status).toBe(400);
  });
});

describe('changelog', () => {
  let entry: ChangelogEntry;
  let answered: FeedbackPost;

  it('keeps a draft out of the public changelog', async () => {
    answered = await submit('A changelog page');
    entry = (
      await owner.client.json<{ entry: ChangelogEntry }>(api('/changelog'), {
        method: 'POST',
        json: { title: 'December update', body: 'A changelog page, as asked.', postIds: [answered.id] },
      })
    ).body.entry;
    expect(entry.status).toBe('draft');
    const html = await (await reader().request(`${DOCS}/_feedback?view=changelog`)).text();
    expect(html).not.toContain('December update');
  });

  it('publishes it and marks the request it answers as shipped', async () => {
    const published = await owner.client.json<{ entry: ChangelogEntry }>(
      api(`/changelog/${entry.id}/publish`),
      { method: 'POST' },
    );
    expect(published.body.entry.status).toBe('published');
    expect(published.body.entry.publishedAt).not.toBeNull();

    const html = await (await reader().request(`${DOCS}/_feedback?view=changelog`)).text();
    expect(html).toContain('December update');
    expect(html).toContain('A changelog page');

    const shipped = await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${answered.id}`));
    expect(shipped.body.post.status).toBe('shipped');
    expect(shipped.body.post.decisionNote).toContain('December update');
  });
});

describe('analytics', () => {
  it('counts what people asked for and what they want most', async () => {
    const summary = await owner.client.json<FeedbackAnalytics>(api('/feedback/analytics'));
    expect(summary.body.totals.posts).toBeGreaterThan(3);
    expect(summary.body.totals.votes).toBeGreaterThan(0);
    expect(summary.body.byKind.feature).toBeGreaterThan(0);
    expect(summary.body.topRequests[0]!.votes).toBeGreaterThanOrEqual(summary.body.topRequests.at(-1)!.votes);
    expect(summary.body.medianDecisionDays).not.toBeNull();
  });

  it('saves one row of numbers per day, and replaces it rather than adding a second', async () => {
    await server.services.feedback.rollupAll();
    await server.services.feedback.rollupAll();
    const summary = await owner.client.json<FeedbackAnalytics>(api('/feedback/analytics'));
    expect(summary.body.metrics).toHaveLength(1);
    expect(summary.body.metrics[0]!.posts).toBe(summary.body.totals.posts);
  });
});

describe('GitHub issues', () => {
  let post: FeedbackPost;

  it('opens an issue for a request', async () => {
    post = await submit('Add a copy button to code blocks', 'Every block, not just some.');
    const opened = await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${post.id}/issue`), {
      method: 'POST',
    });
    expect(opened.body.post.issue).toMatchObject({ number: 7 });
    expect(created[0]).toMatchObject({
      title: '[Request] Add a copy button to code blocks',
      labels: ['enhancement'],
    });
    expect(created[0]!.body).toContain('Votes: **0**');
  });

  it('refuses a second issue for the same request', async () => {
    const again = await owner.client.json<{ detail: string }>(api(`/feedback/${post.id}/issue`), {
      method: 'POST',
    });
    expect(again.status).toBe(409);
  });

  it('closes the issue and says why when the request ships', async () => {
    await decide(post.id, { status: 'shipped', note: 'In the December update.' });
    expect(commented.at(-1)).toMatchObject({ number: 7, body: 'This shipped.' });
    expect(states.at(-1)).toMatchObject({ number: 7, state: 'closed' });
  });

  it('marks the request shipped when GitHub closes the issue as completed', async () => {
    const other = await submit('A dark theme for the whole site');
    await owner.client.json(api(`/feedback/${other.id}/issue`), { method: 'POST' });
    const number = created.at(-1)!.number;

    const result = await deliver('issues', {
      action: 'closed',
      installation: { id: 42 },
      repository: { full_name: 'kestrel/docs' },
      sender: { login: 'maya' },
      issue: { number, state_reason: 'completed' },
    });
    expect(result.body.result).toBe('handled 1');
    const after = await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${other.id}`));
    expect(after.body.post.status).toBe('shipped');
    expect(after.body.post.decisionNote).toContain('completed');
  });

  it('declines the request when GitHub closes the issue as not planned', async () => {
    const other = await submit('A native mobile app');
    await owner.client.json(api(`/feedback/${other.id}/issue`), { method: 'POST' });
    const number = created.at(-1)!.number;

    await deliver('issues', {
      action: 'closed',
      installation: { id: 42 },
      repository: { full_name: 'kestrel/docs' },
      sender: { login: 'maya' },
      issue: { number, state_reason: 'not_planned' },
    });
    const after = await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${other.id}`));
    expect(after.body.post.status).toBe('declined');
  });

  it('puts a request back in the queue when the issue is reopened', async () => {
    const other = await submit('A native mobile app, again');
    await owner.client.json(api(`/feedback/${other.id}/issue`), { method: 'POST' });
    const number = created.at(-1)!.number;
    await deliver('issues', {
      action: 'closed',
      installation: { id: 42 },
      repository: { full_name: 'kestrel/docs' },
      sender: { login: 'maya' },
      issue: { number, state_reason: 'not_planned' },
    });
    await deliver('issues', {
      action: 'reopened',
      installation: { id: 42 },
      repository: { full_name: 'kestrel/docs' },
      sender: { login: 'maya' },
      issue: { number, state_reason: 'reopened' },
    });
    const after = await owner.client.json<{ post: FeedbackPost }>(api(`/feedback/${other.id}`));
    expect(after.body.post.status).toBe('open');
  });

  it('opens an issue by itself when the project asks for it', async () => {
    await settings({ githubIssues: true });
    const post = await submit('Show a table of contents on the right');
    expect(post.issue).not.toBeNull();
    expect(created.at(-1)!.title).toBe('[Request] Show a table of contents on the right');
    await settings({ githubIssues: false });
  });
});

describe('moderation', () => {
  it('keeps a new request out of sight until the team lets it through', async () => {
    await settings({ moderation: true });
    const before = (await reader().json<{ board: FeedbackBoard }>(`${DOCS}/_feedback.json`)).body.board
      .counts;
    const waiting = await submit('Something that needs a look first');
    expect(waiting.visible).toBe(false);

    const publicBoard = await reader().json<{ board: FeedbackBoard }>(`${DOCS}/_feedback.json`);
    expect(publicBoard.body.board.posts.some((p) => p.id === waiting.id)).toBe(false);
    // The totals do not count the request either: a reader is told nothing about the queue.
    expect(publicBoard.body.board.counts).toEqual(before);

    const queue = await board('?waiting=true');
    expect(queue.posts.some((p) => p.id === waiting.id)).toBe(true);
    expect(queue.counts.waiting).toBeGreaterThan(0);

    await owner.client.json(api(`/feedback/${waiting.id}`), { method: 'PATCH', json: { visible: true } });
    const after = await reader().json<{ board: FeedbackBoard }>(`${DOCS}/_feedback.json`);
    expect(after.body.board.posts.some((p) => p.id === waiting.id)).toBe(true);
    await settings({ moderation: false });
  });
});

describe('who may see the board', () => {
  it('answers a stranger with "not found" rather than "forbidden"', async () => {
    const outsider = await server.services.identity.createUser({
      email: 'nobody@elsewhere.example',
      name: 'Nobody',
    });
    await server.services.organizations.create('Elsewhere', outsider.id);
    const stranger = await server.signIn('nobody@elsewhere.example');
    const refused = await stranger.json(api('/feedback'));
    expect(refused.status).toBe(404);
  });

  it('gives a script the same board as JSON', async () => {
    const response = await reader().json<{
      board: FeedbackBoard;
      roadmap: RoadmapView;
      changelog: ChangelogEntry[];
    }>(`${DOCS}/_feedback.json`);
    expect(response.status).toBe(200);
    expect(response.body.board.posts.length).toBeGreaterThan(0);
    expect(response.body.roadmap.columns.map((c) => c.id)).toEqual(['now', 'next', 'later']);
    expect(response.body.changelog[0]!.title).toBe('December update');
    // The internal author key stays on the dashboard; a reader gets the display name only.
    const everyPost = [
      ...response.body.board.posts,
      ...response.body.roadmap.shipped,
      ...response.body.roadmap.columns.flatMap((column) => column.posts),
    ];
    expect(everyPost.length).toBeGreaterThan(0);
    for (const post of everyPost) expect(post).not.toHaveProperty('author');
    for (const entry of response.body.changelog) expect(entry).not.toHaveProperty('createdBy');
  });

  it('refuses a form posted from another site', async () => {
    const response = await reader().request(`${DOCS}/_feedback/vote`, {
      method: 'POST',
      body: 'post=x',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });
});
