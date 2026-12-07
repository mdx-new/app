/**
 * The GitHub calls a pull request needs, checked against a fake GitHub.
 *
 * The fake answers by path, so each test can see exactly which requests were made and in
 * what order. That matters here because writing several files as one commit is four calls,
 * and getting the order wrong leaves a branch pointing at a half-written tree.
 */
import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createGitHubApp, GitHubError } from '../src/github.ts';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

let calls: Call[] = [];
let answers: Record<string, { status: number; body: unknown }> = {};

/** A fetch that answers from `answers`, keyed by "METHOD /path". */
const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ method, url: `${url.pathname}${url.search}`, body });
  const answer = answers[`${method} ${url.pathname}`] ?? { status: 404, body: { message: 'Not Found' } };
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;

const app = () =>
  createGitHubApp({
    apiUrl: 'https://api.github.example',
    appId: '1234',
    privateKey,
    fetch: fakeFetch,
  });

beforeEach(() => {
  calls = [];
  answers = {
    'POST /app/installations/7/access_tokens': {
      status: 201,
      body: { token: 'ghs_test', expires_at: new Date(Date.now() + 3_600_000).toISOString() },
    },
  };
});

describe('branchHead', () => {
  it('answers with the commit the branch points at', async () => {
    answers['GET /repos/acme/docs/git/ref/heads/main'] = {
      status: 200,
      body: { object: { sha: 'abc123' } },
    };
    expect(await app().branchHead('7', 'acme/docs', 'main')).toBe('abc123');
  });

  it('answers null when the branch does not exist', async () => {
    expect(await app().branchHead('7', 'acme/docs', 'docs/missing')).toBeNull();
  });

  it('passes other failures on', async () => {
    answers['GET /repos/acme/docs/git/ref/heads/main'] = { status: 500, body: { message: 'boom' } };
    await expect(app().branchHead('7', 'acme/docs', 'main')).rejects.toThrow(GitHubError);
  });
});

describe('createBranch', () => {
  it('starts the branch at the tip of another one', async () => {
    answers['GET /repos/acme/docs/git/ref/heads/main'] = {
      status: 200,
      body: { object: { sha: 'abc123' } },
    };
    answers['POST /repos/acme/docs/git/refs'] = { status: 201, body: { ref: 'refs/heads/docs/x' } };
    await app().createBranch('7', 'acme/docs', 'docs/x', 'main');
    const created = calls.find((call) => call.method === 'POST' && call.url.endsWith('/git/refs'));
    expect(created?.body).toEqual({ ref: 'refs/heads/docs/x', sha: 'abc123' });
  });

  it('refuses when the branch to start from is missing', async () => {
    await expect(app().createBranch('7', 'acme/docs', 'docs/x', 'nope')).rejects.toThrow(
      'There is no branch called nope',
    );
  });
});

describe('commitFiles', () => {
  beforeEach(() => {
    answers['GET /repos/acme/docs/git/ref/heads/docs/x'] = {
      status: 200,
      body: { object: { sha: 'head1' } },
    };
    answers['GET /repos/acme/docs/git/commits/head1'] = {
      status: 200,
      body: { tree: { sha: 'tree1' } },
    };
    answers['POST /repos/acme/docs/git/blobs'] = { status: 201, body: { sha: 'blob1' } };
    answers['POST /repos/acme/docs/git/trees'] = { status: 201, body: { sha: 'tree2' } };
    answers['POST /repos/acme/docs/git/commits'] = { status: 201, body: { sha: 'commit2' } };
    answers['PATCH /repos/acme/docs/git/refs/heads/docs/x'] = { status: 200, body: {} };
  });

  it('writes every file in one commit and moves the branch to it', async () => {
    const result = await app().commitFiles('7', 'acme/docs', {
      branch: 'docs/x',
      message: 'Add two pages',
      files: [
        { path: 'docs/a.md', content: '# A\n' },
        { path: 'docs/b.md', content: '# B\n' },
      ],
    });
    expect(result.commit).toBe('commit2');

    const blobs = calls.filter((call) => call.url.endsWith('/git/blobs'));
    expect(blobs).toHaveLength(2);
    expect(blobs[0]?.body).toEqual({ content: '# A\n', encoding: 'utf-8' });

    const tree = calls.find((call) => call.url.endsWith('/git/trees'));
    expect(tree?.body).toEqual({
      base_tree: 'tree1',
      tree: [
        { path: 'docs/a.md', mode: '100644', type: 'blob', sha: 'blob1' },
        { path: 'docs/b.md', mode: '100644', type: 'blob', sha: 'blob1' },
      ],
    });

    const commit = calls.find((call) => call.url.endsWith('/git/commits') && call.method === 'POST');
    expect(commit?.body).toEqual({ message: 'Add two pages', tree: 'tree2', parents: ['head1'] });

    const moved = calls.find((call) => call.method === 'PATCH');
    expect(moved?.body).toEqual({ sha: 'commit2', force: false });
  });

  it('removes a file by writing a tree entry with no content', async () => {
    await app().commitFiles('7', 'acme/docs', {
      branch: 'docs/x',
      message: 'Remove a page',
      files: [{ path: 'docs/gone.md', content: null }],
    });
    expect(calls.some((call) => call.url.endsWith('/git/blobs'))).toBe(false);
    const tree = calls.find((call) => call.url.endsWith('/git/trees'));
    expect(tree?.body).toEqual({
      base_tree: 'tree1',
      tree: [{ path: 'docs/gone.md', mode: '100644', type: 'blob', sha: null }],
    });
  });

  it('refuses an empty commit', async () => {
    await expect(
      app().commitFiles('7', 'acme/docs', { branch: 'docs/x', message: 'Nothing', files: [] }),
    ).rejects.toThrow('nothing to commit');
  });
});

describe('openPullRequest', () => {
  it('opens one and answers with where it is', async () => {
    answers['POST /repos/acme/docs/pulls'] = {
      status: 201,
      body: { number: 12, html_url: 'https://github.example/acme/docs/pull/12' },
    };
    const pull = await app().openPullRequest('7', 'acme/docs', {
      title: 'Add two pages',
      body: 'Why',
      head: 'docs/x',
      base: 'main',
    });
    expect(pull).toEqual({ number: 12, url: 'https://github.example/acme/docs/pull/12' });
    const sent = calls.find((call) => call.url.endsWith('/pulls'));
    expect(sent?.body).toEqual({ title: 'Add two pages', body: 'Why', head: 'docs/x', base: 'main' });
  });

  it('answers with the pull request already open for that branch', async () => {
    answers['POST /repos/acme/docs/pulls'] = { status: 422, body: { message: 'already exists' } };
    answers['GET /repos/acme/docs/pulls'] = {
      status: 200,
      body: [{ number: 9, html_url: 'https://github.example/acme/docs/pull/9' }],
    };
    const pull = await app().openPullRequest('7', 'acme/docs', {
      title: 'Add two pages',
      body: 'Why',
      head: 'docs/x',
      base: 'main',
    });
    expect(pull.number).toBe(9);
    const lookup = calls.find((call) => call.method === 'GET' && call.url.includes('/pulls?'));
    expect(lookup?.url).toContain('head=acme%3Adocs%2Fx');
  });
});
