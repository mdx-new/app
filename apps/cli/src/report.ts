/** How problems and results are printed. */
import path from 'node:path';
import { type Diagnostic, formatDiagnostic } from '@mdxnew/content-model';

const colour = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number, text: string) => (colour ? `\u001b[${code}m${text}\u001b[0m` : text);
export const red = (text: string) => paint(31, text);
export const yellow = (text: string) => paint(33, text);
export const green = (text: string) => paint(32, text);
export const dim = (text: string) => paint(2, text);
export const bold = (text: string) => paint(1, text);

export function printDiagnostics(diagnostics: Diagnostic[]): { errors: number; warnings: number } {
  const sorted = [...diagnostics].sort(
    (a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0),
  );
  for (const d of sorted) {
    const text = formatDiagnostic(d);
    console.log(d.severity === 'error' ? red(text) : yellow(text));
  }
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  return { errors, warnings: diagnostics.length - errors };
}

export function summary(errors: number, warnings: number): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (!errors && !warnings) return green('No problems found.');
  return [errors ? red(count(errors, 'error')) : '', warnings ? yellow(count(warnings, 'warning')) : '']
    .filter(Boolean)
    .join(', ');
}

export const shortPath = (target: string) => path.relative(process.cwd(), target) || '.';

/** A mistake the person can fix, reported without a stack trace. */
export class UsageError extends Error {}
