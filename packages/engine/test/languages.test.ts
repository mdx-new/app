/** More than one language: the default at the root, the others under their id. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { NavItem } from '@mdxnew/content-model';
import { afterAll, describe, expect, it } from 'vitest';
import { build, loadContent, loadProject } from '../src/index.ts';
import { type Fixture, fixture } from './fixture.ts';

const made: Fixture[] = [];
afterAll(() => {
  for (const f of made) f.dispose();
});

const outline = (items: NavItem[]): unknown[] =>
  items.map((i) => (i.children ? [i.title, outline(i.children)] : i.title));

/** A site written in English and Japanese, with one page only in English. */
const twoLanguages = (): Fixture => {
  const f = fixture({
    'docs.config.json': {
      name: 'Kestrel',
      url: 'https://docs.kestrel.example',
      languages: [
        { id: 'en', label: 'English' },
        { id: 'ja', label: '日本語', language: 'ja-JP' },
      ],
    },
    'docs/index.md': '# Home',
    'docs/about.md': '# About',
    'docs/guides/install.md': '# Install',
    'docs/ja/index.md': '# ホーム',
    'docs/ja/guides/_meta.json': { title: 'ガイド' },
    'docs/ja/guides/install.md': '# インストール',
  });
  made.push(f);
  return f;
};

describe('more than one language', () => {
  const content = loadContent(loadProject(twoLanguages().root));

  it('serves the default language at the root and the others under their id', () => {
    const routes = content.pages.map((page) => page.route);
    expect(routes).toContain('/');
    expect(routes).toContain('/guides/install');
    expect(routes).toContain('/ja');
    expect(routes).toContain('/ja/guides/install');
  });

  it('finds a page by its key in each language', () => {
    expect(content.find('latest', 'guides/install')?.title).toBe('Install');
    expect(content.find('latest', 'guides/install', 'ja')?.title).toBe('インストール');
  });

  it('keeps each language’s navigation separate, from its own _meta.json', () => {
    const english = JSON.stringify(outline(content.nav.latest!));
    expect(english).toContain('Install');
    expect(english).toContain('About');
    expect(english).not.toContain('インストール');
    expect(english).not.toContain('ホーム');

    const japanese = JSON.stringify(outline(content.languageNav.ja!.latest!));
    expect(japanese).toContain('インストール');
    expect(japanese).toContain('ガイド');
    expect(japanese).not.toContain('Install');
    expect(japanese).not.toContain('About');
  });
});

describe('one language', () => {
  it('is unchanged, and docs/ja is an ordinary folder when no language is set', () => {
    const f = fixture({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home',
      'docs/ja/guide.md': '# Guide',
    });
    made.push(f);
    const content = loadContent(loadProject(f.root));
    expect(content.languages).toHaveLength(1);
    expect(content.defaultLanguage).toBe('en');
    expect(content.pages.map((page) => page.route).sort()).toEqual(['/', '/ja/guide']);
  });
});

describe('a build with two languages', () => {
  it('writes both trees, with hreflang links and a language switcher', async () => {
    const f = twoLanguages();
    const result = await build({ root: f.root });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const html = (file: string) => readFileSync(path.join(f.root, 'dist/site', file), 'utf8');

    const english = html('guides/install/index.html');
    expect(english).toContain('<html lang="en"');
    expect(english).toContain('hreflang="en" href="https://docs.kestrel.example/guides/install"');
    expect(english).toContain('hreflang="ja-JP" href="https://docs.kestrel.example/ja/guides/install"');
    expect(english).toContain('hreflang="x-default" href="https://docs.kestrel.example/guides/install"');
    // The switcher leads to the same page in the other language.
    expect(english).toContain('href="/ja/guides/install"');

    const japanese = html('ja/guides/install/index.html');
    expect(japanese).toContain('<html lang="ja-JP"');
    expect(japanese).toContain('href="/guides/install"');

    // A page the other language does not have links to that language's home.
    expect(html('about/index.html')).toContain('href="/ja"');
  });

  it('leaves a one-language site exactly as it was', async () => {
    const f = fixture({ 'docs.config.json': { name: 'Kestrel' }, 'docs/index.md': '# Home' });
    made.push(f);
    await build({ root: f.root });
    const html = readFileSync(path.join(f.root, 'dist/site/index.html'), 'utf8');
    expect(html).toContain('<html lang="en"');
    expect(html).not.toContain('hreflang');
    expect(html).not.toContain('dx-language');
  });
});
