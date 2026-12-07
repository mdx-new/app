/** Fetching a repository safely, and checking that GitHub really sent a message. */
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkout, checkRemote, isBranchName, remoteHead, verifyWebhook } from '../src/index.ts';

let folder: string;
let origin: string;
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
      'user.name=A',
      '-c',
      'user.email=a@example.com',
      ...args,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();

beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'docs-git-'));
  origin = path.join(folder, 'origin');
  mkdirSync(origin);
  git('init', '--quiet', '--initial-branch=main');
  writeFileSync(path.join(origin, 'page.md'), 'first');
  // A link pointing out of the repository, as a hostile repository might contain.
  symlinkSync('/etc/hosts', path.join(origin, 'hosts.md'));
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const fetch = (workDir: string, commit?: string) =>
  checkout(
    { remote: { url: origin }, branch: 'main', commit, cacheDir: path.join(folder, 'cache'), workDir },
    { allowLocal: true },
  );

describe('checking out', () => {
  it('gets the newest commit, and later only what changed', async () => {
    const work = path.join(folder, 'work');
    const first = await fetch(work);
    expect(first.commit).toBe(await remoteHead({ url: origin }, 'main', { allowLocal: true }));
    writeFileSync(path.join(origin, 'page.md'), 'second');
    git('commit', '--quiet', '-am', 'second');
    await fetch(work);
    expect(readFileSync(path.join(work, 'page.md'), 'utf8')).toBe('second');
    await fetch(work, first.commit);
    expect(readFileSync(path.join(work, 'page.md'), 'utf8')).toBe('first');
  });

  it('never creates a symbolic link from the repository', async () => {
    const work = path.join(folder, 'work');
    await fetch(work);
    expect(lstatSync(path.join(work, 'hosts.md')).isSymbolicLink()).toBe(false);
    expect(readFileSync(path.join(work, 'hosts.md'), 'utf8')).toBe('/etc/hosts');
  });

  it('says clearly what is wrong', async () => {
    await expect(remoteHead({ url: origin }, 'nope', { allowLocal: true })).rejects.toThrow('no branch');
    await expect(remoteHead({ url: origin }, 'main')).rejects.toThrow('https://');
    expect(existsSync(path.join(folder, 'never'))).toBe(false);
  });
});

describe('what is allowed', () => {
  it('only takes https addresses without passwords, unless local folders are allowed', () => {
    expect(() => checkRemote('https://example.com/a/b.git')).not.toThrow();
    for (const bad of [
      'http://example.com/a',
      'ssh://example.com/a',
      'ext::sh -c id',
      'file:///tmp/a',
      '/tmp/a',
      'https://u:p@example.com/a',
    ]) {
      expect(() => checkRemote(bad), bad).toThrow();
    }
  });

  it('refuses branch names that could be read as options or paths', () => {
    expect(isBranchName('main')).toBe(true);
    expect(isBranchName('feat/new-page_2')).toBe(true);
    for (const bad of ['-upload-pack=x', 'a..b', 'a b', '/a', 'a/', 'a.lock', 'a:b', '']) {
      expect(isBranchName(bad), bad).toBe(false);
    }
  });

  it('accepts a webhook only with the right signature', () => {
    const body = Buffer.from('{"ok":true}');
    const good = `sha256=${createHmac('sha256', 'shh').update(body).digest('hex')}`;
    expect(verifyWebhook('shh', body, good)).toBe(true);
    expect(verifyWebhook('other', body, good)).toBe(false);
    expect(verifyWebhook('shh', Buffer.from('{"ok":false}'), good)).toBe(false);
    expect(verifyWebhook('shh', body, undefined)).toBe(false);
  });
});
