/** A small documentation site in memory, for testing the tools without a build. */

import { findLines } from '../src/grep.ts';
import type { DocEntry, DocHit, DocMatch, DocPage, DocsSource, DocVersion } from '../src/source.ts';

interface FakePage {
  route: string;
  title: string;
  description?: string;
  path?: string[];
  version?: string;
  markdown: string;
}

export function fakeSource(pages: FakePage[], options: { name?: string; origin?: string } = {}): DocsSource {
  const versions: DocVersion[] = [
    { id: 'latest', label: 'Latest', default: true, archived: false },
    { id: 'v1', label: '1.x', default: false, archived: true },
  ];
  const all = pages.map((p) => ({ ...p, version: p.version ?? 'latest' }));

  return {
    name: options.name ?? 'Kestrel',
    origin: options.origin ?? 'https://docs.example.com',

    async versions() {
      return versions;
    },

    async list({ version = 'latest' } = {}): Promise<DocEntry[]> {
      return all
        .filter((p) => p.version === version)
        .map((p) => ({
          route: p.route,
          title: p.title,
          description: p.description ?? '',
          path: p.path ?? [],
        }));
    },

    async read(route, { version = 'latest' } = {}): Promise<DocPage | null> {
      const page = all.find((p) => p.route === route && p.version === version);
      if (!page) return null;
      return {
        route: page.route,
        title: page.title,
        description: page.description ?? '',
        version: page.version,
        tags: [],
        markdown: page.markdown,
      };
    },

    async search(query, { version = 'latest', limit = 8 } = {}): Promise<DocHit[]> {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      return all
        .filter((p) => p.version === version)
        .filter((p) => words.every((w) => p.markdown.toLowerCase().includes(w)))
        .slice(0, limit)
        .map((p) => ({
          route: p.route,
          title: p.title,
          heading: '',
          snippet: p.markdown.slice(0, 80),
          version: p.version,
          score: 1,
        }));
    },

    async grep(pattern, { version = 'latest', limit = 20, ignoreCase = true } = {}): Promise<DocMatch[]> {
      const matches: DocMatch[] = [];
      for (const page of all.filter((p) => p.version === version)) {
        if (matches.length >= limit) break;
        for (const found of findLines(page.markdown, pattern, {
          ignoreCase,
          limit: limit - matches.length,
        })) {
          matches.push({ route: page.route, title: page.title, line: found.line, text: found.text });
        }
      }
      return matches;
    },
  };
}

export const SITE = [
  {
    route: '/',
    title: 'Welcome',
    description: 'Start here',
    markdown: '# Welcome\n\nKestrel is a bird.\n',
  },
  {
    route: '/guide/install',
    title: 'Install',
    description: 'Get it running',
    path: ['Guide'],
    markdown: '# Install\n\nRun `npm install kestrel`.\n\nSet KESTREL_TOKEN before starting.\n',
  },
  {
    route: '/guide/deploy',
    title: 'Deploy',
    path: ['Guide'],
    markdown: '# Deploy\n\nUse the deploy command.\n',
  },
  {
    route: '/old',
    title: 'Old page',
    version: 'v1',
    markdown: '# Old\n\nThis is the old version.\n',
  },
];
