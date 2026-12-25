/**
 * MkDocs pages are written in Python-Markdown, which is close to the Markdown used here but
 * not the same: nested content is indented by four spaces, notes start with `!!!`, tabs with
 * `===`, and a long list of extensions adds more. This turns such a page into ordinary
 * Markdown (or MDX, when it needs a component).
 *
 * The page is read as blocks inside blocks: a note inside a tab inside a list. Each container
 * is opened, its indentation is removed, its content is converted by the same code, and the
 * result is put back with the indentation Markdown expects here.
 */
import { slugify } from '@mdxnew/compiler';
import { SAFE_HTML_TAGS } from '@mdxnew/content-model';
import {
  CALLOUTS,
  closesFence,
  indentOf,
  outsideCode,
  outsideMath,
  splitFrontMatter,
  stripIndent,
} from './markdown.ts';
import { type ImportReport, note } from './report.ts';

export interface PythonMarkdownContext {
  /** The page, for the report. */
  file: string;
  report: ImportReport;
  /** Reads a file named by an include, or null when it is missing or outside the project. */
  read?: (name: string) => string | null;
  /**
   * The extensions switched on in mkdocs.yml. `^`, `~`, `==` and `$` are ordinary characters
   * in a project that did not ask for them. Left out, all of them are understood.
   */
  extensions?: ReadonlySet<string>;
  /** True when Material's `content.code.annotate` turns `# (1)!` on across all code blocks. */
  annotateAll?: boolean;
  /** True when `pymdownx.snippets` sets `dedent_subsections: true`. */
  dedentSubsections?: boolean;
  /** True when `toc.slugify` keeps Unicode letters and numbers (e.g. `pymdownx.slugs.uslugify`). */
  unicodeSlugs?: boolean;
  /** False writes notes, tabs and folding blocks without components, for a page that must stay .md. */
  components?: boolean;
}

/** What is known while one page is converted. */
interface Page extends PythonMarkdownContext {
  /** Heading ids used so far, so a repeated heading gets the id MkDocs gave it. */
  ids: Map<string, number>;
}

const enabled = (page: Page, name: string): boolean => {
  if (!page.extensions) return true;
  return page.extensions.has(name) || page.extensions.has(`markdown.extensions.${name}`);
};

function count(report: ImportReport, name: string): void {
  report.converted[name] = (report.converted[name] ?? 0) + 1;
}

const FENCE = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const ADMONITION =
  /^(!!!|\?\?\?\+?)[ \t]*([\w-]+(?:[ \t]+[\w-]+)*)?[ \t]*(?:"(.*)"|'((?:[^'\\]|\\.)*)')?[ \t]*$/;
const TAB = /^===([!+]*)[ \t]*(?:"(.*)"|'(.*)')[ \t]*$/;
const BLOCK = /^(\/{3,})[ \t]*([\w-]+)[ \t]*(?:\|[ \t]*(.*?))?[ \t]*$/;
const ITEM = /^([ ]{0,3})([-*+]|\d+[.)])([ \t]+)(.*)$/;
const BLOCK_TAG =
  /^<(address|article|aside|blockquote|center|details|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|iframe|main|nav|ol|p|picture|pre|script|section|style|svg|table|ul|video)\b/i;

const blank = (line: string | undefined): boolean => line === undefined || line.trim() === '';

function trimBlank(lines: string[]): string[] {
  let from = 0;
  let to = lines.length;
  while (from < to && blank(lines[from])) from += 1;
  while (to > from && blank(lines[to - 1])) to -= 1;
  return lines.slice(from, to);
}

/** The line that closes the code block opened at `at`, or -1 when nothing does. */
function fenceEnd(lines: string[], at: number): number {
  const open = FENCE.exec(lines[at]!)![2]!;
  for (let next = at + 1; next < lines.length; next += 1) {
    const mark = FENCE.exec(lines[next]!);
    if (mark && mark[3]!.trim() === '' && closesFence(mark[2]!, open)) return next;
  }
  return -1;
}

const isFence = (line: string): boolean => {
  const mark = FENCE.exec(line);
  return Boolean(mark && !(mark[2]![0] === '`' && mark[3]!.includes('`')));
};

/** The lines from `at` that are indented four columns or more, with that indentation removed. */
function indentedBlock(lines: string[], at: number): { body: string[]; next: number } {
  const body: string[] = [];
  let next = at;
  while (next < lines.length && (blank(lines[next]) || indentOf(lines[next]!) >= 4)) {
    body.push(stripIndent(lines[next]!, 4));
    next += 1;
  }
  while (body.length && blank(body.at(-1))) {
    body.pop();
    next -= 1;
  }
  return { body, next };
}

// ---- includes -----------------------------------------------------------------------------

/** Lines 2 to 5 of a file, or the part between two section marks. */
function part(text: string, range: string, dedent = false): string | null {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  if (/^[\d:,-]+$/.test(range)) {
    const picked: string[] = [];
    for (const one of range.split(',')) {
      if (!one || one === '-') continue;
      const [first, last] = one.split(':');
      const resolve = (raw: string): number | null => {
        const num = Number(raw);
        if (!Number.isInteger(num) || num === 0) return null;
        return num < 0 ? lines.length + num : num - 1;
      };
      const from = first ? resolve(first) : 0;
      if (from === null) continue;
      if (last === undefined) {
        if (from >= 0 && from < lines.length) picked.push(lines[from]!);
      } else {
        const to = last ? resolve(last) : lines.length - 1;
        if (to === null) continue;
        const start = Math.max(0, from);
        if (to >= start) picked.push(...lines.slice(start, to + 1));
      }
    }
    return picked.join('\n');
  }
  const start = lines.findIndex((line) => line.includes(`--8<-- [start:${range}]`));
  if (start === -1) return null;
  const end = lines.findIndex((line, at) => at > start && line.includes(`--8<-- [end:${range}]`));
  const found = lines.slice(start + 1, end === -1 ? undefined : end);
  if (!dedent) return found.join('\n');
  const shared = Math.min(...found.filter((line) => !blank(line)).map(indentOf));
  return found.map((line) => stripIndent(line, Number.isFinite(shared) ? shared : 0)).join('\n');
}

/**
 * Pastes included files into the page before anything else is read, as the originals do. An
 * include may sit inside a code block or a note, so its lines take over its indentation.
 */
export function expandIncludes(text: string, page: PythonMarkdownContext, depth = 0): string {
  if (!page.read || depth > 8) return text;
  const paste = (name: string, indent: string): string[] | null => {
    const [, file = name, range] = /^(.*?)(?::((?:[\d:,-]+|[A-Za-z_][\w-]*)))?$/.exec(name) ?? [];
    let found = page.read!(name);
    if (found === null && range !== undefined) {
      const whole = page.read!(file);
      found = whole === null ? null : part(whole, range, Boolean(page.dedentSubsections));
    }
    if (found === null) {
      note(page.report.skipped, page.file, `An include of "${name}" was left out: the file was not found.`);
      return null;
    }
    count(page.report, 'includes');
    // The marks that name the sections of a file are never shown.
    const shown = splitMarks(found).replace(/\n$/, '');
    return expandIncludes(shown, page, depth + 1)
      .split('\n')
      .map((line) => (line ? indent + line : line));
  };

  const snippets = !page.extensions || page.extensions.has('pymdownx.snippets');
  const includeVariants = !page.extensions || page.extensions.has('markdown_include_variants');
  const mdxInclude =
    !page.extensions || page.extensions.has('mdx_include') || page.extensions.has('markdown_include.include');
  const lines = text.split('\n');
  const out: string[] = [];
  let inside = false; // between two `--8<--` lines, where each line names a file
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]!;
    if (snippets) {
      const single = /^([ \t]*)-{1,}8<-{1,}[ \t]+(["'])(.+?)\2[ \t]*$/.exec(line);
      const edge = /^([ \t]*)-{1,}8<-{1,}[ \t]*$/.test(line);
      if (edge && (inside || lines.slice(at + 1).some((later) => /-{1,}8<-{1,}[ \t]*$/.test(later)))) {
        inside = !inside;
        continue;
      }
      if (inside) {
        if (!blank(line) && !line.trim().startsWith(';'))
          out.push(...(paste(line.trim(), /^[ \t]*/.exec(line)![0]) ?? []));
        continue;
      }
      if (single) {
        // A name after a semicolon is switched off.
        if (!single[3]!.startsWith(';')) out.push(...(paste(single[3]!, single[1]!) ?? []));
        continue;
      }
      // `;--8<--` shows the include itself, without the semicolon.
      if (/^[ \t]*;-{1,}8<-/.test(line)) {
        out.push(line.replace(';', ''));
        continue;
      }
    }

    // {* path ln[1:3] hl[2] *}: a source file shown as code.
    if (includeVariants) {
      const code = /^([ \t]*)\{\*[ \t]*(\S+)(.*?)\*\}[ \t]*$/.exec(line);
      if (code) {
        const [, indent = '', name = '', settings = ''] = code;
        const lineRange = /ln\[([\d:,]+)\]/.exec(settings)?.[1];
        const pasted = paste(lineRange ? `${name}:${lineRange}` : name, indent);
        if (pasted) {
          const marked = /hl\[([\d:,]+)\]/.exec(settings)?.[1]?.replace(/:/g, '-');
          const language = name.includes('.') ? name.split('.').at(-1)! : 'text';
          out.push(`${indent}\`\`\`${language}${marked ? ` {${marked}}` : ''}`, ...pasted, `${indent}\`\`\``);
          continue;
        }
      }
    }

    // {!path!}: a file pasted as it is.
    if (mdxInclude) {
      const whole = /^([ \t]*)\{![ \t]*(\S+?)[ \t]*!\}[ \t]*$/.exec(line);
      if (whole) {
        const pasted = paste(whole[2]!, whole[1]!);
        if (pasted) {
          out.push(...pasted);
          continue;
        }
      }
    }
    out.push(line);
  }
  return out.join('\n');
}

function splitMarks(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/--8<-- \[(?:start|end)(?::[\w-]+)?\]/.test(line))
    .join('\n');
}

// ---- code ---------------------------------------------------------------------------------

/** The options after a fence, in the spelling used here: a language, a title, marked lines. */
function fenceInfo(rest: string): string {
  let info = rest.trim();
  let language = '';
  const braces = /^\{(.*)\}$/.exec(info) ?? /^([\w+#.-]+)[ \t]*\{(.*)\}$/.exec(info);
  if (braces) {
    const inner = braces.length > 2 ? braces[2]! : braces[1]!;
    if (braces.length > 2) language = braces[1]!;
    // The first class is the language; the others are settings of the theme.
    language ||= /(?:^|\s)\.([\w+#-]+)/.exec(inner)?.[1] ?? '';
    info = inner;
  } else {
    const first = /^([\w+#./-]+)(?=\s|$)/.exec(info);
    if (first && !first[1]!.includes('=')) {
      language = first[1]!;
      info = info.slice(first[0].length);
    }
  }
  const title = /\btitle=(?:"([^"]*)"|'([^']*)')/.exec(info);
  const lines = /\bhl_lines=(?:"([^"]*)"|'([^']*)')/.exec(info);
  const numbered = /\blinenums=/.test(info);
  const marks =
    (lines?.[1] ?? lines?.[2])
      ?.trim()
      .split(/[\s,]+/)
      .join(',') ?? (/^[\d,\s-]+$/.test(info.trim()) ? info.trim().replace(/\s+/g, '') : undefined);
  const name = title?.[1] ?? title?.[2];
  if (!language && (name || marks || numbered)) language = 'text';
  return [language, name && `title="${name}"`, marks && `{${marks}}`, numbered && 'showLineNumbers']
    .filter(Boolean)
    .join(' ');
}

function codeBlock(info: string, body: string[]): string[] {
  const longest = Math.max(2, ...body.map((line) => (/^\s*(`{3,})/.exec(line)?.[1] ?? '').length));
  const fence = '`'.repeat(longest + 1);
  return [`${fence}${info}`, ...body, fence];
}

// ---- text ---------------------------------------------------------------------------------

/** The names pymdownx gives to keys, where they are not just the name with a capital. */
const KEYS: Record<string, string> = {
  alt: 'Alt',
  'arrow-down': 'Down',
  'arrow-left': 'Left',
  'arrow-right': 'Right',
  'arrow-up': 'Up',
  backspace: 'Backspace',
  cmd: 'Cmd',
  command: 'Cmd',
  control: 'Ctrl',
  ctrl: 'Ctrl',
  del: 'Del',
  delete: 'Del',
  down: 'Down',
  enter: 'Enter',
  esc: 'Esc',
  escape: 'Esc',
  left: 'Left',
  option: 'Option',
  'page-down': 'Page Down',
  'page-up': 'Page Up',
  right: 'Right',
  shift: 'Shift',
  space: 'Space',
  tab: 'Tab',
  up: 'Up',
  windows: 'Win',
  win: 'Win',
};

function keycaps(combination: string): string {
  return combination
    .split('+')
    .map((key) => key.trim())
    .filter(Boolean)
    .map((key) => {
      const quoted = /^"(.*)"$/.exec(key)?.[1];
      const words = key.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1));
      return `<kbd>${quoted ?? KEYS[key.toLowerCase()] ?? words.join(' ')}</kbd>`;
    })
    .join('+');
}

const SYMBOLS: [RegExp, string][] = [
  [/\(tm\)/gi, '™'],
  [/\(c\)/gi, '©'],
  [/\(r\)/gi, '®'],
  [/\bc\/o\b/g, '℅'],
  [/\+\/-/g, '±'],
  [/(?<!-)<-->(?!-)/g, '↔'],
  [/(?<![-<!])-->/g, '→'],
  [/<--(?!-)/g, '←'],
  [/=\/=/g, '≠'],
];

/** `{--gone--}`, `{++new++}`, `{==marked==}`, `{>>a remark<<}` and `{~~old~>new~~}`. */
function criticMarks(text: string, page: Page): string {
  let out = '';
  let at = 0;
  const kinds: Record<string, [string, string]> = {
    '{--': ['--}', 'del'],
    '{++': ['++}', 'ins'],
    '{==': ['==}', 'mark'],
    '{>>': ['<<}', ''],
    '{~~': ['~~}', '~'],
  };
  while (at < text.length) {
    const open = text.indexOf('{', at);
    if (open === -1) break;
    const kind = kinds[text.slice(open, open + 3)];
    const close = kind ? text.indexOf(kind[0], open + 3) : -1;
    if (!kind || close === -1) {
      out += text.slice(at, open + 1);
      at = open + 1;
      continue;
    }
    const body = text.slice(open + 3, close);
    out += text.slice(at, open);
    if (kind[1] === '~') {
      const [before = '', after = ''] = body.split('~>', 2);
      out += `<del>${before}</del><ins>${after}</ins>`;
    } else if (kind[1]) out += `<${kind[1]}>${body}</${kind[1]}>`;
    else note(page.report.warnings, page.file, 'A reviewer’s remark ({>> … <<}) was left out of the page.');
    at = close + 3;
    count(page.report, 'inline formatting');
  }
  return out + text.slice(at);
}

const ATTRIBUTES =
  /^\{:?[ \t]*((?:[#.][\w:-]+|[\w-]+=(?:"[^"]*"|'[^']*'|[^\s"'{}]+)|[\w-]+)(?:[ \t]+(?:[#.][\w:-]+|[\w-]+=(?:"[^"]*"|'[^']*'|[^\s"'{}]+)|[\w-]+))*)[ \t]*\}/;

const settingOf = (list: string, name: string): string | undefined => {
  const found = new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)'|(\\S+))`).exec(list);
  return found?.[1] ?? found?.[2] ?? found?.[3];
};

const attribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** `[text](address){ .button }` and `![alt](picture){ width=300 }`: the settings after the braces. */
function attributeLists(text: string, page: Page): string {
  let out = '';
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('{', at);
    if (open === -1) break;
    const list = ATTRIBUTES.exec(text.slice(open));
    const before = out + text.slice(at, open);
    // Only a list that follows a link, a picture or emphasized words belongs to them.
    if (!list || !/[)\]*_`>]$/.test(before)) {
      out = before + text[open];
      at = open + 1;
      continue;
    }
    at = open + list[0].length;
    const settings = list[1]!;
    const id = /(?:^|\s)#([\w:.-]+)/.exec(settings)?.[1];
    const image = /!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(before);
    const size = ['width', 'height'].flatMap((name) => {
      const value = settingOf(settings, name)?.replace(/px$/, '');
      return value ? [` ${name}="${attribute(value)}"`] : [];
    });
    if (image && size.length) {
      const drawn = `<img src="${attribute(image[2]!)}" alt="${attribute(image[1]!)}"${size.join('')} />`;
      out = before.slice(0, image.index) + drawn;
    } else if (id) {
      // `[](){ #name }` marks a place that links can lead to.
      const empty = /\[\]\(\s*\)$/.exec(before);
      out = `${empty ? before.slice(0, empty.index) : before}<a id="${attribute(id)}"></a>`;
    } else out = before;
    if (/(?:^|\s)\./.test(settings))
      note(page.report.warnings, page.file, 'Style names after a link or picture ({ .name }) were dropped.');
  }
  return out + text.slice(at);
}

/**
 * Python-Markdown makes `**「重点」**词` bold; CommonMark does not when a mark touches
 * punctuation on one side and a word on the other. Those pairs are written as tags.
 */
function strongMarks(text: string): string {
  return text.replace(
    /(\*\*|__)(?=\S)(.+?)(?<=\S)\1(?!\*)/gs,
    (whole, mark: string, inner: string, at: number) => {
      const before = text[at - 1] ?? ' ';
      const after = text[at + whole.length] ?? ' ';
      const word = /[\p{L}\p{N}]/u;
      const sign = /[\p{P}\p{S}]/u;
      const opens = !sign.test(inner[0]!) || !word.test(before);
      const closes = !sign.test(inner.at(-1)!) || !word.test(after);
      const joined = mark === '__' && (word.test(before) || word.test(after));
      return opens && closes && !joined ? whole : `<strong>${inner}</strong>`;
    },
  );
}

/** Runs `fn` only on text outside `<!-- ... -->` HTML comments. */
function outsideComments(text: string, fn: (part: string) => string): string {
  return text
    .split(/(<!--[\s\S]*?-->)/g)
    .map((part, index) => (index % 2 === 1 ? part : fn(part)))
    .join('');
}

/** `\(x\)` is inline math; display `\[...\]` is handled at block level so escaped brackets like `\[tag\]` inside titles or links stay text. */
function formulas(text: string): string {
  return text.replace(/\\\((.+?)\\\)/gs, (_, tex: string) => `$${tex.trim()}$`);
}

/** One run of ordinary text: a paragraph, a heading or a table row. */
function inline(source: string, page: Page): string {
  const math = enabled(page, 'pymdownx.arithmatex');
  const text = math ? outsideCode(source, formulas) : source;
  const change = (part: string): string => {
    let out = part;
    // A theme icon is decoration; an unknown short name stays as it was written.
    out = out.replace(/:(?:material|fontawesome|octicons|simple)-[a-z0-9-]+:(?:\{[^}]*\})?[ \t]?/g, () => {
      note(page.report.warnings, page.file, 'A theme icon (:material-…:) was left out.');
      return '';
    });
    if (enabled(page, 'pymdownx.critic')) out = criticMarks(out, page);
    const before = out;
    if (enabled(page, 'pymdownx.keys'))
      out = out.replace(/\+\+((?:"[^"]*"|[\w-]+)(?:\+(?:"[^"]*"|[\w-]+))*)\+\+/g, (_, keys: string) => {
        count(page.report, 'keyboard shortcuts');
        return keycaps(keys);
      });
    if (enabled(page, 'pymdownx.mark'))
      out = out.replace(/(?<!=)==(?=[^\s=])([^\n]*?[^\s=])==(?!=)/g, '<mark>$1</mark>');
    if (enabled(page, 'pymdownx.caret')) {
      out = out.replace(/(?<!\^)\^\^(?=[^\s^])([^\n]*?[^\s^])\^\^(?!\^)/g, '<ins>$1</ins>');
      out = out.replace(/(?<![\^\\[])\^(?=[^\s^])([^\s^]*)\^(?!\^)/g, '<sup>$1</sup>');
    }
    if (enabled(page, 'pymdownx.tilde'))
      out = out.replace(/(?<![~\\])~(?=[^\s~])([^\s~]*)~(?!~)/g, '<sub>$1</sub>');
    if (page.extensions && enabled(page, 'pymdownx.smartsymbols'))
      for (const [from, to] of SYMBOLS) out = out.replace(from, to);
    if (out !== before) count(page.report, 'inline formatting');
    if (enabled(page, 'attr_list') || enabled(page, 'pymdownx.extra') || enabled(page, 'extra'))
      out = attributeLists(out, page);
    return strongMarks(out);
  };
  // A list of settings may follow a code span, so it is taken off before the text is split there.
  const plain = text.replace(/(`)\{:?[ \t]*[.#][^{}`\n]*\}/g, '$1');
  return outsideCode(plain, (part) =>
    math ? outsideMath(part, (chunk) => outsideComments(chunk, change)) : outsideComments(part, change),
  );
}

/** The heading's id in MkDocs, when it differs from the one this project would make. */
function headingId(text: string, page: Page): string {
  const explicit = /\{:?[^{}]*#([^\s}.]+)[^{}]*\}[ \t]*$/.exec(text)?.[1];
  const words = text
    .replace(/\{:?[^{}]*\}[ \t]*$/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>|:[a-z]+-[a-z0-9-]+:/g, '')
    .replace(/[`*]/g, '')
    .trim();
  const base =
    explicit ??
    (page.unicodeSlugs
      ? words
          .normalize('NFC')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, '')
          .trim()
          .replace(/[\s-]+/g, '-')
      : words
          .normalize('NFKD')
          .replace(/[^\p{ASCII}]/gu, '')
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .trim()
          .replace(/[\s-]+/g, '-'));
  if (!base || !/^[\p{L}\p{N}_.-]+$/u.test(base)) return '';
  const seen = page.ids.get(base) ?? 0;
  page.ids.set(base, seen + 1);
  const id = seen ? `${base}_${seen}` : base;
  return id === slugify(words) && !seen ? '' : id;
}

// ---- blocks -------------------------------------------------------------------------------

/** A note, in the shape that suits the page. */
function callout(kind: string, title: string | undefined, body: string[], page: Page): string[] {
  const type = CALLOUTS[kind] ?? 'NOTE';
  if (!(kind in CALLOUTS))
    note(page.report.warnings, page.file, `The note type "${kind}" became an ordinary note.`);
  count(page.report, 'admonitions');
  const content = trimBlank(body);
  // A component's title is plain text, so a title with code or a link in it is written inside.
  if (title && page.components !== false && !/[`*_[\]<>{}$\\]/.test(title)) {
    const name = type === 'CAUTION' ? 'danger' : type.toLowerCase();
    return [`<Callout type="${name}" title="${attribute(title)}">`, '', ...content, '', '</Callout>'];
  }
  const lines = title ? [`**${title}**`, ...(content.length ? ['', ...content] : [])] : content;
  return [`> [!${type}]`, ...lines.map((line) => (line ? `> ${line}` : '>'))];
}

function fold(title: string, open: boolean, body: string[], page: Page): string[] {
  count(page.report, 'collapsible blocks');
  const content = trimBlank(body);
  if (page.components !== false && !/[`*_[\]<>{}$\\]/.test(title))
    return [
      `<Accordion title="${attribute(title)}"${open ? ' open' : ''}>`,
      '',
      ...content,
      '',
      '</Accordion>',
    ];
  return [
    `<details${open ? ' open' : ''}>`,
    `<summary>${html(title)}</summary>`,
    '',
    ...content,
    '',
    '</details>',
  ];
}

/** A title with a little Markdown in it, as HTML, for places where Markdown is not read. */
function html(text: string): string {
  return text
    .replace(/&(?!\w+;)/g, '&amp;')
    .replace(/<(?!\/?[a-z])/gi, '&lt;')
    .replace(/`([^`]+)`/g, (_, code: string) => `<code>${code.replace(/</g, '&lt;')}</code>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, '<a href="$2">$1</a>');
}

function tabGroup(tabs: { title: string; body: string[] }[], page: Page): string[] {
  count(page.report, 'tab groups');
  if (page.components === false) return tabs.flatMap((one) => [`**${one.title}**`, '', ...one.body, '']);
  // A tab's label is plain text; pull footnote refs into the tab body so their definitions survive.
  const footnotesOf = (title: string): string[] => title.match(/\[\^[^\]]+\]/g) ?? [];
  const label = (title: string) =>
    attribute(
      title
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/:[a-z]+-[a-z0-9-]+:\s*/g, '')
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .replace(/[`*]|\[([^\]]*)\]\([^)]*\)/g, '$1')
        .trim(),
    );
  return [
    '<Tabs>',
    ...tabs.flatMap((one) => {
      const refs = footnotesOf(one.title);
      const body = trimBlank(one.body);
      if (refs.length) body.push('', refs.join(' '));
      return [`<Tab title="${label(one.title)}">`, '', ...body, '', '</Tab>'];
    }),
    '</Tabs>',
  ];
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** `/// note | Title` … `///`: pymdownx's newer way to write notes, folds and tabs. */
function slashBlock(
  lines: string[],
  at: number,
  firstLine = lines[at]!,
): { kind: string; title?: string; options: string; body: string[]; next: number } | null {
  const open = BLOCK.exec(firstLine);
  if (!open) return null;
  const body: string[] = [];
  let next = at + 1;
  while (next < lines.length) {
    const line = lines[next]!;
    if (isFence(line)) {
      const end = fenceEnd(lines, next);
      if (end !== -1) {
        body.push(...lines.slice(next, end + 1));
        next = end + 1;
        continue;
      }
    }
    if (line.trim() === open[1]) {
      // Indented lines right after the opening are settings, such as `type: warning`.
      const options: string[] = [];
      while (
        body.length &&
        /^ {4}(?:type|open|new|attrs|id|class|markdown|select|name|tab|title):/.test(body[0]!)
      )
        options.push(body.shift()!.trim());
      return {
        kind: open[2]!.toLowerCase(),
        title: open[3] || undefined,
        options: options.join('\n'),
        body,
        next: next + 1,
      };
    }
    body.push(line);
    next += 1;
  }
  return null;
}

/** The end of an HTML element that starts on line `at`: the line after its closing tag. */
function elementEnd(lines: string[], at: number, name: string): number {
  if (/^(hr|img|br)$/i.test(name)) return at + 1;
  const tag = new RegExp(`<(/?)${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*?(/?)>`, 'gi');
  let depth = 0;
  for (let next = at; next < lines.length; next += 1) {
    if (isFence(lines[next]!)) {
      const end = fenceEnd(lines, next);
      if (end !== -1) {
        next = end;
        continue;
      }
    }
    for (const match of lines[next]!.replace(/`[^`]*`/g, '').matchAll(tag)) {
      if (match[1]) depth -= 1;
      else if (!match[2]) depth += 1;
      if (depth <= 0) return next + 1;
    }
    // A tag that is still being written goes on to the next line.
    if (depth === 0 && next > at + 20) return at + 1;
  }
  return -1;
}

/** Raw HTML. With a `markdown` setting its content is Markdown too; without, it is left alone. */
function element(lines: string[], at: number, page: Page): { out: string[]; next: number } | null {
  const name = BLOCK_TAG.exec(lines[at]!.trimStart())?.[1];
  if (!name) return null;
  const next = elementEnd(lines, at, name);
  if (next === -1) return null;
  const source = lines.slice(at, next).join('\n').trim();
  if (/^(script|style)$/i.test(name)) {
    note(
      page.report.skipped,
      page.file,
      `A <${name.toLowerCase()}> block was left out: pages carry no scripts or styles.`,
    );
    return { out: [], next };
  }
  if (name.toLowerCase() === 'center') {
    const opening = /^<[a-z][\w-]*(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(source)?.[0] ?? '';
    const close = source.toLowerCase().lastIndexOf('</center');
    const closeEnd = close === -1 ? -1 : source.indexOf('>', close);
    const trailing = closeEnd === -1 ? '' : source.slice(closeEnd + 1).trim();
    const inner = source.slice(opening.length, close === -1 ? undefined : close).split('\n');
    const shared = Math.min(...inner.filter((line) => !blank(line)).map(indentOf));
    const content = convertBlocks(
      inner.map((line) => stripIndent(line, Number.isFinite(shared) ? shared : 0)),
      page,
    );
    const out = trimBlank(content);
    if (trailing) out.push(inline(trailing, page));
    return { out, next };
  }
  const opening = /^<[a-z][\w-]*(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(source)?.[0];
  if (opening && /\smarkdown(?=[\s>=])/i.test(opening)) {
    const close = source.toLowerCase().lastIndexOf(`</${name.toLowerCase()}`);
    const closeEnd = close === -1 ? -1 : source.indexOf('>', close);
    const trailing = closeEnd === -1 ? '' : source.slice(closeEnd + 1).trim();
    const inner = source.slice(opening.length, close === -1 ? undefined : close).split('\n');
    const shared = Math.min(...inner.filter((line) => !blank(line)).map(indentOf));
    const content = convertBlocks(
      inner.map((line) => stripIndent(line, Number.isFinite(shared) ? shared : 0)),
      page,
    );
    const tag = opening.replace(/\s+markdown(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
    const result = !SAFE_HTML_TAGS.has(name.toLowerCase())
      ? trimBlank(content)
      : [tag, '', ...trimBlank(content), '', `</${name}>`];
    if (trailing) result.push(inline(trailing, page));
    return { out: result, next };
  }
  // An empty line would end the element here, and an indented one would become code.
  // Keep blank lines when the block wraps <pre> or a fenced code block (e.g. `<div class="termy">`).
  const hasCodeBlock = /<pre[\s>]/i.test(source) || /(?:^|\n)[ \t]*(?:`{3,}|~{3,})/.test(source);
  const flat = hasCodeBlock
    ? source.split('\n')
    : source
        .split('\n')
        .filter((line) => !blank(line))
        .map((line) => line.trim());
  return { out: flat, next };
}

/** `Term` followed by `:   what it means`, which has no short form here, as an HTML list. */
function definitionList(lines: string[], at: number, page: Page): { out: string[]; next: number } | null {
  let probe = at;
  while (probe < lines.length && !blank(lines[probe]) && !/^:[ \t]/.test(lines[probe]!)) probe += 1;
  if (probe === at) return null;
  if (blank(lines[probe])) probe += 1;
  if (!/^:[ \t]/.test(lines[probe] ?? '')) return null;
  const out = ['<dl>'];
  let next = at;
  while (next < lines.length) {
    const terms: string[] = [];
    let look = next;
    while (look < lines.length && !blank(lines[look]) && !/^(?::[ \t]|[ \t])/.test(lines[look]!))
      terms.push(lines[look++]!);
    if (blank(lines[look])) look += 1;
    if (!terms.length || !/^:[ \t]/.test(lines[look] ?? '')) break;
    for (const term of terms) out.push('<dt>', '', inline(term, page), '', '</dt>');
    while (/^:[ \t]/.test(lines[look] ?? '')) {
      const first = stripIndent(` ${lines[look]!.slice(1)}`, 4);
      const { body, next: after } = indentedBlock(lines, look + 1);
      // Text right below the definition belongs to it, even without the indentation.
      out.push('<dd>', '', ...trimBlank(convertBlocks([first, ...body], page)), '', '</dd>');
      look = after;
      while (blank(lines[look]) && look < lines.length) look += 1;
    }
    next = look;
  }
  if (next === at) return null;
  count(page.report, 'definition lists');
  return { out: [...out, '</dl>'], next };
}

/** One list item: its first line, and everything below that belongs to it. */
function listItem(lines: string[], at: number, page: Page): { out: string[]; next: number } {
  const [, lead = '', marker = '', , first = ''] = ITEM.exec(lines[at]!)!;
  const base = lead.length;
  const inner: string[] = [];
  let next = at + 1;
  let start = first;
  if (isFence(start)) {
    // "1. ```bash": the block's own lines follow, indented or not.
    start = first;
  }
  inner.push(start);
  // Python-Markdown wants four spaces below an item, but people write two or three.
  const nested = marker.length + 1;
  let opened = isFence(first) ? FENCE.exec(first)![2]! : null;
  while (next < lines.length) {
    const line = lines[next]!;
    if (opened) {
      const mark = FENCE.exec(line);
      inner.push(stripIndent(line, Math.min(indentOf(line), base + 4)));
      if (mark && mark[3]!.trim() === '' && closesFence(mark[2]!, opened)) opened = null;
      next += 1;
      continue;
    }
    if (blank(line)) {
      let after = next;
      while (after < lines.length && blank(lines[after])) after += 1;
      if (after >= lines.length || indentOf(lines[after]!) < base + 2) break;
      inner.push(...lines.slice(next, after).map(() => ''));
      next = after;
      continue;
    }
    const indent = indentOf(line) - base;
    if (indent < 2) {
      // Text right below an item belongs to it; a new block does not.
      const text =
        !ITEM.test(line) && !isFence(line) && !/^(#{1,6}|!!!|\?\?\?|===|\/\/\/|>|<\w)/.test(line.trimStart());
      if (!text || blank(lines[next - 1])) break;
      inner.push(line.trimStart());
      next += 1;
      continue;
    }
    const removed = stripIndent(line, base + (indent >= 4 ? 4 : Math.min(indent, nested)));
    if (isFence(removed)) {
      const end = fenceEnd(lines, next);
      if (end !== -1) opened = FENCE.exec(removed)![2]!;
    }
    inner.push(removed);
    next += 1;
  }
  while (inner.length > 1 && blank(inner.at(-1))) {
    inner.pop();
    next -= 1;
  }
  const task = /^\[([ xX])\][ \t]+/.exec(inner[0]!);
  if (task) inner[0] = inner[0]!.slice(task[0].length);
  const body = trimBlank(convertBlocks(inner, page));
  const width = ' '.repeat(marker.length + 1);
  const head = `${marker} ${task ? `[${task[1]}] ` : ''}`;

  // A block cannot start on the item's own line here, unless it is code.
  const out = (body.length ? body : ['']).map((line, index) =>
    index === 0 ? head + line : line ? width + line : '',
  );
  return { out, next };
}

/** A pipe inside code does not end a table cell in Python-Markdown; here it needs a backslash. */
function tableRow(line: string, page: Page): string {
  const safe = line.replace(/(`+)(.+?)\1(?!`)/g, (whole) => whole.replace(/(?<!\\)\|/g, '\\|'));
  return inline(safe, page);
}

const isTableRule = (line: string | undefined): boolean =>
  Boolean(
    line?.includes('-') &&
      /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(line) &&
      line.includes('|'),
  );

function convertBlocks(lines: string[], page: Page): string[] {
  const out: string[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) out.push(...inline(paragraph.join('\n'), page).split('\n'));
    paragraph = [];
  };
  /** Puts a block down with an empty line on each side, which every parser reads the same way. */
  const place = (block: string[]) => {
    flush();
    if (out.length && !blank(out.at(-1))) out.push('');
    out.push(...block, '');
  };

  let at = 0;
  while (at < lines.length) {
    const line = lines[at]!;
    if (blank(line)) {
      flush();
      if (out.length && !blank(out.at(-1))) out.push('');
      at += 1;
      continue;
    }

    if (isFence(line)) {
      const end = fenceEnd(lines, at);
      if (end !== -1) {
        const [, lead = '', , rest = ''] = FENCE.exec(line)!;
        const notes = page.annotateAll || /\bannotate\b/.test(rest);
        const body = lines
          .slice(at + 1, end)
          .map((one) => stripIndent(one, indentOf(lead)))
          .map((one) => (notes ? one.replace(/\((\d+)\)!/g, '($1)') : one));
        if (/\bexec=/.test(rest))
          note(
            page.report.skipped,
            page.file,
            'A code block that ran during the build is shown as code; its result is not here.',
          );
        place(codeBlock(fenceInfo(rest), body));
        at = end + 1;
        continue;
      }
    }

    const starts = !paragraph.length;
    if (starts && indentOf(line) >= 4) {
      const { body, next } = indentedBlock(lines, at);
      // `:::python` or `#!python` on the first line names the language (codehilite).
      const named = /^(?::::|#!)([\w+-]+)[ \t]*$/.exec(body[0] ?? '');
      place(codeBlock(named ? named[1]! : '', named ? body.slice(1) : body));
      at = next;
      continue;
    }

    const text = stripIndent(line, 3);
    const flushLeft = indentOf(line) < 4;

    const generated = /^:::[ \t]*(\S.*)$/.exec(text);
    if (generated && flushLeft) {
      const { next } = indentedBlock(lines, at + 1);
      note(
        page.report.skipped,
        page.file,
        `A generated section ("::: ${generated[1]!.trim()}") was left out.`,
      );
      place([`<!-- generated section left out: ${generated[1]!.trim().replace(/--/g, '- -')} -->`]);
      at = next;
      continue;
    }

    const heading = /^(#{1,6})[ \t]*([^#\s].*?|)[ \t]*#*[ \t]*$/.exec(text);
    if (heading?.[2] && flushLeft && !/^#!/.test(text)) {
      const id = headingId(heading[2], page);
      const words = inline(heading[2].replace(/[ \t]*\{:?[^{}]*\}[ \t]*$/, ''), page).trim();
      place([`${heading[1]} ${words}${id ? ` {#${id}}` : ''}`]);
      at += 1;
      continue;
    }

    const admonition = flushLeft ? ADMONITION.exec(text) : null;
    if (admonition) {
      const [, mark = '', words = 'note', doubleQuoted, singleQuoted] = admonition;
      const given = doubleQuoted ?? singleQuoted;
      const kind = words.split(/\s+/)[0]!.toLowerCase();
      const { body, next } = indentedBlock(lines, at + 1);
      const content = convertBlocks(body, page);
      const rawTitle = given?.replace(/\\(["'])/g, '$1').trim();
      const titleRefs = rawTitle?.match(/\[\^[^\]]+\]/g) ?? [];
      const cleanedTitle = rawTitle ? inline(rawTitle.replace(/\[\^[^\]]+\]/g, ''), page).trim() : rawTitle;
      if (titleRefs.length) content.push('', titleRefs.join(' '));
      if (mark !== '!!!') place(fold(cleanedTitle || capital(kind), mark.endsWith('+'), content, page));
      // An explicit empty title ("") hides the box's title bar.
      else if (given !== undefined && cleanedTitle === '') place(callout(kind, undefined, content, page));
      else
        place(
          callout(
            kind,
            cleanedTitle || (kind in CALLOUTS && sameKind(kind) ? undefined : capital(kind)),
            content,
            page,
          ),
        );
      at = next;
      continue;
    }

    const slashes = flushLeft ? slashBlock(lines, at, text) : null;
    if (slashes) {
      const { kind, title, options, body, next } = slashes;
      if (kind === 'tab') {
        const tabs = [{ title: title ?? '', body: convertBlocks(body, page) }];
        let look = next;
        for (;;) {
          let skip = look;
          while (skip < lines.length && blank(lines[skip])) skip += 1;
          const more = skip < lines.length ? slashBlock(lines, skip) : null;
          if (more?.kind !== 'tab' || /new:\s*true/.test(more.options)) break;
          tabs.push({ title: more.title ?? '', body: convertBlocks(more.body, page) });
          look = more.next;
        }
        place(tabGroup(tabs, page));
        at = look;
        continue;
      }
      const content = convertBlocks(body, page);
      if (kind === 'details') {
        const named = /^type:\s*(\S+)/m.exec(options)?.[1];
        place(fold(title ?? capital(named ?? 'details'), /^open:\s*true/im.test(options), content, page));
      } else {
        const type = /^type:\s*(\S+)/m.exec(options)?.[1] ?? kind;
        place(callout(type, title ?? (sameKind(type) ? undefined : capital(type)), content, page));
      }
      at = next;
      continue;
    }

    if (flushLeft && TAB.test(text)) {
      const tabs: { title: string; body: string[] }[] = [];
      let next = at;
      while (next < lines.length) {
        const tab = indentOf(lines[next]!) < 4 ? TAB.exec(lines[next]!.trimStart()) : null;
        // `===!` starts a new group even right after another one.
        if (!tab || (tabs.length && tab[1]!.includes('!'))) break;
        const { body, next: after } = indentedBlock(lines, next + 1);
        tabs.push({ title: (tab[2] ?? tab[3] ?? '').replace(/\\"/g, '"'), body: convertBlocks(body, page) });
        next = after;
        while (next < lines.length && blank(lines[next])) next += 1;
      }
      place(tabGroup(tabs, page));
      at = next;
      continue;
    }

    if (flushLeft && /^>/.test(text)) {
      const inner: string[] = [];
      let next = at;
      // A line without the mark still belongs to the quote, as long as no empty line came first.
      while (next < lines.length && !blank(lines[next])) {
        inner.push(lines[next]!.replace(/^[ \t]*>[ \t]?/, ''));
        next += 1;
        if (blank(lines[next]) && /^[ \t]*>/.test(lines[next + 1] ?? '')) {
          // Keep alerts separated from a following alert or ordinary quote across a blank line.
          if (/^\[!(\w+)\]/.test(inner[0] ?? '') || /^[ \t]*>[ \t]*\[!\w+\]/.test(lines[next + 1] ?? ''))
            break;
          inner.push('');
          next += 1;
        }
      }
      const alert = /^\[!(\w+)\][ \t]*(.*)$/.exec(inner[0] ?? '');
      const body = trimBlank(convertBlocks(alert ? inner.slice(1) : inner, page));
      const known =
        alert && ['note', 'tip', 'important', 'warning', 'caution'].includes(alert[1]!.toLowerCase());
      if (alert && known) {
        const lines2 = alert[2] ? [`**${alert[2]}**`, '', ...body] : body;
        place([`> [!${alert[1]!.toUpperCase()}]`, ...lines2.map((one) => (one ? `> ${one}` : '>'))]);
      } else place((alert ? [`\\${inner[0]}`, ...body] : body).map((one) => (one ? `> ${one}` : '>')));
      at = next;
      continue;
    }

    if (flushLeft && ITEM.test(line) && !/^[ ]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
      flush();
      if (out.length && !blank(out.at(-1))) out.push('');
      const item = listItem(lines, at, page);
      out.push(...item.out);
      at = item.next;
      // Items stay together; anything else gets its empty line.
      let look = at;
      while (look < lines.length && blank(lines[look])) look += 1;
      if (look > at || !ITEM.test(lines[look] ?? '')) out.push('');
      else if (item.out.length > 1 && item.out.some((one, index) => index && !one)) out.push('');
      at = look;
      continue;
    }

    if (starts && flushLeft && BLOCK_TAG.test(text)) {
      const raw = element(lines, at, page);
      if (raw) {
        if (raw.out.length) place(raw.out);
        at = raw.next;
        continue;
      }
    }

    if (starts && flushLeft && text.startsWith('<!--')) {
      let end = at;
      while (end < lines.length && !lines[end]!.includes('-->')) end += 1;
      if (end < lines.length) {
        place(lines.slice(at, end + 1).filter((one) => !blank(one)));
        at = end + 1;
        continue;
      }
    }

    if (starts && enabled(page, 'pymdownx.arithmatex')) {
      const opening = /^(\$\$|\\\[)(.*)$/.exec(text);
      const mark = opening?.[1] === '$$' ? '$$' : '\\]';
      const last = opening
        ? lines.findIndex((one, index) =>
            index > at ? one.trimEnd().endsWith(mark) : index === at && opening[2]!.trimEnd().endsWith(mark),
          )
        : -1;
      if (opening && last !== -1 && !lines.slice(at, last).some(blank)) {
        const whole = [opening[2]!, ...lines.slice(at + 1, last + 1)].join('\n').trimEnd();
        const tex = whole.slice(0, -mark.length).trim();
        if (!tex.includes('$$')) {
          place(['$$', ...tex.split('\n').map((one) => one.trim()), '$$']);
          at = last + 1;
          continue;
        }
      }
    }

    if (starts && flushLeft && enabled(page, 'def_list')) {
      const list = definitionList(lines, at, page);
      if (list) {
        place(list.out);
        at = list.next;
        continue;
      }
    }

    // `*[HTML]: …` explains an abbreviation and is not shown itself.
    if (/^\*\[[^\]]+\]:/.test(text) && enabled(page, 'abbr')) {
      note(page.report.warnings, page.file, 'The explanations of abbreviations (*[HTML]: …) were left out.');
      at += 1;
      continue;
    }
    if (/^\[TOC\]$/i.test(text.trim())) {
      at += 1;
      continue;
    }

    if (starts && isTableRule(lines[at + 1]) && line.includes('|')) {
      const rows: string[] = [];
      let next = at;
      while (next < lines.length && !blank(lines[next]) && (next < at + 2 || lines[next]!.includes('|'))) {
        rows.push(next === at + 1 ? lines[next]!.trim() : tableRow(lines[next]!.trim(), page));
        next += 1;
      }
      place(rows);
      at = next;
      continue;
    }

    // A footnote's further paragraphs are indented, and are not code.
    const footnote = /^\[\^[^\]]+\]:/.test(text);
    if (footnote && starts) {
      const { body, next } = indentedBlock(lines, at + 1);
      const [, name = '', first = ''] = /^(\[\^[^\]]+\]:)[ \t]*(.*)$/.exec(text)!;
      const follow: string[] = [];
      let after = next;
      if (!body.length)
        while (after < lines.length && !blank(lines[after]) && !/^\[/.test(lines[after]!))
          follow.push(lines[after++]!);
      const content = trimBlank(convertBlocks([first, ...follow, ...body], page));
      out.push(...content.map((one, index) => (index === 0 ? `${name} ${one}` : one ? `    ${one}` : '')));
      if (blank(lines[after])) out.push('');
      at = after;
      continue;
    }

    paragraph.push(starts ? text : line.trimStart());
    // An underline makes the line above it a heading.
    if (paragraph.length === 2 && /^(=+|-+)[ \t]*$/.test(line)) {
      const words = paragraph[0]!;
      paragraph = [];
      const id = headingId(words, page);
      place([`${line.startsWith('=') ? '#' : '##'} ${inline(words, page).trim()}${id ? ` {#${id}}` : ''}`]);
    }
    at += 1;
  }
  flush();
  return out;
}

/** Note types whose own name a reader sees here as well ("Note", "Tip", "Warning"). */
const sameKind = (kind: string): boolean => ['note', 'tip', 'important', 'warning', 'caution'].includes(kind);

/** A whole page, front matter included. Includes must be expanded first. */
export function convertPythonMarkdown(text: string, context: PythonMarkdownContext): string {
  const { front, rest } = splitFrontMatter(text.split(/\r?\n/));
  const page: Page = { ...context, ids: new Map() };
  return [...front, ...convertBlocks(rest, page)].join('\n');
}
