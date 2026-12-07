/** A hand-made build, for testing the server without the build engine. */
import { createHash } from 'node:crypto';
import type { Manifest, ManifestPage } from '@mdxnew/content-model';

export const hashOf = (content: string) => createHash('sha256').update(content).digest('hex');

export interface FakeBundle {
  manifest: Manifest;
  files: Map<string, string>;
}

export function fakeBundle(
  pages: { route: string; title?: string; access?: string[]; body?: string }[],
  commit = 'abc1234',
): FakeBundle {
  const files = new Map<string, string>();
  const store = (content: string) => {
    files.set(hashOf(content), content);
    return hashOf(content);
  };
  const manifestPages: ManifestPage[] = pages.map((p) => ({
    route: p.route,
    source: `docs${p.route === '/' ? '/index' : p.route}.mdx`,
    version: 'latest',
    title: p.title ?? p.route,
    description: '',
    access: p.access ?? [],
    blockAudiences: [],
    variants: {
      public: { html: store(`<h1>${p.body ?? p.route}</h1>`), md: store(`# ${p.body ?? p.route}`) },
    },
  }));
  return {
    files,
    manifest: {
      format: 1,
      name: 'Kestrel',
      description: '',
      basePath: '/',
      url: null,
      commit,
      branch: 'main',
      builtAt: Date.now(),
      audiences: [...new Set(pages.flatMap((p) => p.access ?? []))],
      restricted: pages.some((p) => (p.access ?? []).length > 0),
      defaultVersion: 'latest',
      versions: [{ id: 'latest', label: 'Latest' }],
      nav: { latest: [] },
      pages: manifestPages,
      files: [],
      redirects: [],
      search: [],
      csp: '',
      features: { assistant: false },
      language: 'en',
    },
  };
}
