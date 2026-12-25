/**
 * Small text helpers that protect raw file bytes where browser textareas normalize line endings.
 */
import { splitHead } from '@mdxnew/editor';

const BLOCK_EOL = /\r\n|\r|\n/g;

/** The line ending used most often in the file (defaults to `\n`). */
export function dominantEol(text: string): '\r\n' | '\n' | '\r' {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const rest = text.replace(/\r\n/g, '');
  const lf = rest.match(/\n/g)?.length ?? 0;
  const cr = rest.match(/\r/g)?.length ?? 0;
  if (crlf >= lf && crlf >= cr && crlf > 0) return '\r\n';
  if (cr > lf && cr > 0) return '\r';
  return '\n';
}

/** For each index in the `\n`-normalized text, the matching raw offset in `raw`. */
function normalizedOffsets(raw: string): number[] {
  const offsets: number[] = [];
  let i = 0;
  while (i < raw.length) {
    offsets.push(i);
    if (raw[i] === '\r' && raw[i + 1] === '\n') i += 2;
    else i += 1;
  }
  offsets.push(raw.length);
  return offsets;
}

/**
 * Rebuilds the file after a `<textarea>` edit, keeping untouched `\r\n` and `\r` endings intact.
 * Newly inserted newlines use the file's dominant line ending.
 */
export function preserveLineEndings(previous: string, nextNormalized: string): string {
  if (!previous.includes('\r')) return nextNormalized;
  const prevNorm = previous.replace(BLOCK_EOL, '\n');
  if (prevNorm === nextNormalized) return previous;

  const minLen = Math.min(prevNorm.length, nextNormalized.length);
  let prefix = 0;
  while (prefix < minLen && prevNorm[prefix] === nextNormalized[prefix]) prefix += 1;
  let prevEnd = prevNorm.length;
  let nextEnd = nextNormalized.length;
  while (prevEnd > prefix && nextEnd > prefix && prevNorm[prevEnd - 1] === nextNormalized[nextEnd - 1]) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  const map = normalizedOffsets(previous);
  const rawFrom = map[prefix]!;
  const rawTo = map[prevEnd]!;
  const eol = dominantEol(previous);
  const inserted = nextNormalized.slice(prefix, nextEnd).replace(/\n/g, eol);
  return previous.slice(0, rawFrom) + inserted + previous.slice(rawTo);
}

/** Converts a raw byte/code-unit offset in `raw` to the index inside a `<textarea>`. */
export function rawOffsetToTextareaOffset(raw: string, rawOffset: number): number {
  const limit = Math.min(Math.max(rawOffset, 0), raw.length);
  let out = 0;
  for (let i = 0; i < limit; i++) {
    if (raw[i] === '\r' && raw[i + 1] === '\n') {
      out += 1;
      i += 1;
    } else {
      out += 1;
    }
  }
  return out;
}

const TRAILING_EOL = /(\r\n|\n|\r)$/;

function endsWithBlankLine(text: string): boolean {
  const last = TRAILING_EOL.exec(text);
  if (!last) return false;
  return TRAILING_EOL.test(text.slice(0, last.index));
}

/**
 * Appends a standalone block (such as an uploaded SVG image reference) to the end of a page
 * without trimming trailing spaces or blank lines that already belong to the file.
 */
export function appendBlockSafely(text: string, snippet: string): string {
  if (!snippet) return text;
  const eol = dominantEol(text);
  if (text === '') return `${snippet}${eol}`;
  if (endsWithBlankLine(text)) return `${text}${snippet}${eol}`;
  if (TRAILING_EOL.test(text)) return `${text}${eol}${snippet}${eol}`;
  return `${text}${eol}${eol}${snippet}${eol}`;
}

export interface HeadParts {
  bom: string;
  /** Front matter block without the leading BOM. */
  frontMatter: string;
  body: string;
  /** True when there is no front matter or it uses YAML (`---`), false for TOML (`+++`). */
  isYaml: boolean;
}

/** Splits optional BOM and front matter cleanly so the metadata form never corrupts TOML or BOM. */
export function splitHeadParts(file: string): HeadParts {
  const { head, body } = splitHead(file);
  const bom = head.startsWith('\uFEFF') ? '\uFEFF' : '';
  const frontMatter = head.slice(bom.length);
  const isYaml = frontMatter === '' || frontMatter.startsWith('---');
  return { bom, frontMatter, body, isYaml };
}
