/**
 * The settings block at the top of a page, read and written without the compiler.
 *
 * The compiler reads front matter to build a page; an agent needs to read it to know what
 * a page says about itself, and to write it back without disturbing keys it did not touch.
 * Keeping the block intact is what makes an edit a small diff instead of a rewrite.
 */
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

const BLOCK = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export interface FrontMatter {
  /** The keys as written. Unknown keys are kept, so an edit never drops one. */
  data: Record<string, unknown>;
  /** Everything after the block. */
  body: string;
}

export function readFrontMatter(text: string): FrontMatter {
  const match = BLOCK.exec(text);
  if (!match) return { data: {}, body: text };
  let data: Record<string, unknown> = {};
  try {
    const parsed = parseYaml(match[1] ?? '', { maxAliasCount: 20 });
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    // A broken block is the compiler's problem to report. An edit keeps the text as it is.
    return { data: {}, body: text };
  }
  return { data, body: text.slice(match[0].length) };
}

/** The keys a person reads first, so a written block looks like the ones already there. */
const FIRST = ['title', 'sidebarTitle', 'description', 'icon', 'tags', 'audience'];

export function writeFrontMatter(data: Record<string, unknown>, body: string): string {
  const keys = [
    ...FIRST.filter((key) => data[key] !== undefined),
    ...Object.keys(data).filter((key) => !FIRST.includes(key) && data[key] !== undefined),
  ];
  if (keys.length === 0) return `${body.trim()}\n`;
  const ordered: Record<string, unknown> = {};
  for (const key of keys) ordered[key] = data[key];
  const block = stringifyYaml(ordered, { lineWidth: 0 }).trimEnd();
  return `---\n${block}\n---\n\n${body.trim()}\n`;
}
