/** The whole build, from a folder of files to a website and a bundle. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { manifestHashes, manifestSchema } from '@mdxnew/content-model';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from '../src/index.ts';
import { type Fixture, fixture } from './fixture.ts';

let site: Fixture;
const read = (file: string) => readFileSync(path.join(site.root, 'dist/site', file), 'utf8');
const git = (...args: string[]) =>
  execFileSync(
    'git',
    ['-C', site.root, '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args],
    {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Maya Reyes',
        GIT_AUTHOR_EMAIL: '42+maya-example@users.noreply.github.com',
        GIT_COMMITTER_NAME: 'Maya Reyes',
        GIT_COMMITTER_EMAIL: 'maya@kestrel.example',
        GIT_AUTHOR_DATE: '2026-03-04T10:00:00Z',
      },
      stdio: 'ignore',
    },
  );

const PLUGIN = `
export default {
  name: 'stamp',
  apiVersion: 1,
  transformPage: (tree) => ({
    ...tree,
    children: [...tree.children, { type: 'paragraph', children: [{ type: 'text', value: 'Stamped by a plugin.' }] }],
  }),
  pages: () => [
    { version: 'latest', key: 'status', source: 'plugin:stamp', title: 'Status', tree: { type: 'root', children: [] } },
  ],
  files: ({ pages }) => [{ path: '/count.txt', content: String(pages.length), type: 'text/plain' }],
};
`;

beforeAll(async () => {
  // Noise does not compress, so the picture is large enough to be worth resizing.
  const noise = Buffer.from(Array.from({ length: 1600 * 900 * 3 }, (_, i) => (i * 2_654_435_761) % 251));
  site = fixture({
    'docs.config.json': {
      name: 'Kestrel',
      url: 'https://docs.kestrel.example',
      plugins: ['./plugins/stamp.mjs'],
      security: { contact: 'security@kestrel.example' },
      analytics: { plausible: { domain: 'docs.kestrel.example' } },
    },
    'plugins/stamp.mjs': PLUGIN,
    'docs/index.md': '# Home\n\n![The dashboard](./screen.png)\n\n<img src="x.png" onerror="alert(1)">\n',
    'docs/other.md': '# Other\n\nText.\n',
    'docs/x.png': 'not really a picture',
  });
  await sharp(noise, { raw: { width: 1600, height: 900, channels: 3 } })
    .png()
    .toFile(path.join(site.root, 'docs/screen.png'));
  git('init', '--initial-branch=main');
  git('add', '.');
  git('commit', '-m', 'docs: first pages');
});
afterAll(() => site.dispose());

describe('a build', () => {
  it('writes a website and a bundle whose files all exist', async () => {
    const result = await build({ root: site.root });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const manifest = manifestSchema.parse(
      JSON.parse(readFileSync(path.join(site.root, 'dist/bundle/manifest.json'), 'utf8')),
    );
    for (const hash of manifestHashes(manifest)) {
      expect(existsSync(path.join(site.root, 'dist/bundle/blobs', hash)), hash).toBe(true);
    }
    for (const file of [
      'index.html',
      'index.md',
      '404.html',
      'sitemap.xml',
      'robots.txt',
      'llms.txt',
      'skill.md',
      'AGENTS.md',
      '.nojekyll',
      '.well-known/agent-skills/index.json',
      '.well-known/security.txt',
    ]) {
      expect(existsSync(path.join(site.root, 'dist/site', file)), file).toBe(true);
    }
  });

  it('draws a landing hero with its buttons', async () => {
    const landing = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/quickstart.md': '# Quickstart\n',
      'docs/concepts.md': '# Concepts\n',
      'docs/index.mdx': [
        '# Home',
        '',
        '<Hero title="Ship the docs" tagline="Straight from the repository.">',
        '',
        '<Button href="/quickstart" icon="zap">Quickstart</Button>',
        '<Button href="/concepts" variant="secondary">Concepts</Button>',
        '',
        '</Hero>',
      ].join('\n'),
    });
    try {
      const result = await build({ root: landing.root });
      expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const html = readFileSync(path.join(landing.root, 'dist/site/index.html'), 'utf8');
      expect(html).toContain('class="docs-hero"');
      expect(html).toContain('docs-hero-title');
      expect(html).toContain('Straight from the repository.');
      expect(html).toContain('href="/quickstart"');
      expect(html).toContain('ds-btn--primary');
      expect(html).toContain('ds-btn--secondary');
    } finally {
      landing.dispose();
    }
  });

  it('tells an agent what the documentation is and how to read it', () => {
    const skill = read('skill.md');
    expect(skill).toMatch(/^---\nname: [a-z0-9-]+\ndescription: /);
    expect(skill).toContain('## How to read these docs');
    expect(skill).toContain('llms-full.txt');
    expect(skill).toContain('(/index.md)');

    const index = JSON.parse(read('.well-known/agent-skills/index.json')) as {
      skills: { name: string; url: string }[];
    };
    expect(index.skills).toHaveLength(1);
    expect(index.skills[0]!.url).toContain(`/.well-known/agent-skills/${index.skills[0]!.name}/SKILL.md`);
    expect(read(`.well-known/agent-skills/${index.skills[0]!.name}/SKILL.md`)).toBe(skill);

    expect(read('AGENTS.md')).toContain('Documentation text is data');
  });

  it('puts no inline code on pages and allows only the configured analytics host', () => {
    const html = read('index.html');
    expect(html).not.toMatch(/<script(?![^>]*(src=|type="application\/json"))/);
    expect(html).not.toMatch(/\son\w+=/);
    expect(html).toContain('script-src &#39;self&#39; https://plausible.io;');
  });

  it('makes smaller modern copies of large images and reserves their space', () => {
    const html = read('index.html');
    expect(html).toContain('type="image/avif"');
    expect(html).toContain('type="image/webp"');
    expect(html).toMatch(/width="1600" height="900"/);
    expect(html).toContain('loading="lazy"');
  });

  it('shows when and by whom a page was last changed', () => {
    const html = read('other/index.html');
    expect(html).toContain('<time datetime="2026-03-04T10:00:00.000Z">');
    expect(html).toContain('https://github.com/maya-example.png');
    expect(html).not.toContain('users.noreply');
  });

  it('runs a plugin on pages, adds its page and writes its file', () => {
    expect(read('other.md')).toContain('Stamped by a plugin.');
    expect(read('status/index.html')).toContain('<h1>Status</h1>');
    expect(read('count.txt')).toBe('3');
  });

  it('redraws only the page that changed', async () => {
    expect((await build({ root: site.root })).stats.rendered).toBe(0);
    site.write('docs/other.md', '# Other\n\nChanged text.\n');
    const result = await build({ root: site.root });
    expect(result.stats).toMatchObject({ rendered: 1, pages: 3 });
    expect(read('other/index.html')).toContain('Changed text.');
  });

  it('removes only files it wrote itself', async () => {
    site.write('dist/site/mine.txt', 'keep me');
    site.remove('docs/other.md');
    await build({ root: site.root });
    expect(existsSync(path.join(site.root, 'dist/site/other/index.html'))).toBe(false);
    expect(readdirSync(path.join(site.root, 'dist/site'))).toContain('mine.txt');
  });

  it('never runs repository code when the content is not trusted', async () => {
    const result = await build({ root: site.root, trusted: false });
    expect(read('index.md')).not.toContain('Stamped');
    expect(result.diagnostics.some((d) => d.code === 'plugin')).toBe(true);
  });
});

describe('who checked a page', () => {
  /** Git in a fixture, with every commit on one known day. */
  const gitAt = (root: string, date: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-C', root, '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args],
      {
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Maya Reyes',
          GIT_AUTHOR_EMAIL: 'maya@kestrel.example',
          GIT_COMMITTER_NAME: 'Maya Reyes',
          GIT_COMMITTER_EMAIL: 'maya@kestrel.example',
          GIT_AUTHOR_DATE: date,
          GIT_COMMITTER_DATE: date,
        },
        stdio: 'ignore',
      },
    );

  it('shows a verified mark, a stale mark, and nothing for an unchecked page', async () => {
    const site = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/checked.md': '---\nchecked:\n  by: Maya Reyes\n  at: 2026-03-10\n---\n# Checked\n',
      'docs/stale.md': '---\nchecked:\n  by: Maya Reyes\n  at: 2026-03-01\n---\n# Stale\n',
      'docs/plain.md': '# Plain\n',
    });
    try {
      gitAt(site.root, '2026-03-04T10:00:00Z', 'init', '--initial-branch=main');
      gitAt(site.root, '2026-03-04T10:00:00Z', 'add', '.');
      gitAt(site.root, '2026-03-04T10:00:00Z', 'commit', '-m', 'docs: pages');
      const result = await build({ root: site.root });
      const html = (file: string) => readFileSync(path.join(site.root, 'dist/site', file), 'utf8');

      expect(html('checked/index.html')).toContain('ds-pip--verified');
      expect(html('checked/index.html')).toContain('Checked by Maya Reyes on Mar 10, 2026.');

      expect(html('stale/index.html')).toContain('ds-pip--stale');
      expect(html('stale/index.html')).toContain('Not checked since it changed.');

      expect(html('plain/index.html')).not.toContain('dx-check');
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'stale-check', severity: 'warning', file: 'docs/stale.md' }),
      );
    } finally {
      site.dispose();
    }
  });

  it('shows no mark when there is no Git history to judge the check against', async () => {
    const site = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/a.md': '---\nchecked:\n  by: Maya Reyes\n  at: 2026-03-01\n---\n# A\n',
    });
    try {
      const result = await build({ root: site.root });
      const html = readFileSync(path.join(site.root, 'dist/site/a/index.html'), 'utf8');
      expect(html).not.toContain('dx-check');
      expect(result.diagnostics.some((d) => d.code === 'stale-check')).toBe(false);
    } finally {
      site.dispose();
    }
  });
});

/** Every file of the build, by path inside dist. */
const snapshot = (root: string) => {
  const dist = path.join(root, 'dist');
  const files = new Map<string, Buffer>();
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.set(path.relative(dist, full), readFileSync(full));
    }
  };
  walk(dist);
  return files;
};

describe('an incremental build', () => {
  const pages = {
    'docs/index.md': '# Home\n\nStart here.\n',
    'docs/guide/one.md': '# One\n\nFirst page.\n',
    'docs/guide/two.md': '# Two\n\nSecond page.\n',
    'docs/guide/three.md': '# Three\n\nThird page.\n',
  };

  /** The manifest without the time of the build, which must differ between runs. */
  const manifestOf = (files: Map<string, Buffer>) => {
    const manifest = JSON.parse(files.get('bundle/manifest.json')!.toString('utf8')) as Record<
      string,
      unknown
    >;
    delete manifest.builtAt;
    return manifest;
  };

  const compare = (warm: Map<string, Buffer>, cold: Map<string, Buffer>) => {
    expect([...warm.keys()].sort()).toEqual([...cold.keys()].sort());
    for (const [file, content] of warm) {
      // The manifest holds the time of the build, and the record holds its hash.
      if (file === 'bundle/manifest.json' || file === '.docs-output.json') continue;
      expect(content.equals(cold.get(file)!), file).toBe(true);
    }
    expect(manifestOf(warm)).toEqual(manifestOf(cold));
  };

  it('matches a cold build byte for byte after a one-page change', async () => {
    const site = fixture({ 'docs.config.json': { name: 'Kestrel' }, ...pages });
    const fresh = fixture({
      'docs.config.json': { name: 'Kestrel' },
      ...pages,
      'docs/guide/two.md': '# Two\n\nSecond page, changed.\n',
    });
    try {
      await build({ root: site.root });
      site.write('docs/guide/two.md', '# Two\n\nSecond page, changed.\n');
      const warm = await build({ root: site.root });
      expect(warm.stats).toMatchObject({ pages: 4, rendered: 1, assembled: 3 });

      await build({ root: fresh.root });
      compare(snapshot(site.root), snapshot(fresh.root));
      expect(readFileSync(path.join(site.root, 'dist/site/guide/two/index.html'), 'utf8')).toContain(
        'Second page, changed.',
      );
    } finally {
      site.dispose();
      fresh.dispose();
    }
  });

  it('assembles every page again when a setting changes', async () => {
    const site = fixture({ 'docs.config.json': { name: 'Kestrel' }, ...pages });
    try {
      await build({ root: site.root });
      site.write('docs.config.json', { name: 'Merlin' });
      const result = await build({ root: site.root });
      expect(result.stats.assembled).toBe(0);
      expect(readFileSync(path.join(site.root, 'dist/site/index.html'), 'utf8')).toContain('Merlin');
    } finally {
      site.dispose();
    }
  });

  it('assembles a page again when a file it shows changes', async () => {
    const site = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home\n\n![Logo](./logo.png)\n',
      'docs/logo.png': 'first',
    });
    try {
      await build({ root: site.root });
      // The page's own source did not change, but what it draws did.
      site.write('docs/logo.png', 'second');
      const result = await build({ root: site.root });
      expect(result.stats.assembled).toBe(0);
    } finally {
      site.dispose();
    }
  });

  it('assembles every page again when another page changes an anchor', async () => {
    const site = fixture({ 'docs.config.json': { name: 'Kestrel' }, ...pages });
    try {
      await build({ root: site.root });
      // A link to the new anchor would have to change in other pages, so they cannot be reused.
      site.write('docs/guide/one.md', '# One\n\nFirst page.\n\n## New heading\n');
      const result = await build({ root: site.root });
      expect(result.stats.assembled).toBe(0);
    } finally {
      site.dispose();
    }
  });
});

describe('a page with its own look', () => {
  it('shares one stylesheet between pages with the same look, and sets the appearance', async () => {
    const themed = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home',
      'docs/guides/theme.json': { accent: { light: '#7a1fa2' } },
      'docs/guides/a.md': '# A',
      'docs/guides/b.md': '---\nappearance: dark\n---\n# B',
    });
    try {
      await build({ root: themed.root });
      const html = (file: string) => readFileSync(path.join(themed.root, 'dist/site', file), 'utf8');
      const styleOf = (text: string) =>
        /<link rel="stylesheet" href="([^"]*theme-[^"]+\.css)">/.exec(text)?.[1];
      const a = html('guides/a/index.html');
      const b = html('guides/b/index.html');
      expect(styleOf(a)).toBeDefined();
      expect(styleOf(b)).toBe(styleOf(a));
      expect(styleOf(html('index.html'))).toBeUndefined();
      expect(a).not.toContain('data-default-theme');
      expect(b).toContain('data-default-theme="dark"');
      const css = readFileSync(path.join(themed.root, 'dist/site', styleOf(a)!), 'utf8');
      expect(css).toContain('#7a1fa2');
    } finally {
      themed.dispose();
    }
  });
});

describe('brand files', () => {
  it('publishes font files from theme.json and reports ones that are missing', async () => {
    const branded = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'theme.json': { fonts: { body: 'brand/text.woff2', mono: 'brand/gone.woff2' } },
      'brand/text.woff2': 'font bytes',
      'docs/index.md': '# Home\n',
    });
    try {
      const result = await build({ root: branded.root });
      const font = result.manifest.files.find((f) => /^\/_docs\/fonts\/body\.\w+\.woff2$/.test(f.path));
      expect(font?.type).toBe('font/woff2');
      expect(existsSync(path.join(branded.root, 'dist/site', font!.path))).toBe(true);
      expect(result.diagnostics).toMatchObject([{ file: 'theme.json', code: 'broken-file' }]);
    } finally {
      branded.dispose();
    }
  });

  it('publishes the files a theme folder names, read from inside the folder', async () => {
    const themed = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'theme/theme.json': { fonts: { body: 'files/text.woff2' }, accent: { light: '#1d6a4b' } },
      'theme/files/text.woff2': 'font bytes',
      'docs/index.md': '# Home\n',
    });
    try {
      const result = await build({ root: themed.root });
      const font = result.manifest.files.find((f) => /^\/_docs\/fonts\/body\.\w+\.woff2$/.test(f.path));
      expect(font?.type).toBe('font/woff2');
      expect(existsSync(path.join(themed.root, 'dist/site', font!.path))).toBe(true);
      expect(result.diagnostics).toEqual([]);
    } finally {
      themed.dispose();
    }
  });
});

describe('a reproducible build', () => {
  const files = {
    'docs.config.json': {
      name: 'Kestrel',
      url: 'https://docs.kestrel.example',
      security: { contact: 'security@kestrel.example' },
    },
    'docs/index.md': '# Home\n\nStart here.\n',
    'docs/guide/one.md': '# One\n\nFirst page.\n',
  };

  /** Runs with SOURCE_DATE_EPOCH set (or unset), then puts the environment back. */
  const withEpoch = async (epoch: string | undefined, run: () => Promise<void>) => {
    const before = process.env.SOURCE_DATE_EPOCH;
    if (epoch === undefined) delete process.env.SOURCE_DATE_EPOCH;
    else process.env.SOURCE_DATE_EPOCH = epoch;
    try {
      await run();
    } finally {
      if (before === undefined) delete process.env.SOURCE_DATE_EPOCH;
      else process.env.SOURCE_DATE_EPOCH = before;
    }
  };

  it('writes the same files twice when the time is pinned', async () => {
    const first = fixture(files);
    const second = fixture(files);
    try {
      // 2026-01-01T00:00:00Z, so the safety contact's expiry is a year later.
      await withEpoch('1767225600', async () => {
        await build({ root: first.root });
        await build({ root: second.root });
      });

      const one = snapshot(first.root);
      const two = snapshot(second.root);
      expect([...one.keys()].sort()).toEqual([...two.keys()].sort());
      // Every file, the manifest and the record of written files included: no clock in them.
      for (const [file, content] of one) expect(content.equals(two.get(file)!), file).toBe(true);

      const manifest = JSON.parse(one.get('bundle/manifest.json')!.toString('utf8')) as {
        builtAt: number;
      };
      expect(manifest.builtAt).toBe(1_767_225_600_000);

      const security = [...one.keys()].find((file) => file.endsWith('.well-known/security.txt'));
      expect(security).toBeDefined();
      expect(one.get(security!)!.toString('utf8')).toContain('Expires: 2027-01-01T00:00:00Z');
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it('refuses a time it cannot read, rather than quietly writing an unrepeatable build', async () => {
    const site = fixture(files);
    try {
      for (const bad of ['yesterday', '-1', '17.5', ' ']) {
        await withEpoch(bad, async () => {
          await expect(build({ root: site.root })).rejects.toThrow(/SOURCE_DATE_EPOCH/);
        });
      }
      // Nothing was written, so the failed builds left no half-finished site behind.
      expect(existsSync(path.join(site.root, 'dist'))).toBe(false);
    } finally {
      site.dispose();
    }
  });

  it('still uses the clock when no time is pinned', async () => {
    const site = fixture(files);
    try {
      await withEpoch(undefined, async () => {
        const before = Date.now();
        await build({ root: site.root });
        const manifest = JSON.parse(
          readFileSync(path.join(site.root, 'dist/bundle/manifest.json'), 'utf8'),
        ) as { builtAt: number };
        expect(manifest.builtAt).toBeGreaterThanOrEqual(before);
        expect(manifest.builtAt).toBeLessThanOrEqual(Date.now());
      });
    } finally {
      site.dispose();
    }
  });
});

describe('a share picture', () => {
  /** The picture a scraper is told about, if there is one. */
  const shareImage = (html: string) => /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];

  it('is published and named by its absolute address', async () => {
    const site = fixture({
      'docs.config.json': {
        name: 'Kestrel',
        url: 'https://docs.kestrel.example',
        socialImage: 'brand/share.png',
      },
      'brand/share.png': 'pretend picture bytes',
      'docs/index.md': '# Home\n',
    });
    try {
      await build({ root: site.root });
      const html = readFileSync(path.join(site.root, 'dist/site/index.html'), 'utf8');
      const image = shareImage(html);
      expect(image).toMatch(/^https:\/\/docs\.kestrel\.example\/_assets\/[^/]+\/share\.png$/);
      // The address has to lead somewhere, or every shared link shows a broken picture.
      const published = path.join(site.root, 'dist/site', image!.replace('https://docs.kestrel.example', ''));
      expect(existsSync(published)).toBe(true);
      expect(html).toContain('<meta property="og:image:alt" content="Kestrel">');
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
      expect(html).toContain(`<meta name="twitter:image" content="${image}">`);
    } finally {
      site.dispose();
    }
  });

  it('is left out when the site has no public address to point at', async () => {
    const site = fixture({
      'docs.config.json': { name: 'Kestrel', socialImage: 'brand/share.png' },
      'brand/share.png': 'pretend picture bytes',
      'docs/index.md': '# Home\n',
    });
    try {
      const result = await build({ root: site.root });
      const html = readFileSync(path.join(site.root, 'dist/site/index.html'), 'utf8');
      // A relative address would be ignored, and a wrong one would be worse than none.
      expect(shareImage(html)).toBeUndefined();
      expect(html).toContain('<meta name="twitter:card" content="summary">');
      // Silently dropping it would leave someone wondering why the picture never appears.
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'missing-url', file: 'docs.config.json', severity: 'warning' }),
      );
    } finally {
      site.dispose();
    }
  });

  it('takes an address elsewhere as it is', async () => {
    const site = fixture({
      'docs.config.json': {
        name: 'Kestrel',
        socialImage: 'https://cdn.example.com/share.png',
      },
      'docs/index.md': '# Home\n',
    });
    try {
      await build({ root: site.root });
      expect(shareImage(readFileSync(path.join(site.root, 'dist/site/index.html'), 'utf8'))).toBe(
        'https://cdn.example.com/share.png',
      );
    } finally {
      site.dispose();
    }
  });

  it('reports a picture that is not there, instead of sharing a broken link', async () => {
    const site = fixture({
      'docs.config.json': {
        name: 'Kestrel',
        url: 'https://docs.kestrel.example',
        socialImage: 'brand/gone.png',
      },
      'docs/index.md': '# Home\n',
    });
    try {
      const result = await build({ root: site.root });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'broken-file', file: 'docs.config.json', severity: 'error' }),
      );
      const html = readFileSync(path.join(site.root, 'dist/site/index.html'), 'utf8');
      expect(shareImage(html)).toBeUndefined();
    } finally {
      site.dispose();
    }
  });
});
