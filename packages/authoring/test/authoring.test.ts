/**
 * The authoring package: change sets, page files, navigation, checks and reports.
 *
 * These tests are about the rules an agent has to follow, so they use a real folder for
 * anything that reads the build's own view of the project, and an in-memory workspace for
 * the change-set mechanics.
 */
import { describe, expect, it } from 'vitest';
import { fixture } from '../../engine/test/fixture.ts';
import {
  applyChanges,
  type ChangeSet,
  changeSet,
  checkChanges,
  coverageReport,
  createPageChange,
  deletePageChange,
  diffLines,
  fileWorkspace,
  findPage,
  locatePage,
  matchesGlob,
  memoryWorkspace,
  movePageChange,
  pagePath,
  pagesLinkingTo,
  previewChanges,
  readFrontMatter,
  readMeta,
  readPage,
  renderPage,
  safePath,
  sanitizeSvg,
  setNavigationChange,
  stalePages,
  undocumentedCode,
  updatePageChange,
  validateWorkspace,
  writeFrontMatter,
} from '../src/index.ts';

const options = { contentDir: 'docs', defaultVersion: 'v1' };

const site = (files: Record<string, string | object>) => fixture(files);

describe('paths', () => {
  it('refuses a path that leads out of the documentation folder', () => {
    expect(() => safePath({ root: '/p', contentDir: 'docs' }, '../secrets.txt')).toThrow(/outside/);
    expect(() => safePath({ root: '/p', contentDir: 'docs' }, '/etc/passwd')).toThrow(/absolute/);
    expect(() => safePath({ root: '/p', contentDir: 'docs' }, 'src/app.ts')).toThrow(/outside/);
    expect(() => safePath({ root: '/p', contentDir: 'docs' }, 'docs.config.json')).toThrow(/outside/);
    expect(safePath({ root: '/p', contentDir: 'docs' }, 'theme.json')).toBe('theme.json');
    expect(safePath({ root: '/p', contentDir: 'docs' }, 'redirects.txt')).toBe('redirects.txt');
  });

  it('sanitizes dangerous SVG markup and preserves clean shapes', () => {
    const clean = sanitizeSvg(
      '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script><foreignObject><div>no</div></foreignObject><a href="javascript:alert(1)"><circle r="5" /></a></svg>',
    );
    expect(clean).toContain('<circle r="5" />');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('foreignObject');
    expect(clean).not.toContain('javascript:');
    expect(() => sanitizeSvg('<html><body>not svg</body></html>')).toThrow(/SVG/);
  });

  it('accepts a path inside the documentation folder', () => {
    expect(safePath({ root: '/p', contentDir: 'docs' }, 'docs/guide/install.mdx')).toBe(
      'docs/guide/install.mdx',
    );
    expect(safePath({ root: '/p', contentDir: 'docs' }, './docs/a.md')).toBe('docs/a.md');
  });
});

describe('page files', () => {
  it('turns a file into the address a reader sees', () => {
    expect(locatePage('docs/index.mdx', options)).toEqual({
      path: 'docs/index.mdx',
      route: '/',
      version: 'v1',
    });
    expect(locatePage('docs/guide/install.md', options)?.route).toBe('/guide/install');
    expect(locatePage('docs/guide/index.md', options)?.route).toBe('/guide');
    expect(locatePage('docs/_versions/v2/guide/install.mdx', options)).toEqual({
      path: 'docs/_versions/v2/guide/install.mdx',
      route: '/v2/guide/install',
      version: 'v2',
    });
  });

  it('knows what is not a page', () => {
    expect(locatePage('docs/_meta.json', options)).toBeNull();
    expect(locatePage('docs/_assets/logo.svg', options)).toBeNull();
    expect(locatePage('docs.config.json', options)).toBeNull();
    expect(locatePage('docs/guide/install.png', options)).toBeNull();
  });

  it('builds the file a new page goes in, and reads the address back', () => {
    expect(pagePath('/guide/install', 'v1', options)).toBe('docs/guide/install.mdx');
    expect(pagePath('/', 'v1', options)).toBe('docs/index.mdx');
    expect(pagePath('/v2/guide/install', 'v2', options)).toBe('docs/_versions/v2/guide/install.mdx');
    for (const route of ['/', '/guide', '/guide/install']) {
      const path = pagePath(route, 'v1', options);
      expect(locatePage(path, options)?.route).toBe(route);
    }
  });

  it('keeps front matter keys it was not asked to change', () => {
    const text = '---\ntitle: Install\ntags: [a, b]\n---\n\n# Install\n';
    const page = readPage(text);
    expect(page.data).toEqual({ title: 'Install', tags: ['a', 'b'] });
    expect(page.body.trim()).toBe('# Install');
    const written = writeFrontMatter(page.data, page.body);
    expect(readFrontMatter(written).data).toEqual({ title: 'Install', tags: ['a', 'b'] });
  });

  it('writes a page with the title first', () => {
    const text = renderPage({ title: 'Install', description: 'How to.', body: '# Install\n\nRun it.' });
    expect(text.startsWith('---\ntitle: Install\ndescription: How to.\n---')).toBe(true);
    expect(text.endsWith('Run it.\n')).toBe(true);
  });
});

describe('diffs', () => {
  it('shows only the lines that changed, with context', () => {
    const before = 'one\ntwo\nthree\nfour\nfive\n';
    const after = 'one\ntwo\nTHREE\nfour\nfive\n';
    const diff = diffLines(before, after, 'docs/a.md');
    expect(diff).toContain('-three');
    expect(diff).toContain('+THREE');
    expect(diff).toContain(' two');
    expect(diff).not.toContain('-one');
  });

  it('shows a new file as all additions', () => {
    const diff = diffLines('', 'a\nb\n', 'docs/new.md');
    expect(diff).toContain('+a');
    expect(diff).toContain('+b');
  });
});

describe('change sets', () => {
  const workspace = () =>
    memoryWorkspace({
      'docs/index.md': '# Home\n',
      'docs/guide.md': '# Guide\n',
    });

  it('refuses a set that changes one file twice', async () => {
    const set = changeSet({
      title: 'Twice',
      operations: [
        { kind: 'update', path: 'docs/index.md', content: 'a' },
        { kind: 'update', path: 'docs/index.md', content: 'b' },
      ],
    });
    await expect(checkChanges(workspace(), set)).rejects.toThrow(/twice/);
  });

  it('refuses to create a file that exists, or update one that does not', async () => {
    const create = changeSet({
      title: 'Create',
      operations: [{ kind: 'create', path: 'docs/index.md', content: 'x' }],
    });
    await expect(checkChanges(workspace(), create)).rejects.toThrow(/already exists/);

    const update = changeSet({
      title: 'Update',
      operations: [{ kind: 'update', path: 'docs/missing.md', content: 'x' }],
    });
    await expect(checkChanges(workspace(), update)).rejects.toThrow(/does not exist/);
  });

  it('applies every file in the set', async () => {
    const space = workspace();
    const set = changeSet({
      title: 'Two files',
      operations: [
        { kind: 'create', path: 'docs/new.md', content: '# New\n' },
        { kind: 'update', path: 'docs/index.md', content: '# Home again\n' },
      ],
    });
    const written = await applyChanges(space, set);
    expect(written).toEqual(['docs/new.md', 'docs/index.md']);
    expect(await space.read('docs/new.md')).toBe('# New\n');
    expect(await space.read('docs/index.md')).toBe('# Home again\n');
  });

  it('puts everything back when one file cannot be written', async () => {
    const space = workspace();
    const failing = {
      ...space,
      async write(file: string, content: string) {
        if (file === 'docs/second.md') throw new Error('disk full');
        return space.write(file, content);
      },
    };
    const set = changeSet({
      title: 'Half fails',
      operations: [
        { kind: 'update', path: 'docs/index.md', content: '# Changed\n' },
        { kind: 'create', path: 'docs/second.md', content: '# Second\n' },
      ],
    });
    await expect(applyChanges(failing, set)).rejects.toThrow(/disk full/);
    expect(await space.read('docs/index.md')).toBe('# Home\n');
    expect(await space.exists('docs/second.md')).toBe(false);
  });

  it('previews a set without writing anything', async () => {
    const space = workspace();
    const set = changeSet({
      title: 'Preview',
      operations: [{ kind: 'update', path: 'docs/guide.md', content: '# Guide\n\nMore.\n' }],
    });
    const preview = await previewChanges(space, set);
    expect(preview.files).toHaveLength(1);
    expect(preview.additions).toBeGreaterThan(0);
    expect(await space.read('docs/guide.md')).toBe('# Guide\n');
  });
});

describe('page operations', () => {
  const workspace = () =>
    memoryWorkspace({
      'docs/index.md': '# Home\n',
      'docs/guide/_meta.json': '{\n  "order": ["install"]\n}\n',
      'docs/guide/install.md':
        '---\ntitle: Install\ndescription: How to install.\n---\n\n# Install\n\nRun it.\n',
      'docs/guide/next.md': '# Next\n\nSee [install](/guide/install).\n',
    });

  it('creates a page and puts it after a named one', async () => {
    const space = workspace();
    const set = await createPageChange(space, options, {
      route: '/guide/upgrade',
      title: 'Upgrade',
      description: 'How to upgrade.',
      body: '# Upgrade\n\nRun the newer one.',
      after: 'install',
    });
    expect(set.operations.map((operation) => operation.kind)).toEqual(['create', 'update']);
    await applyChanges(space, set);
    expect(await space.read('docs/guide/upgrade.mdx')).toContain('title: Upgrade');
    expect(JSON.parse((await space.read('docs/guide/_meta.json'))!)).toEqual({
      order: ['install', 'upgrade'],
    });
  });

  it('refuses to create a page that already exists', async () => {
    await expect(
      createPageChange(workspace(), options, { route: '/guide/install', title: 'Install', body: '# x' }),
    ).rejects.toThrow(/already exists/);
  });

  it('changes the text and keeps the front matter', async () => {
    const space = workspace();
    const set = await updatePageChange(space, options, {
      route: '/guide/install',
      body: '# Install\n\nRun it twice.',
    });
    await applyChanges(space, set);
    const text = (await space.read('docs/guide/install.md'))!;
    expect(text).toContain('description: How to install.');
    expect(text).toContain('Run it twice.');
  });

  it('refuses a change that would change nothing', async () => {
    await expect(
      updatePageChange(workspace(), options, { route: '/guide/install', title: 'Install' }),
    ).rejects.toThrow(/exactly as it is/);
  });

  it('deletes a page, takes it out of the order and warns about links', async () => {
    const space = workspace();
    const set = await deletePageChange(space, options, { route: '/guide/install' });
    expect(set.notes.join(' ')).toContain('/guide/next');
    await applyChanges(space, set);
    expect(await space.exists('docs/guide/install.md')).toBe(false);
    // An empty order is the same as no order, so the key is removed rather than left empty.
    expect(JSON.parse((await space.read('docs/guide/_meta.json'))!)).toEqual({});
  });

  it('moves a page and renames it in the order', async () => {
    const space = workspace();
    const set = await movePageChange(space, options, { from: '/guide/install', to: '/guide/setup' });
    await applyChanges(space, set);
    // The file keeps its extension: a move changes where a page lives, not its type.
    expect(await space.exists('docs/guide/setup.md')).toBe(true);
    expect(await space.exists('docs/guide/install.md')).toBe(false);
    expect(JSON.parse((await space.read('docs/guide/_meta.json'))!)).toEqual({ order: ['setup'] });
    expect(set.notes.join(' ')).toContain('/guide/next');
  });

  it('sets the order and says when a name is unknown', async () => {
    const space = workspace();
    const set = await setNavigationChange(space, options, {
      folder: 'guide',
      order: ['next', 'install', 'nope'],
    });
    expect(set.notes.join(' ')).toContain('"nope"');
    await applyChanges(space, set);
    expect(JSON.parse((await space.read('docs/guide/_meta.json'))!)).toEqual({
      order: ['next', 'install', 'nope'],
    });
  });

  it('finds a page whatever extension it was written with', async () => {
    const space = workspace();
    expect((await findPage(space, options, '/guide/install'))?.path).toBe('docs/guide/install.md');
    expect(await findPage(space, options, '/guide/missing')).toBeNull();
  });

  it('finds the pages that link to a route', async () => {
    expect(await pagesLinkingTo(workspace(), options, '/guide/install')).toEqual(['/guide/next']);
  });
});

describe('navigation files', () => {
  it('reads a missing or broken file as empty settings', async () => {
    const space = memoryWorkspace({ 'docs/broken/_meta.json': '{ not json' });
    expect(await readMeta(space, 'missing', 'v1', options)).toEqual({});
    expect(await readMeta(space, 'broken', 'v1', options)).toEqual({});
  });
});

describe('checks on a real folder', () => {
  it('reports a broken link with the page it is on', async () => {
    const project = site({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home\n\nSee [the guide](/guide/install).\n',
      'docs/guide/install.md': '# Install\n\nSee [nowhere](/guide/missing).\n',
    });
    try {
      const report = await validateWorkspace(project.root);
      expect(report.pages).toBe(2);
      expect(report.brokenLinks).toHaveLength(1);
      expect(report.brokenLinks[0]).toMatchObject({ route: '/guide/install', kind: 'page' });
      expect(report.errors.length).toBeGreaterThan(0);
    } finally {
      project.dispose();
    }
  });

  it('counts what is missing from the documentation', async () => {
    const project = site({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '---\ntitle: Home\ndescription: Start here.\n---\n\n# Home\n\nWelcome.\n',
      'docs/guide/install.md': '# Install\n\nRun it.\n',
      'docs/guide/_meta.json': { order: ['install'] },
    });
    try {
      const report = await coverageReport(project.root);
      expect(report.pages).toBe(2);
      expect(report.missingDescription).toEqual(['/guide/install']);
      expect(report.stubs).toEqual(['/guide/install', '/']);
      expect(report.withoutSources).toEqual(['/guide/install', '/']);
      expect(report.score).toBeLessThan(1);
    } finally {
      project.dispose();
    }
  });

  it('finds the pages a code change made stale', async () => {
    const project = site({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home\n',
      'docs/webhooks.md':
        '---\ntitle: Webhooks\nsources: ["src/webhooks/*.ts", "packages/sdk/retry.ts"]\n---\n\n# Webhooks\n\nRetries.\n',
    });
    try {
      const stale = await stalePages(project.root, ['src/webhooks/send.ts', 'src/other.ts']);
      expect(stale).toHaveLength(1);
      expect(stale[0]).toMatchObject({ route: '/webhooks', changed: ['src/webhooks/send.ts'] });

      const none = await stalePages(project.root, ['src/other.ts']);
      expect(none).toEqual([]);

      const undocumented = await undocumentedCode(project.root, ['src/other.ts', 'src/webhooks/send.ts']);
      expect(undocumented).toEqual([{ file: 'src/other.ts' }]);
    } finally {
      project.dispose();
    }
  });

  it('matches globs the way a person expects', () => {
    expect(matchesGlob('src/*.ts', 'src/a.ts')).toBe(true);
    expect(matchesGlob('src/*.ts', 'src/deep/a.ts')).toBe(false);
    expect(matchesGlob('src/**/*.ts', 'src/deep/a.ts')).toBe(true);
    expect(matchesGlob('src/**/a.ts', 'src/a.ts')).toBe(true);
    expect(matchesGlob('src/a?.ts', 'src/ab.ts')).toBe(true);
    expect(matchesGlob('src/**', 'src/deep/a.ts')).toBe(true);
    expect(matchesGlob('src/*', 'src/deep/a.ts')).toBe(false);
  });

  it('matches a pattern with many folder wildcards quickly', () => {
    const pattern = `${'**/'.repeat(10)}x`;
    const started = performance.now();
    // Ten `**/` used to backtrack for seconds against a short path.
    expect(matchesGlob(pattern, `${'a/'.repeat(15)}a`)).toBe(false);
    expect(matchesGlob(pattern, `${'a/'.repeat(5)}x`)).toBe(true);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('a real folder', () => {
  it('writes a page through the file workspace', async () => {
    const project = site({ 'docs.config.json': { name: 'Kestrel' }, 'docs/index.md': '# Home\n' });
    try {
      const space = fileWorkspace(project.root);
      const set: ChangeSet = await createPageChange(space, options, {
        route: '/guide',
        title: 'Guide',
        body: '# Guide\n\nHello.',
      });
      await applyChanges(space, set);
      expect(await space.read('docs/guide.mdx')).toContain('# Guide');
      expect((await space.list()).sort()).toEqual(['docs/guide.mdx', 'docs/index.md']);
    } finally {
      project.dispose();
    }
  });
});
