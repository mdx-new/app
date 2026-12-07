/**
 * Finding a pattern in page text, safely.
 *
 * A pattern typed by an agent is untrusted input. JavaScript's own regular expressions
 * can be made to run for minutes on a short string ("catastrophic backtracking"), which
 * would let one request stop a server. RE2 matches in time proportional to the text, so
 * a hostile pattern can only be slow in proportion to the page it is run against.
 *
 * This module is kept free of the MCP SDK so the server and the command-line tool can use
 * it without loading anything else.
 */
import { RE2JS } from 're2js';

export interface LineMatch {
  /** 1-based, so it matches what an editor shows. */
  line: number;
  text: string;
}

export function compilePattern(pattern: string, ignoreCase = true): RE2JS {
  return RE2JS.compile(pattern, ignoreCase ? RE2JS.CASE_INSENSITIVE : 0);
}

/**
 * Every line of `text` that matches, up to `limit`. A pattern that is not valid is
 * reported by throwing, so the caller can tell the person what to fix.
 */
export function findLines(
  text: string,
  pattern: string,
  options: { ignoreCase?: boolean; limit?: number } = {},
): LineMatch[] {
  const limit = options.limit ?? 20;
  const regex = compilePattern(pattern, options.ignoreCase ?? true);
  const matches: LineMatch[] = [];
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (matches.length >= limit) break;
    if (regex.matcher(line).find()) matches.push({ line: index + 1, text: line });
  }
  return matches;
}

/** True when the pattern is valid, without running it. */
export function isValidPattern(pattern: string): boolean {
  try {
    compilePattern(pattern);
    return true;
  } catch {
    return false;
  }
}
