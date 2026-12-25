/**
 * Saves an edited page.
 *
 * Saving is a proposal that has to prove itself. The changed blocks are written, everything
 * else is copied, and the result is read again from scratch. Only when it says exactly what
 * the screen says is it accepted. If it does not, the blocks that differ are written more
 * carefully, and if that also fails the save is refused and the file is left alone.
 */
import type { Node as PageNode } from '@tiptap/pm/model';
import type { Care } from './inline.ts';
import { meaningOf } from './meaning.ts';
import { type Opened, openPage } from './open.ts';
import { CannotWrite, partsOf, styleOf, Writer } from './write.ts';

export type Saved =
  | { ok: true; text: string }
  /** `block` is the position, among the page's blocks, of the first one that could not be saved. */
  | { ok: false; block: number };

export function savePage(page: Opened, now: PageNode): Saved {
  if (now.eq(page.doc)) return { ok: true, text: page.source };
  const wanted = partsOf(now).map(meaningOf);
  let failed = 0;
  for (const care of [0, 1, 2] as Care[]) {
    let text: string;
    try {
      text = new Writer(page, styleOf(page.source), care).wholePage(now);
    } catch (error) {
      if (!(error instanceof CannotWrite)) throw error;
      continue;
    }
    const wrong = firstDifference(page, text, wanted, now);
    if (wrong === -1) return { ok: true, text };
    failed = wrong;
  }
  return { ok: false, block: failed };
}

/** Reads the written page and returns the first block that says something else, or -1. */
function firstDifference(page: Opened, text: string, wanted: string[], now: PageNode): number {
  let read: PageNode;
  try {
    read = openPage(text, page.format, now.type.schema).doc;
  } catch {
    return 0;
  }
  const found = partsOf(read).map(meaningOf).filter(Boolean);
  let at = 0;
  for (let index = 0; index < wanted.length; index++) {
    if (wanted[index] === '') continue;
    if (found[at] !== wanted[index]) return index;
    at += 1;
  }
  return at === found.length ? -1 : wanted.length - 1;
}
