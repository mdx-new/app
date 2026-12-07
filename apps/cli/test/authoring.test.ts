/**
 * The commands a person or a script uses to check and edit documentation: `docs validate`,
 * `docs links`, `docs coverage`, `docs stale`, `docs page`, `docs nav` and `docs changes`.
 *
 * They read and write a real folder, so each test builds a small site, runs the command the
 * way the command line would, and then looks at the files.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import {
  changesCommand,
  coverageCommand,
  linksCommand,
  navCommand,
  pageCommand,
  staleCommand,
  validateCommand,
} from '../src/commands/authoring.ts';
import { pullRequestCommand } from '../src/commands/pull-request.ts';
import { checkAgent, skillCommand } from '../src/commands/skill.ts';

let site: Fixture;
const printed: string[] = [];

const base = () => ({
  root: site.root,
  json: false,
  strict: false,
});

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    printed.push(args.map(String).join(' '));
  });
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    printed.push(args.map(String).join(' '));
  });
});

afterAll(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  printed.length = 0;
  site?.dispose();
  site = fixture({
    'docs.config.json': { name: 'Kestrel', url: 'https://docs.kestrel.example' },
    'docs/index.md': '# Welcome\n\nKestrel sends webhooks. See [install](/guide/install).\n',
    'docs/guide/_meta.json': { order: ['install', 'deploy'] },
    'docs/guide/install.md':
      '---\ndescription: How to install.\nsources: ["src/install.ts"]\n---\n\n# Install\n\n## Steps\n\nRun `npm install kestrel`.\n',
    'docs/guide/deploy.md': '# Deploy\n\nRun `kestrel deploy`.\n',
  });
});

const output = () => printed.join('\n');
const read = (file: string) => readFileSync(path.join(site.root, file), 'utf8');
const exists = (file: string) => existsSync(path.join(site.root, file));

describe('docs validate', () => {
  it('passes a site with no problems', async () => {
    expect(await validateCommand(base())).toBe(0);
    expect(output()).toContain('Checked 3 pages');
    expect(output()).toContain('No problems found');
  });

  it('fails on a link that leads nowhere, and names the file', async () => {
    site.write('docs/guide/deploy.md', '# Deploy\n\nSee [the api](/api/nothing).\n');
    expect(await validateCommand(base())).toBe(1);
    expect(output()).toContain('deploy.md');
    expect(output()).toContain('/api/nothing');
  });

  it('answers with JSON when asked', async () => {
    site.write('docs/guide/deploy.md', '# Deploy\n\nSee [the api](/api/nothing).\n');
    expect(await validateCommand({ ...base(), json: true })).toBe(1);
    const report = JSON.parse(printed.at(-1)!) as { brokenLinks: { target: string }[] };
    expect(report.brokenLinks[0]?.target).toBe('/api/nothing');
  });
});

describe('docs links', () => {
  it('says so when every link leads somewhere', async () => {
    expect(await linksCommand(base())).toBe(0);
    expect(output()).toContain('Every link leads somewhere');
  });

  it('lists only the broken ones', async () => {
    site.write('docs/guide/deploy.md', '# Deploy\n\nSee [the api](/api/nothing).\n');
    expect(await linksCommand(base())).toBe(1);
    expect(output()).toContain('1 broken link');
  });
});

describe('docs coverage', () => {
  it('reports the score and what is missing', async () => {
    expect(await coverageCommand(base())).toBe(0);
    expect(output()).toContain('Coverage');
    expect(output()).toContain('No description');
    expect(output()).toContain('/guide/deploy');
  });

  it('answers with JSON when asked', async () => {
    expect(await coverageCommand({ ...base(), json: true })).toBe(0);
    const report = JSON.parse(printed.at(-1)!) as {
      pages: number;
      score: number;
      missingDescription: string[];
    };
    expect(report.pages).toBe(3);
    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.score).toBeLessThanOrEqual(1);
    expect(report.missingDescription).toContain('/guide/deploy');
  });
});

describe('docs stale', () => {
  it('finds the page that names a changed file', async () => {
    expect(await staleCommand(['src/install.ts'], base())).toBe(1);
    expect(output()).toContain('/guide/install');
    expect(output()).toContain('src/install.ts');
  });

  it('says nothing is stale when no page names the file', async () => {
    expect(await staleCommand(['src/other.ts'], base())).toBe(0);
    expect(output()).toContain('No page mentions those files');
  });

  it('asks for a file when given none', async () => {
    expect(await staleCommand([], base())).toBe(1);
    expect(output()).toContain('Give the files that changed');
  });
});

describe('docs page', () => {
  it('proposes a new page without writing it', async () => {
    const code = await pageCommand('create', ['/guide/upgrade'], {
      ...base(),
      title: 'Upgrade',
      body: '# Upgrade\n\nRun the upgrade.\n',
    });
    expect(code).toBe(0);
    expect(exists('docs/guide/upgrade.md')).toBe(false);
    expect(exists('docs/guide/upgrade.mdx')).toBe(false);
    expect(output()).toContain('Proposed as');
    expect(output()).toContain('+');
  });

  it('writes the page when asked to apply', async () => {
    const code = await pageCommand('create', ['/guide/upgrade'], {
      ...base(),
      title: 'Upgrade',
      body: '# Upgrade\n\nRun the upgrade.\n',
      apply: true,
    });
    expect(code).toBe(0);
    expect(read('docs/guide/upgrade.mdx')).toContain('title: Upgrade');
    expect(output()).toContain('Written');
  });

  it('writes nothing on a dry run', async () => {
    const code = await pageCommand('create', ['/guide/upgrade'], {
      ...base(),
      title: 'Upgrade',
      body: '# Upgrade\n',
      dryRun: true,
    });
    expect(code).toBe(0);
    expect(exists('docs/guide/upgrade.mdx')).toBe(false);
    expect(exists('.docs-changes')).toBe(false);
  });

  it('changes a page and keeps its front matter', async () => {
    const code = await pageCommand('update', ['/guide/install'], {
      ...base(),
      body: '# Install\n\n## Steps\n\nRun `pnpm add kestrel`.\n',
      apply: true,
    });
    expect(code).toBe(0);
    const text = read('docs/guide/install.md');
    expect(text).toContain('description: How to install.');
    expect(text).toContain('pnpm add kestrel');
  });

  it('moves a page and its sidebar entry together', async () => {
    const code = await pageCommand('move', ['/guide/install', '/setup/install'], {
      ...base(),
      apply: true,
    });
    expect(code).toBe(0);
    expect(exists('docs/guide/install.md')).toBe(false);
    expect(read('docs/setup/install.md')).toContain('# Install');
    expect(read('docs/guide/_meta.json')).not.toContain('install');
    expect(read('docs/setup/_meta.json')).toContain('install');
  });

  it('removes a page and its sidebar entry', async () => {
    const code = await pageCommand('delete', ['/guide/deploy'], { ...base(), apply: true });
    expect(code).toBe(0);
    expect(exists('docs/guide/deploy.md')).toBe(false);
    expect(read('docs/guide/_meta.json')).not.toContain('deploy');
  });

  it('refuses a page that already exists', async () => {
    await expect(
      pageCommand('create', ['/guide/install'], { ...base(), title: 'Install', body: '# Install\n' }),
    ).rejects.toThrow('already exists');
  });

  it('needs a title for a new page', async () => {
    await expect(pageCommand('create', ['/guide/upgrade'], base())).rejects.toThrow('needs a title');
  });
});

describe('docs nav', () => {
  it('sets the order of a folder', async () => {
    const code = await navCommand('set', ['guide'], {
      ...base(),
      order: 'deploy,install',
      apply: true,
    });
    expect(code).toBe(0);
    expect(JSON.parse(read('docs/guide/_meta.json'))).toEqual({ order: ['deploy', 'install'] });
  });

  it('creates the file when the folder has no order yet', async () => {
    const code = await navCommand('set', ['setup'], { ...base(), order: 'install', apply: true });
    expect(code).toBe(0);
    expect(JSON.parse(read('docs/setup/_meta.json'))).toEqual({ order: ['install'] });
  });

  it('takes one name out and leaves the rest', async () => {
    const code = await navCommand('set', ['guide'], { ...base(), remove: 'install', apply: true });
    expect(code).toBe(0);
    expect(JSON.parse(read('docs/guide/_meta.json'))).toEqual({ order: ['deploy'] });
  });

  it('needs something to do', async () => {
    await expect(navCommand('set', ['guide'], base())).rejects.toThrow('Usage');
  });
});

describe('docs changes', () => {
  it('lists, shows, applies and rejects proposals', async () => {
    await pageCommand('create', ['/guide/upgrade'], {
      ...base(),
      title: 'Upgrade',
      body: '# Upgrade\n',
    });
    printed.length = 0;
    expect(await changesCommand('list', [], base())).toBe(0);
    expect(output()).toContain('Create /guide/upgrade');
    const id = /change_[A-Za-z0-9_]+/.exec(output())?.[0];
    expect(id).toBeDefined();

    printed.length = 0;
    expect(await changesCommand('show', [id!], base())).toBe(0);
    expect(output()).toContain('create docs/guide/upgrade.mdx');

    printed.length = 0;
    expect(await changesCommand('apply', [id!], base())).toBe(0);
    expect(output()).toContain('Applied');
    expect(exists('docs/guide/upgrade.mdx')).toBe(true);
  });

  it('leaves the folder alone when a proposal is rejected', async () => {
    await pageCommand('create', ['/guide/upgrade'], {
      ...base(),
      title: 'Upgrade',
      body: '# Upgrade\n',
    });
    printed.length = 0;
    await changesCommand('list', [], base());
    const id = /change_[A-Za-z0-9_]+/.exec(output())?.[0] ?? '';
    expect(id).not.toBe('');
    printed.length = 0;
    expect(await changesCommand('reject', [id], base())).toBe(0);
    expect(output()).toContain('Nothing was written');
    expect(exists('docs/guide/upgrade.mdx')).toBe(false);
  });

  it('says when nothing is waiting', async () => {
    expect(await changesCommand('list', [], base())).toBe(0);
    expect(output()).toContain('No changes are waiting');
  });
});

describe('docs pr', () => {
  const answer = (status: number, body: unknown) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    const fetch = ((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return fake();
    }) as unknown as typeof globalThis.fetch;
    return { fetch, calls };
  };

  it('asks the server to open a pull request and prints where it is', async () => {
    const { fetch, calls } = answer(200, {
      number: 12,
      url: 'https://github.example/kestrel/docs/pull/12',
      branch: 'docs/add-retries-abc123',
      commit: 'abcdef1234567890',
      files: 2,
    });
    printed.length = 0;
    const code = await pullRequestCommand({
      changeId: 'change_abc',
      server: 'https://docs.example.com',
      project: 'proj_1',
      token: 'docs_deploy_x',
      fetch,
    });
    expect(code).toBe(0);
    expect(calls[0]!.url).toBe(
      'https://docs.example.com/api/v1/projects/proj_1/changes/change_abc/pull-request',
    );
    expect(calls[0]!.init.method).toBe('POST');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer docs_deploy_x');
    expect(output()).toContain('https://github.example/kestrel/docs/pull/12');
    expect(output()).toContain('2 file(s)');
  });

  it('repeats the reason the server gave', async () => {
    const { fetch } = answer(409, {
      detail: 'This project is not connected through the GitHub App, so a pull request cannot be opened.',
    });
    await expect(
      pullRequestCommand({
        changeId: 'change_abc',
        server: 'https://docs.example.com',
        project: 'proj_1',
        token: 'docs_deploy_x',
        fetch,
      }),
    ).rejects.toThrow('not connected through the GitHub App');
  });

  it('asks which change when none was given', async () => {
    const { fetch, calls } = answer(200, {});
    await expect(
      pullRequestCommand({
        changeId: ' ',
        server: 'https://docs.example.com',
        project: 'proj_1',
        token: 'docs_deploy_x',
        fetch,
      }),
    ).rejects.toThrow('Which change');
    expect(calls).toHaveLength(0);
  });

  it('says what is missing instead of calling anything', async () => {
    const { fetch, calls } = answer(200, {});
    await expect(
      pullRequestCommand({ changeId: 'change_abc', server: 'https://docs.example.com', fetch }),
    ).rejects.toThrow('needs a server, a project and a token');
    expect(calls).toHaveLength(0);
  });

  it('refuses an address that would send the token in the clear', async () => {
    const { fetch } = answer(200, {});
    await expect(
      pullRequestCommand({
        changeId: 'change_abc',
        server: 'http://docs.example.com',
        project: 'proj_1',
        token: 'docs_deploy_x',
        fetch,
      }),
    ).rejects.toThrow('https://');
  });
});

describe('docs skill', () => {
  const install = (agent: 'claude' | 'codex' | 'all', existing?: string) => {
    const written = new Map<string, string>();
    if (existing !== undefined) site.write('AGENTS.md', existing);
    return {
      written,
      run: () =>
        skillCommand({
          root: site.root,
          name: 'Kestrel',
          contentDir: 'docs',
          install: true,
          agent,
          write: (file, content) => written.set(path.relative(site.root, file), content),
        }),
    };
  };

  it('prints the skill without writing anything', async () => {
    printed.length = 0;
    expect(
      await skillCommand({
        root: site.root,
        name: 'Kestrel',
        contentDir: 'docs',
        install: false,
        agent: 'all',
      }),
    ).toBe(0);
    expect(output()).toContain('name: kestrel-authoring');
    expect(exists('.claude/skills/kestrel-authoring/SKILL.md')).toBe(false);
  });

  it('writes the skill where Claude Code looks', async () => {
    const { written, run } = install('claude');
    expect(await run()).toBe(0);
    const file = written.get(path.join('.claude', 'skills', 'kestrel-authoring', 'SKILL.md'));
    expect(file).toContain('name: kestrel-authoring');
    expect(file).toContain('npx docs mcp --write');
  });

  it('adds a Documentation section to an AGENTS.md that has none', async () => {
    const { written, run } = install('codex', '# Kestrel\n\nRun the tests with pnpm test.\n');
    expect(await run()).toBe(0);
    const file = written.get('AGENTS.md')!;
    expect(file).toContain('Run the tests with pnpm test.');
    expect(file).toContain('## Documentation');
  });

  it('leaves an AGENTS.md that already explains the documentation alone', async () => {
    const existing = '# Kestrel\n\n## Documentation\n\nWritten by hand.\n';
    const { written, run } = install('codex', existing);
    expect(await run()).toBe(0);
    expect(written.has('AGENTS.md')).toBe(false);
    expect(output()).toContain('left alone');
  });

  it('refuses an agent it does not know', () => {
    expect(() => checkAgent('cursor')).toThrow('claude, codex or all');
    expect(checkAgent(undefined)).toBe('all');
  });
});
