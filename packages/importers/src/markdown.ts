/**
 * Material for MkDocs has its own Markdown dialect: admonitions written with `!!!`,
 * content tabs with `===`, collapsible blocks with `???`, and a pile of pymdownx extras.
 * This turns them into the MDX.new way (GitHub callouts, the Tabs component) and records
 * anything it could not translate, so nothing is lost without saying so.
 */
import { type ImportReport, note } from './report.ts';

export interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  /** Reads a file for a snippet include. Returns null when it is missing. */
  read?: (relative: string) => string | null;
  report: ImportReport;
  /** False turns tab groups into labelled sections instead (a page that cannot be MDX). */
  tabs?: boolean;
}

/** Material admonition types, mapped to the five GitHub callout kinds. */
const CALLOUTS: Record<string, string> = {
  note: 'NOTE',
  abstract: 'NOTE',
  summary: 'NOTE',
  tldr: 'NOTE',
  info: 'NOTE',
  todo: 'NOTE',
  example: 'NOTE',
  quote: 'NOTE',
  cite: 'NOTE',
  tip: 'TIP',
  hint: 'TIP',
  success: 'TIP',
  check: 'TIP',
  done: 'TIP',
  important: 'IMPORTANT',
  question: 'IMPORTANT',
  faq: 'IMPORTANT',
  warning: 'WARNING',
  caution: 'WARNING',
  attention: 'WARNING',
  danger: 'CAUTION',
  error: 'CAUTION',
  failure: 'CAUTION',
  fail: 'CAUTION',
  bug: 'CAUTION',
  missing: 'CAUTION',
};

const ADMONITION = /^([ \t]*)(!!!|\?\?\?\+?)\s*([\w-]+)(.*)$/;
const TAB = /^([ \t]*)===!?\+?\s*["'](.*)["']\s*$/;
const SNIPPET = /^[ \t]*--8<--[ \t]+["']([^"']+)["'][ \t]*$/;
const ATTR_LIST = /\{:[^{}]*\}|[ \t]*\{[ \t]*[#.][^{}]*\}[ \t]*$/;

/**
 * The fence marker on a line, if it opens or closes a code block. A fence inside a
 * blockquote (`> ````django`) still counts, because its content is still code.
 */
export function fenceOf(line: string): string | null {
  const withoutQuotes = line.replace(/^(?:[ ]{0,3}>[ ]?)+/, '');
  return /^[ \t]*(`{3,}|~{3,})/.exec(withoutQuotes)?.[1] ?? null;
}

/** True when `marker` ends the fence opened by `open` (same character, at least as long). */
export function closesFence(marker: string | null, open: string): boolean {
  if (marker === null) return false;
  return marker.startsWith(open[0]!) && marker.length >= open.length;
}

/** How many columns of whitespace a line starts with. A tab counts as four. */
function indentOf(line: string): number {
  let columns = 0;
  for (const character of line) {
    if (character === ' ') columns += 1;
    else if (character === '\t') columns += 4;
    else break;
  }
  return columns;
}

/** Removes up to `columns` of leading whitespace, never content. */
function stripIndent(line: string, columns: number): string {
  let left = columns;
  let at = 0;
  while (left > 0 && at < line.length) {
    const character = line[at]!;
    if (character === ' ') left -= 1;
    else if (character === '\t') left -= 4;
    else break;
    at += 1;
  }
  return line.slice(at);
}

interface Block {
  body: string[];
  next: number;
}

/** Lines under `start` that are indented more than `indent`, with that indentation removed. */
function collectIndented(lines: string[], start: number, indent: number): Block {
  const body: string[] = [];
  let at = start;
  while (at < lines.length) {
    const line = lines[at]!;
    if (line.trim() === '') {
      body.push('');
      at += 1;
      continue;
    }
    if (indentOf(line) <= indent) break;
    body.push(stripIndent(line, indent + 4));
    at += 1;
  }
  while (body.length && body.at(-1)!.trim() === '') body.pop();
  return { body, next: at };
}

function count(report: ImportReport, name: string): void {
  report.converted[name] = (report.converted[name] ?? 0) + 1;
}

/** One line that is not part of an admonition or a tab: translate what can be. */
function convertLine(line: string, context: ConvertContext): string {
  const snippet = SNIPPET.exec(line);
  if (snippet) {
    const target = snippet[1]!;
    const content = context.read?.(target) ?? null;
    if (content === null) {
      note(
        context.report.skipped,
        context.file,
        `A snippet include of "${target}" was left out: the file was not found.`,
      );
      return `<!-- missing snippet: ${target} -->`;
    }
    count(context.report, 'snippets');
    return content.replace(/\r?\n$/, '');
  }

  // mkdocstrings and other generators write a directive line the build expands.
  const directive = /^[ \t]*:::[ \t]*(\S.*)$/.exec(line);
  if (directive) {
    note(
      context.report.skipped,
      context.file,
      `A generated section (":::" ${directive[1]!.trim()}) was left out.`,
    );
    return `<!-- generated section left out: ${directive[1]!.trim()} -->`;
  }

  let out = line;
  // attr_list: a heading keeps its text, the { #id .class } is dropped.
  const heading =
    /^(#{1,6}[ \t]+.*?)[ \t]*\{:[^{}]*\}[ \t]*$/.exec(out) ??
    /^(#{1,6}[ \t]+.*?)[ \t]*\{[ \t]*[#.][^{}]*\}[ \t]*$/.exec(out);
  if (heading) {
    note(
      context.report.warnings,
      context.file,
      'Attributes on a heading ({ #id .class }) were dropped; a link to that anchor may stop working.',
    );
    out = heading[1]!;
  }

  if (/[ \t]\{:[^{}]*\}[ \t]*$/.test(out)) {
    note(
      context.report.warnings,
      context.file,
      'An inline attribute list ({: .class }) was dropped. The styling it asked for is gone.',
    );
    out = out.replace(ATTR_LIST, '').trimEnd();
  }

  if (/\{%|%\}|\{\{/.test(out)) {
    note(
      context.report.warnings,
      context.file,
      'Jinja template code ({% %}, {{ }}) was kept as text; it will not run.',
    );
  }

  if (/:[a-z0-9_+-]+(?:-[a-z0-9_+-]+)+:/i.test(out)) {
    note(
      context.report.warnings,
      context.file,
      'An icon or emoji shortcode (:material-…:, :fontawesome-…:) was kept as text.',
    );
  }

  const before = out;
  out = out
    // pymdownx.critic, in its default "view" mode: changes are shown, not applied.
    .replace(/\{--(.+?)--\}/g, '<del>$1</del>')
    .replace(/\{\+\+(.+?)\+\+\}/g, '<ins>$1</ins>')
    .replace(/\{~~(.+?)~>(.+?)~~\}/g, '<del>$1</del><ins>$2</ins>')
    .replace(/\{==(.+?)==\}/g, '<mark>$1</mark>')
    // pymdownx.mark, caret, tilde. Pairs before the single-character forms.
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    .replace(/\^\^([^^\n]+)\^\^/g, '<ins>$1</ins>')
    .replace(/\^([^\s^\n]+)\^/g, '<sup>$1</sup>')
    .replace(/(?<!~)~([^\s~\n]+)~(?!~)/g, '<sub>$1</sub>');
  if (out !== before) count(context.report, 'inline formatting');

  if (/\{>>.+?<<\}/.test(out)) {
    note(context.report.warnings, context.file, 'A critic comment ({>> … <<}) was kept as text.');
  }
  if (/^\*\[[^\]]+\]:\s/.test(out)) {
    note(
      context.report.warnings,
      context.file,
      'An abbreviation definition (*[HTML]: …) was kept as text; the abbreviation is not turned into a tooltip.',
    );
  }

  // pymdownx.keys: ++ctrl+alt+del++ becomes Ctrl+Alt+Del in keycaps.
  const keys = /\+\+([a-z0-9+ _-]+)\+\+/gi;
  if (keys.test(out)) {
    count(context.report, 'keyboard shortcuts');
    out = out.replace(keys, (_, combo: string) =>
      combo
        .split('+')
        .map((key) => key.trim())
        .filter(Boolean)
        .map((key) => `<kbd>${key.charAt(0).toUpperCase()}${key.slice(1)}</kbd>`)
        .join('+'),
    );
  }
  return out;
}

/** Splits front matter off, so nothing inside it is translated. */
function splitFrontMatter(lines: string[]): { front: string[]; rest: string[] } {
  if (lines[0]?.trim() !== '---') return { front: [], rest: lines };
  const end = lines.findIndex((line, at) => at > 0 && (line.trim() === '---' || line.trim() === '...'));
  if (end === -1) return { front: [], rest: lines };
  return { front: lines.slice(0, end + 1), rest: lines.slice(end + 1) };
}

function titleOf(rest: string): string | undefined {
  return /"([^"]*)"/.exec(rest)?.[1] ?? /'([^']*)'/.exec(rest)?.[1];
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function convertBody(lines: string[], context: ConvertContext): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let at = 0;

  while (at < lines.length) {
    const line = lines[at]!;
    const marker = fenceOf(line);

    if (fence) {
      out.push(line);
      if (closesFence(marker, fence)) fence = null;
      at += 1;
      continue;
    }
    if (marker) {
      fence = marker;
      out.push(line);
      at += 1;
      continue;
    }

    const admonition = ADMONITION.exec(line);
    if (admonition) {
      const [, indent = '', marker = '', type = 'note', rest = ''] = admonition;
      const { body, next } = collectIndented(lines, at + 1, indentOf(indent));
      const title = titleOf(rest);
      if (/\binline\b/.test(rest))
        note(context.report.warnings, context.file, 'An admonition marked "inline" became a normal callout.');
      if (!(type in CALLOUTS))
        note(context.report.warnings, context.file, `The admonition type "${type}" became a note.`);
      if (marker.startsWith('???')) {
        note(
          context.report.warnings,
          context.file,
          'A collapsible block (???) became an open callout; it no longer folds.',
        );
        count(context.report, 'collapsible blocks');
      } else {
        count(context.report, 'admonitions');
      }
      out.push(`> [!${CALLOUTS[type] ?? 'NOTE'}]`);
      if (title) out.push(`> **${title}**`, '>');
      for (const bodyLine of convertBody(body, context)) out.push(bodyLine ? `> ${bodyLine}` : '>');
      at = next;
      continue;
    }

    const tab = TAB.exec(line);
    if (tab) {
      const indent = indentOf(tab[1] ?? '');
      const tabs: { title: string; body: string[] }[] = [];
      let next = at;
      while (next < lines.length) {
        const match = TAB.exec(lines[next]!);
        if (!match || indentOf(match[1] ?? '') !== indent) break;
        const block = collectIndented(lines, next + 1, indent);
        tabs.push({ title: match[2]!, body: block.body });
        next = block.next;
        // Blank lines between tab groups belong to neither.
        while (next < lines.length && lines[next]!.trim() === '') next += 1;
      }
      count(context.report, 'tab groups');
      if (context.tabs === false) {
        for (const one of tabs) {
          out.push(`**${one.title}**`, '', ...convertBody(one.body, context), '');
        }
      } else {
        out.push('<Tabs>');
        for (const one of tabs) {
          out.push(`<Tab title="${escapeAttribute(one.title)}">`, '');
          out.push(...convertBody(one.body, context));
          out.push('', '</Tab>');
        }
        out.push('</Tabs>');
      }
      at = next;
      continue;
    }

    out.push(convertLine(line, context));
    at += 1;
  }
  return out;
}

/** A whole page, front matter included. */
export function convertMarkdown(text: string, context: ConvertContext): string {
  const { front, rest } = splitFrontMatter(text.split(/\r?\n/));
  return [...front, ...convertBody(rest, context)].join('\n');
}

/** The components this importer can produce, which only .mdx files understand. */
const COMPONENT = /<(Tabs|Tab|Sidenote|Tooltip|RequestExample|ResponseExample)\b/;

/** True when the page now uses components, so it has to be saved as .mdx. */
export function needsMdx(text: string): boolean {
  return COMPONENT.test(text);
}

/** Applies a change to the parts of a line that are not inside a code span. */
export function outsideCode(line: string, change: (text: string) => string): string {
  let out = '';
  let last = 0;
  let open: string | null = null;
  for (const match of line.matchAll(/(`+)/g)) {
    const ticks = match[1]!;
    const start = match.index!;
    if (open === null) {
      out += change(line.slice(last, start));
      open = ticks;
      last = start;
    } else if (ticks === open) {
      out += line.slice(last, start + ticks.length);
      open = null;
      last = start + ticks.length;
    }
  }
  // An unclosed run means the rest of the line is code.
  return out + (open === null ? change(line.slice(last)) : line.slice(last));
}

const VOID_TAG =
  /<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)((?:\s[^<>]*?)?)\s*\/?>/gi;

/**
 * Makes a page safe for the stricter MDX parser: HTML comments become JSX comments, void
 * tags are closed, and a literal brace is escaped (outside code), because MDX reads `{…}`
 * as an expression. Lines inside a code fence are left exactly as they are.
 */
export function toMdx(text: string): string {
  let fence: string | null = null;
  let comment = false;
  return text
    .split('\n')
    .map((line) => {
      const marker = fenceOf(line);
      if (fence) {
        if (closesFence(marker, fence)) fence = null;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      if (comment) {
        const end = line.indexOf('-->');
        if (end === -1) return line;
        comment = false;
        return `${line.slice(0, end)}*/}${line.slice(end + 3)}`;
      }
      let out = outsideCode(line, (part) => part.replace(/\{/g, '\\{').replace(/\}/g, '\\}'));
      out = out.replace(/<!--([\s\S]*?)-->/g, (_, body: string) => `{/*${body}*/}`);
      const open = out.lastIndexOf('<!--');
      if (open !== -1) {
        comment = true;
        out = `${out.slice(0, open)}{/*${out.slice(open + 4)}`;
      }
      return out.replace(VOID_TAG, (whole, tag: string, rest: string) =>
        rest.trimEnd().endsWith('/') ? whole : `<${tag}${rest} />`,
      );
    })
    .join('\n');
}
