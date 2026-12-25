/**
 * Reads Markdown or MDX into a tree that remembers where every piece sits in the file.
 *
 * The published site uses another parser (Sätteri), which is native code and does not run
 * under the dashboard's security policy. The two agree on what a page means; that agreement
 * is tested over real pages, not assumed. Nothing in a page is ever executed here.
 */
import type { Nodes, Root } from 'mdast';
import { type Extension, fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { gfm } from 'micromark-extension-gfm';
import { mdxjs } from 'micromark-extension-mdxjs';

export type PageFormat = 'md' | 'mdx';

export const formatOf = (path: string): PageFormat => (/\.mdx$/i.test(path) ? 'mdx' : 'md');

/** The page has a mistake that stops it from being read, and so from being published. */
export class PageSyntaxError extends Error {
  readonly line: number | null;
  constructor(message: string, line: number | null) {
    super(message);
    this.name = 'PageSyntaxError';
    this.line = line;
  }
}

/** Stand-ins for the braces of `{#my-id}`. Unicode sets these two aside; no text uses them. */
const OPEN = '\uFDD0';
const CLOSE = '\uFDD1';

/** Puts the real braces back into text read from a masked page. */
export const unmask = (text: string): string => text.replaceAll(OPEN, '{').replaceAll(CLOSE, '}');

/**
 * MDX would read the id in `## Setup {#setup}` as code and refuse it. The compiler escapes
 * it first; here the braces are swapped for stand-ins of the same length, so that every
 * position still points at the right letter of the file.
 */
function maskHeadingIds(source: string): string {
  if (!source.includes('{#')) return source;
  let fence: string | null = null;
  return source.replace(/[^\n]*(?:\n|$)/g, (line) => {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?\n?$/.exec(line)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = null;
      return line;
    }
    const open = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);
    if (open && (open[1]![0] === '~' || !open[2]!.includes('`'))) {
      fence = open[1]!;
      return line;
    }
    if (!/^#{1,6}\s/.test(line)) return line;
    return line.replace(/(?<!\\)\{(#[\p{L}\p{N}_.-]+)\}(\s*)$/u, `${OPEN}$1${CLOSE}$2`);
  });
}

// The add-on that turns bare addresses into links after parsing makes nodes with no position.
// Addresses the parser itself recognizes are still links; the rest stay ordinary text.
const gfmNodes: Extension[] = gfmFromMarkdown().map((extension) => ({ ...extension, transforms: [] }));

export function parseMarkdown(source: string, format: PageFormat): Root {
  const mdx = format === 'mdx';
  try {
    return fromMarkdown(mdx ? maskHeadingIds(source) : source, {
      extensions: mdx ? [gfm(), mdxjs()] : [gfm()],
      mdastExtensions: mdx ? [gfmNodes, mdxFromMarkdown()] : [gfmNodes],
    });
  } catch (error) {
    const failure = error as { reason?: string; message: string; line?: number };
    throw new PageSyntaxError(failure.reason ?? failure.message, failure.line ?? null);
  }
}

/** Where a node begins and ends in the text it was read from. */
export function range(node: Nodes): { from: number; to: number } {
  return { from: node.position!.start.offset!, to: node.position!.end.offset! };
}

/** The part of a file before its text: a byte order mark, and the settings block. */
const HEAD =
  /^\uFEFF?(?:(?:---[ \t]*\r?\n(?:[^\n]*\n)*?---|\+\+\+[ \t]*\r?\n(?:[^\n]*\n)*?\+\+\+)[ \t]*(?:\r?\n|$))?/;

/** Cuts a file into its settings block, which the editor shows as a form, and its text. */
export function splitHead(file: string): { head: string; body: string } {
  const head = HEAD.exec(file)?.[0] ?? '';
  return { head, body: file.slice(head.length) };
}
