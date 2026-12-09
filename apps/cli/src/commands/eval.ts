/**
 * `docs eval <file>`: how well the documentation answers a set of test questions.
 *
 * The file lists the questions a reader would ask, and the page or section that should
 * answer each one. Every question is put through the same search the assistant uses to
 * choose pages, so the score measures the part of the assistant that decides where to
 * look, not the model that writes the answer. That is why it runs with no model key.
 *
 * The score is the same as the search quality check (packages/search/test/quality.ts):
 * MRR (the mean of 1/rank for the first expected page) and how often an expected page is
 * in the first one, three or five results. A page limit of six matches the assistant,
 * which offers the model at most six pages (apps/server/src/modules/assistant/ask.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type DocHit, type DocsSource, normalizeRoute } from '@mdxnew/mcp';
import { bold, dim, green, red, UsageError } from '../report.ts';
import { repoSource } from '../source.ts';

/** The most pages the assistant offers the model, so the most this scores. */
export const MAX_PAGES = 6;

/** One question, and the page routes (or `page#heading`) that would answer it. */
export interface EvalQuestion {
  question: string;
  pages: string[];
}

export interface EvalResult extends EvalQuestion {
  /** The first page found, as `route#heading`, or empty when nothing was found. */
  first: string;
  /** 1-based place of the first expected page in the results, or 0 when none was found. */
  rank: number;
}

export interface EvalReport {
  results: EvalResult[];
  mrr: number;
  hits: { 1: number; 3: number; 5: number };
}

const mistake = (file: string, line: number, message: string) =>
  new UsageError(`${file}:${line}: ${message}`);

/** Keeps everything before a comment, ignoring a `#` inside quotes or a route. */
function withoutComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;
    if (quote) {
      if (char === '\\' && quote === '"') i += 1;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '#' && (i === 0 || /\s/.test(line[i - 1]!))) return line.slice(0, i);
  }
  return line;
}

/** Splits on commas that are not inside quotes or brackets. */
function splitFlow(text: string): string[] {
  const parts: string[] = [];
  let quote: string | null = null;
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quote) {
      if (char === '\\' && quote === '"') i += 1;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '[' || char === '{') depth += 1;
    else if (char === ']' || char === '}') depth -= 1;
    else if (char === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** A YAML scalar as text: quotes removed, everything else kept as written. */
function scalar(raw: string): string {
  const text = raw.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'");
  }
  return text;
}

/** `[/a, /b]` or `/a` as a list of routes. */
function routeList(raw: string, file: string, line: number): string[] {
  const text = raw.trim();
  if (!text.startsWith('['))
    throw mistake(file, line, 'pages must be a list, for example [/guide, /api#auth]');
  if (!text.endsWith(']')) throw mistake(file, line, 'pages is missing its closing ]');
  return splitFlow(text.slice(1, -1))
    .map((part) => scalar(part))
    .filter((part) => part.length > 0);
}

interface Draft {
  line: number;
  question?: string;
  pages?: string[];
}

/** Reads the YAML shape this command documents: a list of question and pages pairs. */
function parseYaml(text: string, file: string): EvalQuestion[] {
  const lines = text.split(/\r?\n/);
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  /** Set while reading a `pages:` block list, to the indent of the key. */
  let pagesIndent = -1;

  const assign = (key: string, value: string, indent: number, line: number): void => {
    if (!current) throw mistake(file, line, `"${key}" is outside a list item`);
    if (key === 'question') {
      const question = scalar(value);
      if (!question) throw mistake(file, line, 'question is empty');
      current.question = question;
    } else if (key === 'pages') {
      if (!value) {
        current.pages = [];
        pagesIndent = indent;
      } else {
        current.pages = routeList(value, file, line);
      }
    } else {
      throw mistake(file, line, `unknown field "${key}" (expected question or pages)`);
    }
  };

  const pair = (textPart: string, indent: number, line: number): void => {
    if (textPart.startsWith('{')) {
      if (!textPart.endsWith('}')) throw mistake(file, line, 'the { } map is missing its closing }');
      for (const part of splitFlow(textPart.slice(1, -1))) {
        if (!part.trim()) continue;
        const colon = part.indexOf(':');
        if (colon === -1) throw mistake(file, line, `expected "key: value", found "${part.trim()}"`);
        assign(part.slice(0, colon).trim(), part.slice(colon + 1).trim(), indent, line);
      }
      return;
    }
    const colon = textPart.indexOf(':');
    if (colon === -1) throw mistake(file, line, `expected "key: value", found "${textPart}"`);
    assign(textPart.slice(0, colon).trim(), textPart.slice(colon + 1).trim(), indent, line);
  };

  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    const content = withoutComment(raw);
    if (!content.trim()) continue;
    const indent = content.length - content.trimStart().length;
    const textPart = content.trim();

    if (pagesIndent !== -1 && indent > pagesIndent && textPart.startsWith('-')) {
      current!.pages!.push(scalar(textPart.slice(1)));
      continue;
    }
    if (pagesIndent !== -1 && indent <= pagesIndent) pagesIndent = -1;

    if (textPart === '-' || textPart.startsWith('- ')) {
      if (indent !== 0) throw mistake(file, line, 'this list item is indented without a key above it');
      if (current) drafts.push(current);
      current = { line };
      const rest = textPart.slice(1).trim();
      if (rest) pair(rest, indent, line);
      continue;
    }

    if (!current) throw mistake(file, line, "expected a list item starting with '-'");
    pair(textPart, indent, line);
  }
  if (current) drafts.push(current);

  return drafts.map((draft) => validate(draft, file));
}

function validate(draft: Draft, file: string): EvalQuestion {
  if (draft.question === undefined) throw mistake(file, draft.line, 'question is missing');
  if (draft.pages === undefined) throw mistake(file, draft.line, 'pages is missing');
  if (!draft.pages.length) throw mistake(file, draft.line, 'pages is empty');
  const empty = draft.pages.findIndex((page) => !page.trim());
  if (empty !== -1) throw mistake(file, draft.line, `pages has an empty route at ${empty + 1}`);
  return { question: draft.question, pages: draft.pages };
}

/** Reads an eval file: JSON, or the small YAML subset described in the guide. */
export function readQuestions(text: string, file: string): EvalQuestion[] {
  const trimmed = text.trim();
  if (!trimmed) throw new UsageError(`${file}: the file is empty`);
  let questions: EvalQuestion[];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      throw new UsageError(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!Array.isArray(parsed))
      throw new UsageError(`${file}: the file must be a list of { question, pages }`);
    questions = parsed.map((entry, index) => {
      const where = `${file}: entry ${index + 1}`;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        throw new UsageError(`${where}: must be an object with question and pages`);
      const { question, pages } = entry as Record<string, unknown>;
      if (typeof question !== 'string' || !question.trim())
        throw new UsageError(`${where}: question must be text`);
      if (!Array.isArray(pages) || !pages.length)
        throw new UsageError(`${where}: pages must be a non-empty list of routes`);
      if (pages.some((page) => typeof page !== 'string' || !page.trim()))
        throw new UsageError(`${where}: every page must be text`);
      return { question, pages: pages as string[] };
    });
  } else {
    questions = parseYaml(text, file);
  }
  if (!questions.length) throw new UsageError(`${file}: the file has no questions`);
  return questions;
}

/** The result as it would be written in the eval file, with a heading made into a slug. */
function label(hit: DocHit): string {
  return hit.heading ? `${hit.route}#${slug(hit.heading)}` : hit.route;
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** True when a result is one of the pages a reader would accept for the question. */
export function matches(hit: DocHit, expected: string[]): boolean {
  return expected.some((wanted) => {
    const hash = wanted.indexOf('#');
    const route = normalizeRoute(hash === -1 ? wanted : wanted.slice(0, hash));
    const fragment = hash === -1 ? '' : wanted.slice(hash + 1).trim();
    if (route !== hit.route) return false;
    if (!fragment) return true;
    const heading = hit.heading.trim().toLowerCase();
    return heading === fragment.toLowerCase() || slug(heading) === slug(fragment);
  });
}

export function summarise(results: EvalResult[]): EvalReport {
  const count = results.length;
  const share = (within: number) =>
    count ? results.filter((result) => result.rank > 0 && result.rank <= within).length / count : 0;
  return {
    results,
    mrr: count ? results.reduce((sum, result) => sum + (result.rank ? 1 / result.rank : 0), 0) / count : 0,
    hits: { 1: share(1), 3: share(3), 5: share(5) },
  };
}

/** Runs each question through search and scores where the expected page came. */
export async function evaluateQuestions(
  source: DocsSource,
  questions: EvalQuestion[],
  options: { version?: string; limit?: number } = {},
): Promise<EvalReport> {
  const results: EvalResult[] = [];
  for (const item of questions) {
    const hits = await source.search(item.question, {
      version: options.version,
      limit: options.limit ?? MAX_PAGES,
    });
    results.push({
      ...item,
      first: hits[0] ? label(hits[0]) : '',
      rank: hits.findIndex((hit) => matches(hit, item.pages)) + 1,
    });
  }
  return summarise(results);
}

function shorten(text: string, width: number): string {
  return text.length <= width ? text : `${text.slice(0, width - 1)}…`;
}

/** A table of the questions, then the totals. */
export function formatReport(report: EvalReport, min: number): string {
  const percent = (value: number) => `${(value * 100).toFixed(0)}%`;
  const longest = Math.max(...report.results.map((result) => Math.min(result.question.length, 40)), 8);
  const questionWidth = longest + 2;
  const cell = (text: string, width: number) => shorten(text, width - 1).padEnd(width);
  const lines = report.results.map((result) => {
    const place = result.rank ? `#${result.rank}` : 'miss';
    const mark = result.rank ? green(place.padEnd(7)) : red(place.padEnd(7));
    const first = result.first || 'nothing';
    return `${mark}${cell(result.question, questionWidth)}${cell(result.pages.join(' | '), 30)}${dim(first)}`;
  });
  lines.unshift(
    `${bold('RESULT').padEnd(7)}${bold(cell('QUESTION', questionWidth))}` +
      `${bold(cell('EXPECTED', 30))}${bold('FIRST FOUND')}`,
  );
  lines.push(
    `${report.mrr >= min ? green('pass') : red('fail')}  MRR ${report.mrr.toFixed(3)}   ` +
      `hits@1 ${percent(report.hits[1])}   hits@3 ${percent(report.hits[3])}   ` +
      `hits@5 ${percent(report.hits[5])}   (${report.results.length} ` +
      `question${report.results.length === 1 ? '' : 's'}, min ${min})`,
  );
  return lines.join('\n');
}

export interface EvalCommandOptions {
  root: string;
  /** The eval file, already resolved to a full path; empty when none was given. */
  file: string;
  json: boolean;
  version?: string;
  /** The lowest MRR that still passes. */
  min: number;
  limit?: number;
}

export async function evalCommand(options: EvalCommandOptions): Promise<number> {
  if (!options.file) {
    throw new UsageError(
      'Usage: docs eval <file>   (for example docs eval apps/docs/eval.yaml --root apps/docs)',
    );
  }
  let text: string;
  try {
    text = readFileSync(options.file, 'utf8');
  } catch {
    throw new UsageError(`There is no file at ${options.file}.`);
  }
  const questions = readQuestions(text, path.relative(process.cwd(), options.file) || options.file);
  const source = await repoSource({ root: options.root });
  const report = await evaluateQuestions(source, questions, {
    version: options.version,
    limit: options.limit,
  });
  const passed = report.mrr >= options.min;

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          mrr: report.mrr,
          min: options.min,
          passed,
          hits: report.hits,
          questions: report.results.map((result) => ({
            question: result.question,
            expected: result.pages,
            first: result.first,
            rank: result.rank,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    console.log(formatReport(report, options.min));
  }
  return passed ? 0 : 1;
}
