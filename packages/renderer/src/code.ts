/**
 * Code blocks: syntax colouring (Shiki, at build time, so no script is needed to read
 * code), titles, highlighted, added and removed lines, and line numbers.
 */
import { attributes, escapeHtml } from './escape.ts';
import { iconSvg } from './icons.ts';

export interface CodeMeta {
  title: string;
  highlighted: Set<number>;
  numbered: boolean;
  wrap: boolean;
}

export function parseCodeMeta(meta: string): CodeMeta {
  const result: CodeMeta = { title: '', highlighted: new Set(), numbered: false, wrap: false };
  let rest = meta;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(rest);
    if (match) rest = rest.replace(match[0], ' ');
    return match;
  };

  const quoted = take(/(?:title|filename)=(?:"([^"]*)"|'([^']*)'|(\S+))/);
  const bracketed = quoted ? null : take(/\[([^\]]+)\]/);
  const lines = take(/\{([\d,\s-]+)\}/);
  result.numbered = Boolean(take(/\b(showLineNumbers|lineNumbers|line-numbers)\b/));
  result.wrap = Boolean(take(/\bwrap\b/));
  // Some tools write the title bare: ```bash npm
  const bare = rest
    .trim()
    .split(/\s+/)
    .filter((word) => !word.includes('='))
    .join(' ');
  result.title = quoted?.[1] ?? quoted?.[2] ?? quoted?.[3] ?? bracketed?.[1] ?? bare;

  for (const part of lines?.[1]?.split(',') ?? []) {
    const [from, to = from] = part.split('-').map((n) => Number(n.trim()));
    for (let line = from!; line <= to! && line - from! < 1000; line++) result.highlighted.add(line);
  }
  return result;
}

type Mark = { highlight?: boolean; diff?: '+' | '-'; focus?: boolean };

const NOTATION = /\s*(?:\/\/|#|--|;|<!--|\/\*)\s*\[!code (\+\+|--|highlight|hl|focus)\]\s*(?:-->|\*\/)?\s*$/;

/** Reads comments such as `// [!code ++]` and removes them from what the reader sees. */
function readNotations(source: string): { code: string; marks: Mark[] } {
  const marks: Mark[] = [];
  const code = source
    .split('\n')
    .map((line, index) => {
      const match = NOTATION.exec(line);
      marks[index] = {};
      if (!match) return line;
      const kind = match[1];
      if (kind === '++') marks[index] = { diff: '+' };
      else if (kind === '--') marks[index] = { diff: '-' };
      else if (kind === 'focus') marks[index] = { focus: true };
      else marks[index] = { highlight: true };
      return line.slice(0, match.index);
    })
    .join('\n');
  return { code, marks };
}

const TOKEN_CLASSES: Record<string, string> = {
  keyword: 'k',
  string: 's',
  'string-expression': 's',
  constant: 'n',
  comment: 'c',
  function: 'f',
  parameter: 'p',
  link: 'p',
};

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>;
let shared: Promise<Highlighter> | undefined;

async function createHighlighter() {
  const shiki = await import('shiki');
  const theme = shiki.createCssVariablesTheme({ name: 'variables', variablePrefix: '--shiki-' });
  const highlighter = await shiki.createHighlighter({ themes: [theme], langs: [] });
  return { highlighter, languages: shiki.bundledLanguages as Record<string, unknown> };
}

/** Prepares the colouring rules for the languages a page uses. */
export async function loadLanguages(
  names: Iterable<string>,
): Promise<(code: string, lang: string) => string[]> {
  shared ??= createHighlighter();
  const { highlighter, languages } = await shared;
  for (const name of names) {
    if (Object.hasOwn(languages, name) && !highlighter.getLoadedLanguages().includes(name))
      await highlighter.loadLanguage(name as never);
  }

  /** One HTML string per line of code. */
  return (code, lang) => {
    if (!highlighter.getLoadedLanguages().includes(lang)) return code.split('\n').map(escapeHtml);
    const { tokens } = highlighter.codeToTokens(code, {
      lang: lang as never,
      theme: 'variables',
      // The default gives up after half a second and leaves the rest uncoloured, which a
      // busy build machine reaches on ordinary code. The limit only guards against hangs.
      tokenizeTimeLimit: 20_000,
    });
    return tokens.map((line) =>
      line
        .map((token) => {
          const kind = /--shiki-token-([\w-]+)/.exec(token.color ?? '')?.[1];
          const name = kind ? TOKEN_CLASSES[kind] : undefined;
          return name
            ? `<span class="${name}">${escapeHtml(token.content)}</span>`
            : escapeHtml(token.content);
        })
        .join(''),
    );
  };
}

export interface CodeBlockInput {
  value: string;
  lang: string | null;
  meta: string | null;
  /** Inside a code group the tab already shows the title, so the language is shown instead. */
  untitled?: boolean;
}

const TERMINAL = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'console',
  'shellscript',
  'powershell',
  'ps1',
  'terminal',
]);
const DATA = new Set(['json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'xml', 'ini', 'env', 'dotenv', 'csv']);

/** Longer blocks than this start folded, so they do not bury the text around them. */
const LONG = 30;

export function codeBlock(
  { value, lang, meta, untitled }: CodeBlockInput,
  highlight: (code: string, lang: string) => string[],
): string {
  const options = parseCodeMeta(meta ?? '');
  const read = readNotations(value);
  const { marks } = read;
  const terminal = TERMINAL.has(lang ?? '');
  // "$ " at the start of a terminal line is a prompt: drawn, but not part of the command.
  const prompted = new Set<number>();
  const code = terminal
    ? read.code
        .split('\n')
        .map((line, index) => {
          if (!line.startsWith('$ ')) return line;
          prompted.add(index);
          return line.slice(2);
        })
        .join('\n')
    : read.code;
  const lines = highlight(code, lang ?? '');
  const focused = marks.some((m) => m.focus);

  const body = lines
    .map((line, index) => {
      const mark = marks[index] ?? {};
      const diff =
        mark.diff ?? (lang === 'diff' && /^[+-](?![+-]{2})/.exec(code.split('\n')[index] ?? '')?.[0]);
      return `<span${attributes({
        class: mark.focus ? 'ln focus' : 'ln',
        'data-hl': mark.highlight || options.highlighted.has(index + 1),
        // In a .diff file the sign is already part of the line.
        'data-diff': mark.diff,
        'data-change': diff || null,
      })}>${prompted.has(index) ? '<span class="prompt" aria-hidden="true">$ </span>' : ''}${line}</span>`;
    })
    .join('');

  const named = untitled ? '' : options.title;
  const title = named || (terminal ? 'Terminal' : lang) || 'Text';
  const diffed = lang === 'diff' || marks.some((m) => m.diff);
  const kind = diffed ? 'diff' : terminal ? 'terminal' : DATA.has(lang ?? '') ? 'data' : 'file';
  const long = lines.length > LONG;
  const classes = [
    'ds-code',
    options.numbered && 'ds-code--numbered',
    focused && 'has-focus',
    options.wrap && 'is-wrapped',
    long && 'ds-code--long',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    `<figure class="${classes}" data-kind="${kind}">` +
    `<div class="ds-code-head"><span class="ds-code-title">${escapeHtml(title)}</span>` +
    `<span class="docs-code-actions">` +
    (named && lang && named !== lang ? `<span class="docs-code-lang">${escapeHtml(lang)}</span>` : '') +
    `<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" data-wrap-code aria-pressed="false" aria-label="Wrap long lines">${iconSvg('wrap-text')}</button>` +
    `<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" data-copy-code aria-label="Copy code">${iconSvg('copy')}</button>` +
    `</span></div>` +
    `<pre tabindex="0" role="group" aria-label="${escapeHtml(`Code: ${title}`)}"><code>${body}</code></pre>` +
    (long
      ? `<button type="button" class="docs-code-more" data-expand-code aria-expanded="false">Show all ${lines.length} lines</button>`
      : '') +
    '</figure>'
  );
}
