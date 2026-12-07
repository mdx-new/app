/**
 * redirects.txt: one rule per line, "old-address new-address". A trailing * on both
 * sides moves a whole section. Mistakes that would trap a reader fail the build.
 */
import type { Diagnostic } from '@mdxnew/content-model';

export interface Redirect {
  from: string;
  to: string;
}

const FILE = 'redirects.txt';

export function parseRedirects(
  text: string,
  routes: ReadonlySet<string>,
  diagnostics: Diagnostic[],
): Redirect[] {
  const rules = new Map<string, { to: string; line: number }>();
  const report = (line: number, message: string, hint?: string, severity: Diagnostic['severity'] = 'error') =>
    diagnostics.push({ severity, code: 'redirect', file: FILE, line, message, hint });

  for (const [index, raw] of text.split('\n').entries()) {
    const line = index + 1;
    const rule = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!rule) continue;
    const parts = rule.split(/\s+/);
    const [from, to] = parts;
    if (parts.length !== 2 || !from || !to) {
      report(line, 'Each line needs exactly two addresses: old new.');
      continue;
    }
    if (!from.startsWith('/') || from.includes('..'))
      report(line, `"${from}" must be a path starting with /.`);
    else if (!/^(\/|https?:\/\/)/.test(to)) report(line, `"${to}" must be a path or a web address.`);
    else if (routes.has(from)) report(line, `"${from}" is a real page, so this rule would hide it.`);
    else if (rules.has(from)) report(line, `"${from}" already has a rule above.`);
    else rules.set(from, { to, line });
  }

  const result: Redirect[] = [];
  for (const [from, { to, line }] of rules) {
    // Follow chains so a reader is sent straight to the end, and catch loops.
    const seen = new Set([from]);
    let target = to;
    while (rules.has(target) && !seen.has(target)) {
      seen.add(target);
      target = rules.get(target)!.to;
    }
    if (seen.has(target)) {
      report(line, `"${from}" ends up back where it started.`);
      continue;
    }
    if (target !== to)
      report(
        line,
        `"${from}" goes through another redirect.`,
        `Point it straight at "${target}".`,
        'warning',
      );
    const page = target.replace(/[#?].*$/, '');
    if (target.startsWith('/') && !page.includes('*') && !routes.has(page)) {
      report(line, `The destination "${target}" does not exist.`);
      continue;
    }
    result.push({ from, to: target });
  }
  return result;
}

/** Finds the destination for a requested path, or null when no rule matches. */
export function matchRedirect(redirects: readonly Redirect[], requested: string): string | null {
  const exact = redirects.find((r) => r.from === requested);
  if (exact) return exact.to;
  for (const rule of redirects) {
    if (!rule.from.endsWith('*')) continue;
    const prefix = rule.from.slice(0, -1);
    if (!requested.startsWith(prefix)) continue;
    const rest = requested.slice(prefix.length).replace(/^\/+/, '');
    return rule.to.endsWith('*') ? rule.to.slice(0, -1) + rest : rule.to;
  }
  return null;
}
