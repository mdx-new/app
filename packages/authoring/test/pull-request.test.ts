/**
 * Turning a change set into a pull request, checked against a fake GitHub.
 *
 * The fake records what it was asked to do, so these tests can check the branch name, the
 * commit contents and the description a reviewer will read, without any network.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Fixture, fixture } from '../../engine/test/fixture.ts';
import { changeSet } from '../src/changeset.ts';
import {
  branchName,
  openChangePullRequest,
  type PullRequestFile,
  type PullRequestPort,
  planPullRequest,
} from '../src/pull-request.ts';
import { fileWorkspace } from '../src/workspace.ts';

let site: Fixture;

beforeAll(() => {
  site = fixture({
    'docs.config.json': { name: 'Kestrel' },
    'docs/index.md': '# Welcome\n',
    'docs/guide/install.md': '# Install\n\nRun the installer.\n',
  });
});

afterAll(() => {
  site.dispose();
});

beforeEach(() => {
  site.write('docs/index.md', '# Welcome\n');
  site.write('docs/guide/install.md', '# Install\n\nRun the installer.\n');
});

/** A port that remembers every call and answers as GitHub would. */
function fakePort(options: { branchExists?: boolean } = {}) {
  const calls: { what: string; value: unknown }[] = [];
  const port: PullRequestPort = {
    async branchHead(branch) {
      calls.push({ what: 'branchHead', value: branch });
      return options.branchExists ? 'head1' : null;
    },
    async createBranch(branch, from) {
      calls.push({ what: 'createBranch', value: { branch, from } });
    },
    async commitFiles(input) {
      calls.push({ what: 'commitFiles', value: input });
      return { commit: 'commit1' };
    },
    async openPullRequest(input) {
      calls.push({ what: 'openPullRequest', value: input });
      return { number: 7, url: 'https://github.example/acme/docs/pull/7' };
    },
  };
  return { port, calls };
}

const workspace = () => fileWorkspace(site.root);

describe('branchName', () => {
  it('turns the title into a readable branch', () => {
    const set = changeSet({
      title: 'Fix the broken links',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    expect(branchName(set)).toMatch(/^docs\/fix-the-broken-links-[a-z0-9]+$/);
  });

  it('stays short and safe for a long title', () => {
    const set = changeSet({
      title: 'Rewrite every page about webhooks, retries, signatures and errors',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    const name = branchName(set);
    expect(name.length).toBeLessThan(70);
    expect(name).toMatch(/^docs\/[a-z0-9-]+$/);
  });
});

describe('planPullRequest', () => {
  it('lists the files and the notes a reviewer needs', async () => {
    const set = changeSet({
      title: 'Add a page about retries',
      summary: 'Explains how retries work.',
      operations: [{ kind: 'create', path: 'docs/guide/retries.md', content: '# Retries\n' }],
      notes: ['Two pages link to the old address.'],
    });
    const plan = await planPullRequest(workspace(), set, { base: 'main' });
    expect(plan.base).toBe('main');
    expect(plan.title).toBe('Add a page about retries');
    expect(plan.files).toEqual([{ path: 'docs/guide/retries.md', content: '# Retries\n' }]);
    expect(plan.body).toContain('Explains how retries work.');
    expect(plan.body).toContain('`docs/guide/retries.md` (written)');
    expect(plan.body).toContain('Two pages link to the old address.');
    expect(plan.body).toContain('proposed by an agent');
  });

  it('turns a move into a removal and a new file', async () => {
    const set = changeSet({
      title: 'Move install',
      operations: [{ kind: 'move', from: 'docs/guide/install.md', to: 'docs/setup/install.md' }],
    });
    const plan = await planPullRequest(workspace(), set, { base: 'main' });
    expect(plan.files).toEqual([
      { path: 'docs/guide/install.md', content: null },
      { path: 'docs/setup/install.md', content: '# Install\n\nRun the installer.\n' },
    ]);
    expect(plan.body).toContain('(removed)');
  });

  it('takes a title and a footer when given', async () => {
    const set = changeSet({
      title: 'Original',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    const plan = await planPullRequest(workspace(), set, {
      base: 'main',
      title: 'Better title',
      footer: 'Requested by Maya.',
    });
    expect(plan.title).toBe('Better title');
    expect(plan.body).toContain('Requested by Maya.');
  });

  it('needs a base branch', async () => {
    const set = changeSet({
      title: 'Add',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    await expect(planPullRequest(workspace(), set, { base: ' ' })).rejects.toThrow('base branch');
  });

  it('writes paths under the folder the site is in', async () => {
    const set = changeSet({
      title: 'Add a page',
      operations: [{ kind: 'create', path: 'docs/guide/retries.md', content: '# Retries\n' }],
    });
    const plan = await planPullRequest(workspace(), set, { base: 'main', prefix: '/site/' });
    expect(plan.files).toEqual([{ path: 'site/docs/guide/retries.md', content: '# Retries\n' }]);
    expect(plan.body).toContain('`site/docs/guide/retries.md` (written)');
  });
});

describe('openChangePullRequest', () => {
  it('creates the branch, commits the files and opens the pull request', async () => {
    const set = changeSet({
      title: 'Add a page about retries',
      operations: [{ kind: 'create', path: 'docs/guide/retries.md', content: '# Retries\n' }],
    });
    const { port, calls } = fakePort();
    const result = await openChangePullRequest(port, workspace(), set, { base: 'main' });

    expect(result).toEqual({
      number: 7,
      url: 'https://github.example/acme/docs/pull/7',
      branch: branchName(set),
      commit: 'commit1',
      files: 1,
    });
    expect(calls.map((call) => call.what)).toEqual([
      'branchHead',
      'createBranch',
      'commitFiles',
      'openPullRequest',
    ]);
    expect(calls[1]?.value).toEqual({ branch: branchName(set), from: 'main' });
    const commit = calls[2]?.value as { message: string; files: PullRequestFile[] };
    expect(commit.message).toBe('Add a page about retries');
    expect(commit.files).toHaveLength(1);
  });

  it('adds to the branch when it already exists', async () => {
    const set = changeSet({
      title: 'Add a page',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    const { port, calls } = fakePort({ branchExists: true });
    await openChangePullRequest(port, workspace(), set, { base: 'main' });
    expect(calls.map((call) => call.what)).toEqual(['branchHead', 'commitFiles', 'openPullRequest']);
  });

  it('uses the branch it was given', async () => {
    const set = changeSet({
      title: 'Add a page',
      operations: [{ kind: 'create', path: 'docs/a.md', content: '# A\n' }],
    });
    const { port, calls } = fakePort();
    const result = await openChangePullRequest(port, workspace(), set, {
      base: 'main',
      branch: 'docs/hand-made',
    });
    expect(result.branch).toBe('docs/hand-made');
    expect(calls[1]?.value).toEqual({ branch: 'docs/hand-made', from: 'main' });
  });
});
