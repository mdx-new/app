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
  /** False turns tab groups into labeled sections instead (a page that cannot be MDX). */
  tabs?: boolean;
}

/** Material admonition types, mapped to the five GitHub callout kinds. */
export const CALLOUTS: Record<string, string> = {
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

interface FenceLine {
  /** The run of fence characters. */
  run: string;
  /** What follows the run: empty when closing, the info string when opening. */
  rest: string;
}

/** The fence run and the text after it on a line, ignoring a blockquote prefix. */
function fenceLine(line: string): FenceLine | null {
  const withoutQuotes = line.replace(/^(?:[ ]{0,3}>[ ]?)+/, '');
  const match = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(withoutQuotes);
  if (!match) return null;
  const run = match[1]!;
  const rest = match[2]!.trim();
  // A backtick fence's info string may not contain a backtick (CommonMark).
  if (run[0] === '`' && rest.includes('`')) return null;
  return { run, rest };
}

/**
 * True when a line really ends the fence opened with `open`: the same character,
 * at least as long, and nothing but fence characters and whitespace. A line like
 * ```js inside a fence is an example, not the end of the block.
 */
function isClosingFence(line: FenceLine | null, open: string): boolean {
  if (line === null || line.rest !== '') return false;
  return line.run[0] === open[0] && line.run.length >= open.length;
}

/** How many columns of whitespace a line starts with. A tab counts as four. */
export function indentOf(line: string): number {
  let columns = 0;
  for (const character of line) {
    if (character === ' ') columns += 1;
    else if (character === '\t') columns += 4;
    else break;
  }
  return columns;
}

/** Removes up to `columns` of leading whitespace, never content. */
export function stripIndent(line: string, columns: number): string {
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

/**
 * pymdownx.critic's shown changes: `{~~old~>new~~}` becomes a deletion and an insertion.
 * This is a hand-written scan, not a regex, because the lazy pattern restarted its search
 * at every `~>`: a long run of `~>` with no closing `~~}` took time quadratic in its length.
 */
function criticChanges(text: string): string {
  let out = '';
  let at = 0;
  while (at < text.length) {
    if (!text.startsWith('{~~', at)) {
      out += text[at]!;
      at += 1;
      continue;
    }
    const middle = text.indexOf('~>', at + 3);
    const close = middle === -1 ? -1 : text.indexOf('~~}', middle + 2);
    if (middle === -1 || close === -1) {
      // No later opener can pair either: any `~~}` it needs would lie beyond this point.
      out += text.slice(at);
      break;
    }
    out += `<del>${text.slice(at + 3, middle)}</del><ins>${text.slice(middle + 2, close)}</ins>`;
    at = close + 3;
  }
  return out;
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

  // One flat character class, then a check for the hyphen: nesting `-…` inside `[…-]+`
  // backtracks for minutes on a table rule like `| :------- | :------- |`.
  if (/:[a-z0-9_+-]+:/i.test(out) && out.match(/:[a-z0-9_+-]+:/gi)?.some((one) => one.includes('-'))) {
    note(
      context.report.warnings,
      context.file,
      'An icon or emoji shortcode (:material-…:, :fontawesome-…:) was kept as text.',
    );
  }

  const before = out;
  let shortcuts = false;
  // A code span keeps its text: `H~2~O` must not become `H<sub>2</sub>O`.
  out = outsideCode(out, (part) => {
    const formatted = criticChanges(
      part
        // pymdownx.critic, in its default "view" mode: changes are shown, not applied.
        .replace(/\{--(.+?)--\}/g, '<del>$1</del>')
        .replace(/\{\+\+(.+?)\+\+\}/g, '<ins>$1</ins>'),
    )
      .replace(/\{==(.+?)==\}/g, '<mark>$1</mark>')
      // pymdownx.mark, caret, tilde. Pairs before the single-character forms.
      .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
      .replace(/\^\^([^^\n]+)\^\^/g, '<ins>$1</ins>')
      .replace(/\^([^\s^\n]+)\^/g, '<sup>$1</sup>')
      .replace(/(?<!~)~([^\s~\n]+)~(?!~)/g, '<sub>$1</sub>');
    // pymdownx.keys: ++ctrl+alt+del++ becomes Ctrl+Alt+Del in keycaps.
    return formatted.replace(/\+\+([a-z0-9+ _-]+)\+\+/gi, (_, combo: string) => {
      shortcuts = true;
      return combo
        .split('+')
        .map((key) => key.trim())
        .filter(Boolean)
        .map((key) => `<kbd>${key.charAt(0).toUpperCase()}${key.slice(1)}</kbd>`)
        .join('+');
    });
  });
  if (out !== before) count(context.report, 'inline formatting');
  if (shortcuts) count(context.report, 'keyboard shortcuts');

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

  return out;
}

/** Splits front matter off, so nothing inside it is translated. */
export function splitFrontMatter(lines: string[]): { front: string[]; rest: string[] } {
  if (!/^---\s*$/.test(lines[0] ?? '')) return { front: [], rest: lines };
  const end = lines.findIndex((line, at) => at > 0 && /^(?:---|\.\.\.)\s*$/.test(line));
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
  // CommonMark: four columns of indent after a blank line mean a code block, not text.
  // Without this, an example like `    !!! note` would be converted as an admonition.
  let indented = false;
  let afterBlank = true;
  let at = 0;

  while (at < lines.length) {
    const line = lines[at]!;

    if (fence) {
      out.push(line);
      if (isClosingFence(fenceLine(line), fence)) fence = null;
      at += 1;
      continue;
    }

    if (indented) {
      if (line.trim() === '' || indentOf(line) >= 4) {
        out.push(line);
        at += 1;
        continue;
      }
      indented = false;
    }

    if (line.trim() === '') {
      out.push(line);
      afterBlank = true;
      at += 1;
      continue;
    }

    if (afterBlank && indentOf(line) >= 4) {
      indented = true;
      out.push(line);
      at += 1;
      continue;
    }
    afterBlank = false;

    const marker = fenceLine(line);
    if (marker) {
      fence = marker.run;
      out.push(line);
      at += 1;
      continue;
    }

    // A quote is converted one level in, so an admonition or tab group inside it works.
    // The lines are put back under the same ">" afterwards.
    const quoted = /^([ \t]*>[ \t]?)(.*)$/.exec(line);
    if (quoted) {
      const inner: string[] = [];
      let next = at;
      while (next < lines.length) {
        const match = /^[ \t]*>[ \t]?(.*)$/.exec(lines[next]!);
        if (!match) break;
        inner.push(match[1]!);
        next += 1;
      }
      for (const innerLine of convertBody(inner, context))
        out.push(innerLine === '' ? '>' : `> ${innerLine}`);
      at = next;
      continue;
    }

    const admonition = ADMONITION.exec(line);
    if (admonition) {
      const [, indent = '', marker = '', rawType = 'note', rest = ''] = admonition;
      // Material writes `!!! Warning` as often as `!!! warning`.
      const type = rawType.toLowerCase();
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
      const callout: string[] = [`> [!${CALLOUTS[type] ?? 'NOTE'}]`];
      if (title) callout.push(`> **${title}**`, '>');
      for (const bodyLine of convertBody(body, context)) callout.push(bodyLine ? `> ${bodyLine}` : '>');
      // The marker may sit inside a list item: its lines belong at the same indentation.
      for (const calloutLine of callout) out.push(indent + calloutLine);
      at = next;
      continue;
    }

    const tab = TAB.exec(line);
    if (tab) {
      const indentText = tab[1] ?? '';
      const indent = indentOf(indentText);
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
      const group: string[] = [];
      if (context.tabs === false) {
        for (const one of tabs) {
          group.push(`**${one.title}**`, '', ...convertBody(one.body, context), '');
        }
      } else {
        group.push('<Tabs>');
        for (const one of tabs) {
          group.push(`<Tab title="${escapeAttribute(one.title)}">`, '');
          group.push(...convertBody(one.body, context));
          group.push('', '</Tab>');
        }
        group.push('</Tabs>');
      }
      // Like an admonition, a tab group inside a list keeps the list's indentation.
      for (const groupLine of group) out.push(groupLine === '' ? '' : indentText + groupLine);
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
const COMPONENT = /<(Tabs|Tab|Callout|Accordion|Sidenote|Tooltip|RequestExample|ResponseExample)\b/;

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
 * Escapes literal braces for MDX, except already-escaped `\{`/`\}`, JSX comments
 * `{/* … *\/}`, and braces inside a JSX opening tag (quoted attributes or `{2}`).
 */
function escapeBraces(text: string): string {
  const escapePart = (part: string) =>
    part.replace(/(\\*)[{}]/g, (whole, slashes: string) =>
      slashes.length % 2 === 0 ? `${slashes}\\${whole.at(-1)}` : whole,
    );
  const skipTags = (segment: string): string => {
    let out = '';
    let last = 0;
    for (const match of segment.matchAll(/<[A-Za-z][^<>]*>/g)) {
      const start = match.index!;
      out += escapePart(segment.slice(last, start)) + match[0];
      last = start + match[0].length;
    }
    return out + escapePart(segment.slice(last));
  };
  let out = '';
  let last = 0;
  for (const comment of text.matchAll(/\{\/\*[\s\S]*?\*\/\}/g)) {
    const start = comment.index!;
    out += skipTags(text.slice(last, start)) + comment[0];
    last = start + comment[0].length;
  }
  return out + skipTags(text.slice(last));
}

/** Splits text at its formulas, so nothing changes inside one. */
export function outsideMath(text: string, change: (text: string) => string): string {
  let out = '';
  let last = 0;
  for (const match of text.matchAll(/(?<![\\$])(\${1,2})(?![\s$])([^$]*?[^$\s\\])\1(?![\d$])/g)) {
    out += change(text.slice(last, match.index)) + match[0];
    last = match.index + match[0].length;
  }
  return out + change(text.slice(last));
}

/**
 * Makes a page safe for the stricter MDX parser: HTML comments become JSX comments, void
 * tags are closed, and a literal brace is escaped (outside code and math), because MDX
 * reads `{…}` as an expression. Lines inside a code fence or `$$` math block are left
 * exactly as they are.
 */
export function toMdx(text: string, options: { math?: boolean } = {}): string {
  // Front matter is YAML, not MDX: escaping its braces would break the page.
  const { front, rest } = splitFrontMatter(text.split('\n'));
  let fence: string | null = null;
  let mathBlock = false;
  let comment = false;
  let jsxComment = false;
  const body = rest.map((line) => {
    const marker = fenceLine(line);
    if (fence) {
      if (isClosingFence(marker, fence)) fence = null;
      return line;
    }
    if (options.math && mathBlock) {
      if (/^[ \t]*\$\$[ \t]*$/.test(line) || line.trimEnd().endsWith('$$')) mathBlock = false;
      return line;
    }
    if (marker) {
      fence = marker.run;
      return line;
    }
    if (options.math && /^[ \t]*\$\$/.test(line)) {
      const restLine = line.trimStart().slice(2);
      if (!restLine.trimEnd().endsWith('$$') || restLine.trim() === '') mathBlock = true;
      return line;
    }
    // A trailing heading id (`{#my-id}`) is read by the compiler before MDX sees it.
    const headingIdMatch = /^#{1,6}\s/.test(line) ? /(\s*\{#[\p{L}\p{N}_.-]+\}\s*)$/u.exec(line) : null;
    const workLine = headingIdMatch ? line.slice(0, headingIdMatch.index) : line;
    const suffix = headingIdMatch ? headingIdMatch[1]! : '';
    const neutralize = (body: string) => body.replace(/\*\//g, '* /');
    const transformPlain = (part: string): string => {
      const escaped = escapeBraces(part);
      return escaped.replace(VOID_TAG, (whole, tag: string, attributes: string) =>
        attributes.trimEnd().endsWith('/') ? whole : `<${tag}${attributes} />`,
      );
    };
    const convertLineToMdx = (rawLine: string): string => {
      let out = '';
      let at = 0;
      let plainStart = 0;
      const flushPlain = (end: number) => {
        if (end <= plainStart) return;
        const segment = rawLine.slice(plainStart, end);
        out += options.math ? outsideMath(segment, transformPlain) : transformPlain(segment);
      };
      while (at < rawLine.length) {
        if (comment) {
          const end = rawLine.indexOf('-->', at);
          if (end === -1) return out + neutralize(rawLine.slice(at));
          out += `${neutralize(rawLine.slice(at, end))}*/}`;
          at = end + 3;
          plainStart = at;
          comment = false;
          continue;
        }
        if (jsxComment) {
          const end = rawLine.indexOf('*/}', at);
          if (end === -1) return out + rawLine.slice(at);
          out += rawLine.slice(at, end + 3);
          at = end + 3;
          plainStart = at;
          jsxComment = false;
          continue;
        }
        if (rawLine[at] === '`') {
          let ticks = 0;
          while (rawLine[at + ticks] === '`') ticks += 1;
          const open = '`'.repeat(ticks);
          const close = rawLine.indexOf(open, at + ticks);
          // Match exact fence length (not a longer run of backticks).
          let cursor = close;
          while (cursor !== -1) {
            const before = rawLine[cursor - 1] === '`';
            const after = rawLine[cursor + ticks] === '`';
            if (!before && !after) break;
            cursor = rawLine.indexOf(open, cursor + 1);
          }
          flushPlain(at);
          if (cursor === -1) return out + rawLine.slice(at);
          out += rawLine.slice(at, cursor + ticks);
          at = cursor + ticks;
          plainStart = at;
          continue;
        }
        if (rawLine.startsWith('{/*', at)) {
          flushPlain(at);
          const end = rawLine.indexOf('*/}', at + 3);
          if (end === -1) {
            jsxComment = true;
            return out + rawLine.slice(at);
          }
          out += rawLine.slice(at, end + 3);
          at = end + 3;
          plainStart = at;
          continue;
        }
        if (rawLine.startsWith('<!--', at)) {
          flushPlain(at);
          const end = rawLine.indexOf('-->', at + 4);
          if (end === -1) {
            comment = true;
            return `${out}{/*${neutralize(rawLine.slice(at + 4))}`;
          }
          out += `{/*${neutralize(rawLine.slice(at + 4, end))}*/}`;
          at = end + 3;
          plainStart = at;
          continue;
        }
        at += 1;
      }
      flushPlain(rawLine.length);
      return out;
    };
    return convertLineToMdx(workLine) + suffix;
  });
  return [...front, ...body].join('\n');
}
