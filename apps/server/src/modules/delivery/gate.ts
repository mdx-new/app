/** The small pages readers see when they need to sign in, or when nothing is there. */
import { escapeHtml } from '@mdxnew/renderer';

export const GATE_CSP =
  "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; " +
  "form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

export interface PageLook {
  siteName: string;
  /** The published site's own stylesheet and theme script, so these pages match it. */
  css: string[];
  themeScript?: string;
}

export function shell(look: PageLook, title: string, body: string): string {
  return (
    '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<meta name="robots" content="noindex">\n' +
    `<title>${escapeHtml(title)} · ${escapeHtml(look.siteName)}</title>\n` +
    (look.themeScript ? `<script src="${escapeHtml(look.themeScript)}"></script>\n` : '') +
    look.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">\n`).join('') +
    `</head>\n<body>\n<main class="docs-gate"><div class="docs-gate-card">\n` +
    `<p class="ds-muted">${escapeHtml(look.siteName)}</p>\n<h1>${escapeHtml(title)}</h1>\n${body}\n` +
    '</div></main>\n</body>\n</html>\n'
  );
}

export interface SignInOptions {
  /** Where to return after signing in. */
  next: string;
  password: boolean;
  magicLink: boolean;
  providers: { id: string; label: string }[];
  error?: string;
}

export function signInPage(look: PageLook, options: SignInOptions): string {
  const next = escapeHtml(options.next);
  const hidden = `<input type="hidden" name="next" value="${next}">`;
  const parts: string[] = [
    '<p class="ds-muted">There is no public page at this address. If you have access, sign in to see it.</p>',
  ];
  if (options.error) parts.push(`<p class="ds-field-error" role="alert">${escapeHtml(options.error)}</p>`);
  for (const provider of options.providers) {
    const query = new URLSearchParams({ next: options.next });
    parts.push(
      `<a class="ds-btn ds-btn--secondary" href="/_docs/auth/provider/${encodeURIComponent(provider.id)}?${escapeHtml(query.toString())}">Continue with ${escapeHtml(provider.label)}</a>`,
    );
  }
  if (options.magicLink) {
    parts.push(
      `<form method="post" action="/_docs/auth/link">${hidden}` +
        '<label class="ds-label" for="email">Email</label>' +
        '<input class="ds-input" id="email" name="email" type="email" autocomplete="email" required maxlength="254">' +
        '<button class="ds-btn ds-btn--primary" type="submit">Email me a sign-in link</button></form>',
    );
  }
  if (options.password) {
    parts.push(
      `<form method="post" action="/_docs/auth/password">${hidden}` +
        '<label class="ds-label" for="password">Site password</label>' +
        '<input class="ds-input" id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">' +
        `<button class="ds-btn ${options.magicLink ? 'ds-btn--secondary' : 'ds-btn--primary'}" type="submit">Continue</button></form>`,
    );
  }
  if (!options.magicLink && !options.password && !options.providers.length) {
    parts.push('<p class="ds-muted">No way to sign in is set up. Ask the person who runs this site.</p>');
  }
  return shell(look, 'Sign in to continue', parts.join('\n'));
}

export function messagePage(look: PageLook, title: string, message: string, link?: [string, string]): string {
  const action = link
    ? `<a class="ds-btn ds-btn--secondary" href="${escapeHtml(link[0])}">${escapeHtml(link[1])}</a>`
    : '';
  return shell(look, title, `<p class="ds-muted">${escapeHtml(message)}</p>\n${action}`);
}
