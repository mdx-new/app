/**
 * Edits a page the way people do and reports anything that went wrong. Used by the tests on
 * the pages in this repository and by `tooling/roundtrip.ts` on pages from anywhere.
 *
 * It holds the editor to four promises:
 *   1. Opening and saving gives back the same bytes, even when every block is examined.
 *   2. A word typed into any paragraph, heading, item or cell adds that word and changes
 *      nothing else in the file.
 *   3. A larger edit leaves every other block's bytes as they were.
 *   4. What the page means after saving is what the screen showed.
 */
import { type Node as PageNode, Slice } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { type Opened, openPage } from './open.ts';
import { type PageFormat, PageSyntaxError } from './parse.ts';
import { savePage } from './save.ts';
import { pageSchema } from './schema.ts';
import { partsOf, styleOf, Writer } from './write.ts';

export interface Report {
  /** Why the page could not be opened at all, or null. */
  unreadable: string | null;
  blocks: number;
  /** Blocks shown as protected source. */
  protectedBlocks: number;
  edits: number;
  /** Edits the editor declined to save. The file is safe, but the writer is stopped. */
  refused: string[];
  /** Broken promises. There must never be any. */
  damage: string[];
  /** One saved version per kind of edit, for further checks by the caller. */
  samples: { edit: string; text: string }[];
}

const WORD = 'zqxword';

/** A repeatable stream of numbers, so a failure can be looked at again. */
function numbers(seed: string): (below: number) => number {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * below);
  };
}

/** The address around a letter, when it was written bare (`https://…`) rather than as a link. */
function inBareAddress(page: Opened, node: PageNode, offset: number): { from: number; to: number } | null {
  const units = page.places.get(node)?.text?.units() ?? [];
  const bare = (index: number) =>
    units[index]?.wraps.some((wrap) => wrap.type === 'link' && !wrap.open?.startsWith('[')) ?? false;
  let from = bare(offset) ? offset : offset - 1;
  if (!bare(from)) return null;
  let to = from;
  while (bare(from - 1)) from -= 1;
  while (bare(to + 1)) to += 1;
  // One more on each side, for the pointed brackets some people put around an address.
  return { from: units[from]!.from - 1, to: units[to]!.to + 1 };
}

export function exercise(source: string, format: PageFormat, seed: string, limit = 12): Report {
  const schema = pageSchema();
  const report: Report = {
    unreadable: null,
    blocks: 0,
    protectedBlocks: 0,
    edits: 0,
    refused: [],
    damage: [],
    samples: [],
  };
  let page: Opened;
  try {
    page = openPage(source, format, schema);
  } catch (error) {
    if (!(error instanceof PageSyntaxError)) throw error;
    report.unreadable = `line ${error.line}: ${error.message}`;
    return report;
  }
  const blocks = partsOf(page.doc);
  report.blocks = blocks.length;
  report.protectedBlocks = blocks.filter((block) => block.type.name === 'sourceBlock').length;

  // Examined block by block: copies of every node, so nothing passes by being the same object.
  const copy = schema.nodeFromJSON(page.doc.toJSON());
  if (new Writer(page, styleOf(source), 0).wholePage(copy) !== source) report.damage.push('open and save');

  const pick = numbers(seed);
  const texts: { node: PageNode; at: number }[] = [];
  page.doc.descendants((node, at) => {
    if (node.isTextblock && node.type.name !== 'codeBlock') texts.push({ node, at });
  });
  const chosen =
    texts.length <= limit ? texts : Array.from({ length: limit }, () => texts[pick(texts.length)]!);

  const attempt = (
    edit: string,
    change: (tr: Transaction) => Transaction,
    check: (text: string) => string | null,
  ) => {
    const state = EditorState.create({ doc: copy });
    let now: PageNode;
    try {
      now = change(state.tr).doc;
      now.check();
    } catch {
      return; // The document does not allow this edit, so the screen would not either.
    }
    report.edits += 1;
    const saved = savePage(page, now);
    if (!saved.ok) {
      report.refused.push(`${edit}: block ${saved.block}`);
      return;
    }
    const wrong = check(saved.text);
    if (wrong) report.damage.push(`${edit}: ${wrong}`);
    if (!report.samples.some((sample) => sample.edit === edit))
      report.samples.push({ edit, text: saved.text });
  };

  /** Every block but those from `from` to `to` must still be there, byte for byte, in order. */
  const others = (from: number, to: number) => (text: string) => {
    const place = (index: number) => page.places.get(blocks[index]!);
    const before = from > 0 ? place(from - 1) : null;
    const after = to < blocks.length ? place(to) : null;
    if (before && !text.startsWith(source.slice(0, before.to))) return 'an earlier block changed';
    if (after && !text.endsWith(source.slice(after.from))) return 'a later block changed';
    return null;
  };
  const blockAt = (at: number) => page.doc.resolve(at).index(0);
  for (const { node, at } of chosen) {
    const inside = at + 1 + pick(node.content.size + 1);
    const place = page.places.get(node)?.text;
    const vacant = !place || place.from === place.to;
    attempt(
      vacant ? 'fill an empty place' : `type in ${node.type.name}`,
      (tr) => tr.insertText(WORD, inside),
      (text) => {
        const found = text.indexOf(WORD);
        if (text.replace(WORD, '') === source) return null;
        // Typed behind a heading's id, the word goes before the id, with a space of its own.
        if (node.type.name === 'heading' && text.replace(` ${WORD}`, '') === source) return null;
        // `_so_` has to become `*so*` when a letter is typed right against it.
        const signs = (words: string) => words.replaceAll('_', '*');
        if (signs(text.replace(WORD, '')) === signs(source)) return null;
        // An address that is its own label has to be written out once its label differs from it.
        const link = inBareAddress(page, node, inside - at - 1);
        if (link && text.startsWith(source.slice(0, link.from)) && text.endsWith(source.slice(link.to)))
          return null;
        // A place that was empty in the file gets its block written out; the others must not move.
        if (vacant && others(blockAt(at), blockAt(at) + 1)(text) === null) return null;
        return `more than the word changed: ${JSON.stringify(text.slice(Math.max(0, found - 60), found + 70))}`;
      },
    );
  }

  const startOf = (index: number) => blocks.slice(0, index).reduce((sum, block) => sum + block.nodeSize, 0);

  for (let round = 0; round < Math.min(limit / 3, blocks.length); round++) {
    const index = pick(blocks.length);
    const block = blocks[index]!;
    const at = startOf(index);
    const end = at + block.nodeSize;
    const only = others(index, index + 1);
    if (blocks.length > 1) attempt('delete a block', (tr) => tr.delete(at, end), only);
    attempt(
      'add a paragraph',
      (tr) =>
        tr.insert(
          end,
          schema.nodes.paragraph!.create(null, schema.text('Added * here_ with [signs] & <more> {x}')),
        ),
      others(index + 1, index + 1),
    );
    if (index > 0) {
      attempt(
        'move a block up',
        (tr) => tr.delete(at, end).insert(startOf(index - 1), block),
        others(index - 1, index + 1),
      );
    }
    const own = texts.filter((text) => text.at >= at && text.at < end);
    const text = own[pick(own.length)];
    if (!text || text.node.content.size < 4) continue;
    const from = text.at + 1 + pick(text.node.content.size - 2);
    const to = from + 1 + pick(text.at + text.node.content.size - from);
    attempt('make text bold', (tr) => tr.addMark(from, to, schema.marks.bold!.create()), only);
    attempt(
      'make text a link',
      (tr) => tr.addMark(from, to, schema.marks.link!.create({ href: '/a_b(c)?d=e&f' })),
      only,
    );
    attempt('delete some text', (tr) => tr.delete(from, to), only);
    attempt('replace some text', (tr) => tr.insertText('new `text` a|b #1. *x*', from, to), only);
    if (text.node.type.name === 'paragraph') {
      attempt('split a paragraph', (tr) => tr.split(from), only);
      attempt(
        'turn into a heading',
        (tr) => tr.setBlockType(text.at + 1, text.at + 1, schema.nodes.heading!, { level: 3 }),
        only,
      );
      attempt(
        'paste two paragraphs',
        (tr) => {
          const paste = schema.nodes.doc!.create(null, [
            schema.nodes.paragraph!.create(null, schema.text('First pasted')),
            schema.nodes.paragraph!.create(null, schema.text('Second pasted')),
          ]);
          return tr.replaceRange(from, to, new Slice(paste.content, 1, 1));
        },
        only,
      );
    }
  }
  return report;
}
