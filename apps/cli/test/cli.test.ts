/** The command-line tool, used the way a person would: start a project, then build it. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { dev, preview, run } from '../src/index.ts';

let folder: string;
let root: string;
const printed: string[] = [];
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const cli = (...args: string[]) => run([...args, '--root', root]);

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation((...values) => void printed.push(values.join(' ')));
  vi.stubEnv('INIT_CWD', undefined);
  folder = mkdtempSync(path.join(tmpdir(), 'docs-cli-'));
  root = path.join(folder, 'my-product');
  await run(['init', root, '--ci', 'github']);
});

afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

describe('docs init', () => {
  it('writes a project with settings, pages, schemas and agent notes', () => {
    expect(JSON.parse(read('docs.config.json')).name).toBe('My product');
    for (const file of ['docs/index.mdx', 'AGENTS.md', '.github/workflows/docs.yml', '.schemas/theme.json']) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
    }
    expect(JSON.parse(read('.schemas/config.json')).properties).toHaveProperty('audiences');
    expect(read('.gitignore')).toContain('.env*');
  });

  it('never overwrites what is already there', async () => {
    writeFileSync(path.join(root, 'AGENTS.md'), 'mine');
    await run(['init', root]);
    expect(read('AGENTS.md')).toBe('mine');
    expect(read('.gitignore').match(/dist\//g)).toHaveLength(1);
  });

  it('produces a project with no problems at all', async () => {
    expect(await cli('check', '--strict')).toBe(0);
    expect(await cli('build', '--strict')).toBe(0);
    expect(read('dist/site/quickstart/index.html')).toContain('class="docs-steps"');
    expect(read('dist/site/llms.txt')).toContain('Quickstart');
  });
});

describe('adding things', () => {
  it('creates each kind of page, and the project still checks cleanly', async () => {
    for (const type of ['tutorial', 'how-to', 'reference', 'explanation']) {
      expect(await cli('new', type, `guides/${type}`)).toBe(0);
      expect(read(`docs/guides/${type}.mdx`)).toContain(`pageType: ${type}`);
    }
    expect(await cli('check', '--strict')).toBe(0);
    await expect(cli('new', 'how-to', 'guides/how-to')).rejects.toThrow('already exists');
    await expect(cli('new', 'how-to', '../../outside')).rejects.toThrow('outside');
  });

  it('ejects every layout part into a working replacement', async () => {
    for (const part of ['Navbar', 'Sidebar', 'Toc', 'Footer', 'Search']) {
      expect(await cli('eject', part)).toBe(0);
    }
    expect(await cli('build', '--strict')).toBe(0);
    expect(read('dist/site/quickstart/index.html')).toContain('Home</a>');
    rmSync(path.join(root, 'theme'), { recursive: true });
  });

  it('pins an older version of a page', async () => {
    const config = JSON.parse(read('docs.config.json'));
    writeFileSync(
      path.join(root, 'docs.config.json'),
      JSON.stringify({ ...config, versions: [{ id: 'v2' }, { id: 'v1' }] }),
    );
    expect(await cli('version', 'pin', 'v1', 'quickstart')).toBe(0);
    expect(read('docs/_versions/v1/quickstart.mdx')).toBe(read('docs/quickstart.mdx'));
    await expect(cli('version', 'pin', 'v2', 'quickstart')).rejects.toThrow('newest');
  });
});

describe('finding mistakes', () => {
  it('fails on a broken link and says where', async () => {
    writeFileSync(path.join(root, 'docs/broken.md'), '# Broken\n\n[gone](/does-not-exist)\n');
    expect(await cli('check')).toBe(1);
    expect(printed.join('\n')).toContain('docs/broken.md');
    rmSync(path.join(root, 'docs/broken.md'));
  });

  it('suggests a redirect when a page moves', async () => {
    expect(await cli('build')).toBe(0);
    const content = read('docs/guides/reference.mdx');
    rmSync(path.join(root, 'docs/guides/reference.mdx'));
    writeFileSync(path.join(root, 'docs/guides/settings.mdx'), content);
    printed.length = 0;
    await cli('check');
    expect(printed.join('\n')).toContain('/guides/reference /guides/settings');
  });

  it('refuses to deploy without a server, and never sends a token unencrypted', async () => {
    await expect(cli('deploy')).rejects.toThrow('DOCS_SERVER_URL');
    vi.stubEnv('DOCS_SERVER_URL', 'http://docs.example.com');
    vi.stubEnv('DOCS_PROJECT', 'p');
    vi.stubEnv('DOCS_TOKEN', 'deploy_x');
    await expect(cli('deploy')).rejects.toThrow('https://');
  });
});

describe('previewing', () => {
  it('serves the built site like a good static host', async () => {
    writeFileSync(path.join(root, 'redirects.txt'), '/start /quickstart\n');
    expect(await cli('build')).toBe(0);
    const server = await preview({ outDir: path.join(root, 'dist'), port: 0, host: '127.0.0.1' });
    const get = (route: string, headers: HeadersInit = {}) =>
      fetch(`http://127.0.0.1:${server.port}${route}`, { headers, redirect: 'manual' });
    try {
      expect((await get('/quickstart')).status).toBe(200);
      expect((await get('/quickstart', { accept: 'text/markdown' })).headers.get('content-type')).toContain(
        'markdown',
      );
      expect((await get('/start')).headers.get('location')).toBe('/quickstart');
      expect((await get('/nope')).status).toBe(404);
      expect((await get('/%2e%2e/%2e%2e/docs.config.json')).status).toBe(404);
    } finally {
      server.close();
    }
  });

  it('rebuilds when a file changes', async () => {
    let builds = 0;
    const server = await dev({ root, port: 0, host: '127.0.0.1', onBuild: () => builds++ });
    const page = () => fetch(`http://127.0.0.1:${server.port}/quickstart`).then((r) => r.text());
    try {
      const edited = `${read('docs/quickstart.mdx')}\nFreshly typed.\n`;
      // Saved again until seen: a file watcher can miss a change made the instant it starts.
      await vi.waitFor(
        async () => {
          writeFileSync(path.join(root, 'docs/quickstart.mdx'), edited);
          expect(await page()).toContain('Freshly typed.');
        },
        { timeout: 20_000, interval: 500 },
      );
      expect(builds).toBeGreaterThan(1);
    } finally {
      server.close();
    }
  }, 30_000);
});

describe('building for a path', () => {
  it('puts every address under the path, and does not reuse pages built without it', async () => {
    expect(await cli('build', '--strict')).toBe(0);
    expect(read('dist/site/index.html')).not.toContain('href="/docs/');
    // The same project built for a path: pages cached by the build above must be redone,
    // or they would keep the old addresses.
    expect(await cli('build', '--strict', '--base', '/docs')).toBe(0);
    expect(read('dist/site/index.html')).toContain('href="/docs/quickstart"');
    expect(read('dist/site/quickstart/index.html')).toContain('href="/docs/guides/explanation"');
    expect(read('dist/site/quickstart/index.html')).not.toContain('href="/guides/explanation"');
    await expect(cli('build', '--base', 'docs')).rejects.toThrow('Use a path such as /docs');
    // Back to the plain build for anything that runs after this.
    expect(await cli('build', '--strict')).toBe(0);
  }, 30_000);
});

describe('docs version', () => {
  it('says which version is running, without a project', async () => {
    printed.length = 0;
    expect(await run(['version'])).toBe(0);
    expect(printed.join('')).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe('themes as folders', () => {
  const shared = () => path.join(folder, 'nice-theme');

  it('adds a theme folder, and replaces one only when forced', async () => {
    mkdirSync(shared(), { recursive: true });
    writeFileSync(path.join(shared(), 'theme.json'), JSON.stringify({ preset: 'meadow' }));
    writeFileSync(path.join(shared(), 'extra.css'), '.extra {}');
    expect(await cli('theme', 'add', shared())).toBe(0);
    expect(JSON.parse(read('theme/theme.json')).preset).toBe('meadow');
    expect(read('theme/extra.css')).toBe('.extra {}');
    await expect(cli('theme', 'add', shared())).rejects.toThrow('--force');
    writeFileSync(path.join(shared(), 'theme.json'), JSON.stringify({ preset: 'graphite' }));
    expect(await cli('theme', 'add', shared(), '--force')).toBe(0);
    expect(JSON.parse(read('theme/theme.json')).preset).toBe('graphite');
    expect(await cli('build')).toBe(0);
  });

  it('writes the current theme out as a folder others can copy', async () => {
    const out = path.join(folder, 'shared-theme');
    expect(await cli('theme', 'eject', out)).toBe(0);
    expect(JSON.parse(readFileSync(path.join(out, 'theme.json'), 'utf8')).preset).toBe('graphite');
    expect(readFileSync(path.join(out, 'extra.css'), 'utf8')).toBe('.extra {}');
    await expect(cli('theme', 'eject', out)).rejects.toThrow('--force');
    expect(await cli('theme', 'eject', out, '--force')).toBe(0);
    rmSync(path.join(root, 'theme'), { recursive: true });
  });
});
