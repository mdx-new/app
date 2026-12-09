/** Finding things: matching, ranking, typing mistakes and, above all, who may see what. */
import type { Node, Root } from '@mdxnew/content-model';
import { describe, expect, it } from 'vitest';
import {
  buildIndex,
  type IndexedPage,
  type Partition,
  type PartitionSource,
  search,
  sectionsOf,
  terms,
} from '../src/index.ts';

const text = (value: string): Node => ({ type: 'text', value });
const p = (value: string): Node => ({ type: 'paragraph', children: [text(value)] });
const h = (id: string, value: string): Node => ({ type: 'heading', depth: 2, id, children: [text(value)] });
const only = (audience: string, ...children: Node[]): Node => ({
  type: 'component',
  name: 'Audience',
  props: { only: [audience] },
  inline: false,
  children,
});
const tree = (...children: Node[]): Root => ({ type: 'root', children });

const page = (route: string, title: string, body: Root, extra: Partial<IndexedPage> = {}): IndexedPage => ({
  route,
  title,
  version: 'v2',
  description: '',
  tags: [],
  access: [],
  sections: sectionsOf(body),
  ...extra,
});

const pages = [
  page(
    '/webhooks',
    'Webhooks',
    tree(
      p('Kestrel sends events to your endpoint.'),
      h('signatures', 'Verify signatures'),
      p('Compute an HMAC of the payload.'),
      { type: 'code', lang: 'ts', meta: null, value: "const ok = verifySignature(body, 'whsec_1');" },
      only('staff', h('internal', 'Zanzibar queue'), p('Replay from the zanzibar console.')),
      p('Reject old deliveries.'),
    ),
    { tags: ['events'] },
  ),
  page('/retries', 'Retries', tree(p('Failed deliveries are retried with backoff. Check the signature.'))),
  page('/partner', 'Reseller terms', tree(p('Marmalade discounts for resellers.')), { access: ['partner'] }),
  page('/old', 'Webhooks', tree(p('Version one callbacks.')), { version: 'v1' }),
];

const index = buildIndex(pages, 'en');

/** The partitions someone with these audiences may see, as the server chooses them. */
function sources(audiences: string[], version = 'v2', parts: Partition[] = index): PartitionSource[] {
  return parts
    .filter((part) => part.requires.every((any) => any.some((a) => audiences.includes(a))))
    .filter((part) => version === 'all' || part.version === version)
    .map((part) => ({ version: part.version, read: async (name) => JSON.parse(part.files[name]!) }));
}

const find = async (query: string, audiences: string[] = [], version?: string, tag?: string) =>
  (await search(sources(audiences, version), query, { tag })).map((h) => `${h.route}#${h.anchor}`);

describe('words', () => {
  it('ignores case, accents and plurals, and splits developer names', () => {
    expect(terms('Café Retries TOKENS status')).toEqual(['cafe', 'retry', 'token', 'status']);
    expect(terms('verifySignature')).toEqual(['verifysignature', 'verify', 'signature']);
    expect(terms('invoice.paid')).toContain('invoice');
  });

  it('folds common endings so one form of a word finds the others', () => {
    expect(terms('rotate rotating rotated')).toEqual(['rotate', 'rotate', 'rotate']);
    expect(terms('running runs')).toEqual(['run', 'run']);
    // A doubled consonant is undone, but never down to two letters: "add" stays "add".
    expect(terms('added adding add')).toEqual(['add', 'add', 'add']);
    expect(terms('matches classes')).toEqual(['match', 'class']);
    expect(terms('tried retries')).toEqual(['try', 'retry']);
    expect(terms('news status')).toEqual(['news', 'status']);
  });

  it('splits languages that do not use spaces', () => {
    expect(terms('ウェブフックの署名を検証する', 'ja').length).toBeGreaterThan(2);
  });
});

describe('search', () => {
  it('ranks the section about the question first and links to its heading', async () => {
    expect((await find('verify signature'))[0]).toBe('/webhooks#signatures');
    expect(await find('webhooks')).toContain('/webhooks#');
  });

  it('finds code, words still being typed, and forgives typing mistakes', async () => {
    expect((await find('verifySignature'))[0]).toBe('/webhooks#signatures');
    expect(await find('backo')).toEqual(['/retries#']);
    expect((await find('signatrue '))[0]).toBe('/webhooks#signatures');
    expect(await find('qqqqzz')).toEqual([]);
    expect(await find('   ')).toEqual([]);
  });

  it('shows a piece of the text with the match marked', async () => {
    const [hit] = await search(sources([]), 'backoff');
    const [start, end] = hit!.marks[0]!;
    expect(hit!.snippet.slice(start, end)).toBe('backoff');
  });

  it('never shows restricted text, or corrects spelling from it, to other people', async () => {
    for (const query of ['zanzibar', 'zanzibr', 'zanz', 'marmalade', 'replay console']) {
      expect(await find(query), query).toEqual([]);
    }
    expect(await find('zanzibar', ['staff'])).toEqual(['/webhooks#internal']);
    expect(await find('marmalade', ['staff'])).toEqual([]);
    expect(await find('marmalade', ['partner'])).toEqual(['/partner#']);
    // Text after a restricted block belongs to the heading everyone can see.
    expect(await find('reject')).toEqual(['/webhooks#signatures']);
  });

  it('keeps versions apart unless all are asked for', async () => {
    expect(await find('callbacks')).toEqual([]);
    expect(await find('callbacks', [], 'v1')).toEqual(['/old#']);
    expect(await find('callbacks', [], 'all')).toEqual(['/old#']);
  });

  it('narrows results to a tag', async () => {
    expect(await find('signature', [], 'v2', 'events')).not.toContain('/retries#');
  });

  it('keeps each language in its own partition, so a query finds only the reader’s', async () => {
    const pages = [
      page('/guide', 'Guide', tree(p('Kestrel webhooks.'))),
      page('/ja/guide', 'ガイド', tree(p('Kestrel webhooks.')), { language: 'ja' }),
    ];
    const parts = buildIndex(pages, 'en');
    expect(parts.map((part) => part.language).sort()).toEqual(['en', 'ja']);
    const of = (language: string): PartitionSource[] =>
      parts
        .filter((part) => part.language === language)
        .map((part) => ({ version: part.version, read: async (name) => JSON.parse(part.files[name]!) }));
    expect((await search(of('en'), 'kestrel')).map((hit) => hit.route)).toEqual(['/guide']);
    expect((await search(of('ja'), 'kestrel')).map((hit) => hit.route)).toEqual(['/ja/guide']);
  });

  it('still finds every word when the index is cut into many files', async () => {
    const many = Array.from({ length: 400 }, (_, i) =>
      page(`/p${i}`, `Page ${i}`, tree(p(Array.from({ length: 30 }, (_, j) => `word${i}x${j}`).join(' ')))),
    );
    const parts = buildIndex(many, 'en');
    expect(Object.keys(parts[0]!.files).filter((f) => f.startsWith('terms-')).length).toBeGreaterThan(1);
    for (const n of [0, 199, 399]) {
      const [hit] = await search(sources([], 'v2', parts), `word${n}x29 `);
      expect(hit?.route).toBe(`/p${n}`);
    }
  });
});

describe('diagrams', () => {
  it('keeps the words shown in a diagram, not its source', () => {
    const [section] = sectionsOf({
      type: 'root',
      children: [
        {
          type: 'code',
          lang: 'mermaid',
          meta: null,
          value: 'flowchart LR\n  A[Your app] -->|POST /events| B(Kestrel)\n  B --> D[(Retry queue)]',
        },
      ],
    });
    expect(section!.code.trim()).toBe('Your app · POST /events · Kestrel · Retry queue');
  });
});
