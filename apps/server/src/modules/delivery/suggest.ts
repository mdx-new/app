/**
 * Suggesting a change from a published page, at /_suggest on a server-served site.
 *
 * A reader who spots a typo should not need an account, a Git host or a fork. The page's
 * "Suggest a change" link opens a plain form, prefilled with the Markdown the reader can
 * see, and sending it turns their edit into an ordinary proposed change: the same table,
 * the same secret scan, the same review on the dashboard as an agent's draft. Nothing is
 * published from here, and the reader only ever supplies the text.
 *
 * Like the feedback board, it is plain HTML with a form, so it works with scripts off and
 * keeps no second copy of the access rules: a reader may suggest a change to exactly the
 * pages they may read.
 */

import { randomUUID } from 'node:crypto';
import { changeSet } from '@mdxnew/authoring';
import { escapeHtml } from '@mdxnew/renderer';
import type { Context, Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { Platform } from '../../platform/index.ts';
import type { AgentChanges } from '../agents/index.ts';
import { GATE_CSP, type PageLook } from './gate.ts';
import type { Visit } from './serve.ts';
import type { Site } from './sites.ts';
import type { Reading, SiteView } from './view.ts';

/** Underscore paths can never be documentation pages, so this cannot collide. */
export const SUGGEST_PATH = '/_suggest';

/** The reader's own random name, kept in a signed cookie. It is never an address. */
const READER_COOKIE = 'docs_reader';
const READER_DAYS = 365;

/** The form allows less than the request limit in app.ts, so a normal edit never hits it. */
const PAGE_LIMIT = 200_000;
const NOTE_LIMIT = 2_000;

export interface SuggestDependencies {
  platform: Platform;
  view: Reading;
  visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'>;
  mayEnter(visit: Visit): boolean;
  lookFor(site: Site): Promise<PageLook>;
  limited(c: Context, kind: string, max: number): Promise<boolean>;
  /** The answer a page route gives when a page is missing or not allowed. */
  nothingHere(c: Context, current: Visit, published: SiteView | null, next: string): Promise<Response>;
  changes: AgentChanges;
}

/** The form's own stylesheet. Inline styles are blocked by the page's policy. */
const SUGGEST_CSS = `
.sg-head{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:space-between;
  padding:1rem clamp(1rem,4vw,2.5rem);border-bottom:1px solid var(--ds-border,#e5e7eb)}
.sg-head a{font-weight:600;text-decoration:none}
.sg-main{max-width:52rem;margin:0 auto;padding:clamp(1.25rem,4vw,2.5rem) clamp(1rem,4vw,2.5rem) 4rem}
.sg-main h1{margin-top:0}
.sg-lede{color:var(--ds-muted,#6b7280);margin-top:-.5rem}
.sg-form{display:grid;gap:.75rem;margin-top:1.5rem}
.sg-form label{font-weight:600;font-size:.875rem}
/* The site may not use a textarea anywhere, so its stylesheet may not carry one. */
.sg-form textarea{width:100%;padding:.5rem .6rem;font:inherit;color:inherit;background:transparent;
  border:1px solid var(--ds-border,#e5e7eb);border-radius:.5rem;resize:vertical}
.sg-page{min-height:22rem;font-family:var(--font-mono,ui-monospace,monospace);font-size:.8125rem}
.sg-actions{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}
.sg-error{color:var(--ds-danger,#b91c1c);font-weight:600}
`;

/** A page shell that matches the site. */
function shell(look: PageLook, title: string, body: string): string {
  return (
    '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<meta name="robots" content="noindex">\n' +
    `<title>${escapeHtml(title)} · ${escapeHtml(look.siteName)}</title>\n` +
    (look.themeScript ? `<script src="${escapeHtml(look.themeScript)}"></script>\n` : '') +
    look.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">\n`).join('') +
    `<link rel="stylesheet" href="${SUGGEST_PATH}.css">\n` +
    '</head>\n<body>\n' +
    `<header class="sg-head"><a href="/">${escapeHtml(look.siteName)}</a></header>\n` +
    `<main class="sg-main">\n${body}\n</main>\n</body>\n</html>\n`
  );
}

interface FormOptions {
  route: string;
  text: string;
  note?: string;
  /** Where the page is, to return to. */
  back: string;
  message?: string;
}

function suggestForm(options: FormOptions): string {
  return (
    `<p><a href="${escapeHtml(options.back)}">← Back to the page</a></p>` +
    '<h1>Suggest a change</h1>' +
    '<p class="sg-lede">Your edit becomes a proposal for the team to review. Nothing is published directly.</p>' +
    (options.message ? `<p class="sg-error" role="alert">${escapeHtml(options.message)}</p>` : '') +
    `<form method="post" action="${SUGGEST_PATH}" class="sg-form">` +
    `<input type="hidden" name="path" value="${escapeHtml(options.route)}">` +
    '<label for="sg-page">The page’s Markdown</label>' +
    `<textarea class="ds-textarea sg-page" id="sg-page" name="page" rows="24" required maxlength="${PAGE_LIMIT}" spellcheck="true">${escapeHtml(options.text)}</textarea>` +
    '<label for="sg-note">What is wrong, or what did you change?</label>' +
    `<textarea class="ds-textarea" id="sg-note" name="note" rows="3" maxlength="${NOTE_LIMIT}" placeholder="A typo in the second paragraph; the command is out of date…">${escapeHtml(options.note ?? '')}</textarea>` +
    '<div class="sg-actions">' +
    '<button class="ds-btn ds-btn--primary" type="submit">Send the suggestion</button>' +
    `<a class="ds-btn ds-btn--ghost" href="${escapeHtml(options.back)}">Cancel</a>` +
    '</div></form>'
  );
}

export function suggestRoute(app: Hono, deps: SuggestDependencies): void {
  const { platform, view, visit, mayEnter, lookFor, limited, nothingHere, changes } = deps;
  const { config, secrets } = platform;

  app.get(`${SUGGEST_PATH}.css`, (c) =>
    c.body(SUGGEST_CSS, 200, {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'public, max-age=300',
    }),
  );

  /** Only our own pages may submit this form. */
  function sameOrigin(c: Context): boolean {
    const origin = c.req.header('origin');
    if (!origin) return true;
    try {
      return new URL(origin).host === new URL(c.req.url).host;
    } catch {
      return false;
    }
  }

  /** A page address kept on this site: one leading slash, no spaces or backslashes. */
  function pageRoute(value: string): string | null {
    const path = value.split(/[?#]/)[0] ?? '';
    if (!/^\/(?![/\\])[^\s\\]*$/.test(path) || path.length > 2000) return null;
    return path.replace(/\/+$/, '') || '/';
  }

  /**
   * A short random name for this browser, signed so it cannot be chosen by the reader.
   * No address and nothing personal is stored, and the dashboard only ever shows this.
   */
  function readerFor(c: Context): string {
    const signed = getCookie(c, READER_COOKIE);
    const known = signed ? secrets.verify(signed) : null;
    if (known) return known;
    const fresh = randomUUID().replace(/-/g, '').slice(0, 12);
    setCookie(c, READER_COOKIE, secrets.sign(fresh), {
      httpOnly: true,
      secure: config.docsUrl.startsWith('https:'),
      sameSite: 'Lax',
      path: '/',
      maxAge: READER_DAYS * 86_400,
    });
    return fresh;
  }

  /** Where a reader returns to, including the site's base path. */
  function backTo(published: SiteView, route: string): string {
    const base = published.manifest.basePath.replace(/\/$/, '');
    return `${base}${route === '/' ? '/' : route}`;
  }

  /**
   * The page at `route`, if this reader may see it. Otherwise, the same answer the page
   * route gives for a page that is missing or not allowed, so neither can be told apart.
   */
  async function target(c: Context, route: string | null, next: string) {
    const current = await visit(c);
    if (current === 'bad-token') return c.text('That token is not valid.', 401);
    if (current === 'unknown-site') return c.text('No documentation here.', 404);
    const published = await view(current.site.project.id, current.site.environment, current.reader);
    if (!published) return c.text('No documentation here.', 404);
    const page = route ? published.page(route) : undefined;
    if (!page || !mayEnter(current)) return nothingHere(c, current, published, next);
    return { current, published, page };
  }

  function headers(c: Context): void {
    c.header('content-security-policy', GATE_CSP);
    c.header('cache-control', 'private, no-store');
    c.header('x-robots-tag', 'noindex');
  }

  app.get(SUGGEST_PATH, async (c) => {
    const route = pageRoute(c.req.query('path') ?? '');
    const next = `${SUGGEST_PATH}?path=${encodeURIComponent(route ?? '/')}`;
    const found = await target(c, route, next);
    if (found instanceof Response) return found;
    const text = await found.published.markdown(found.page);
    headers(c);
    return c.html(
      shell(
        await lookFor(found.current.site),
        'Suggest a change',
        suggestForm({ route: route!, text, back: backTo(found.published, route!) }),
      ),
    );
  });

  app.post(SUGGEST_PATH, async (c) => {
    if (!sameOrigin(c)) return c.text('That suggestion did not come from this site.', 403);
    const body = await c.req.parseBody();
    const field = (name: string) => (typeof body[name] === 'string' ? (body[name] as string) : '');
    const route = pageRoute(field('path'));
    const next = `${SUGGEST_PATH}?path=${encodeURIComponent(route ?? '/')}`;
    const found = await target(c, route, next);
    if (found instanceof Response) return found;
    const { current, published, page } = found;
    const projectId = current.site.project.id;
    if (await limited(c, `suggest:${projectId}`, 10)) {
      return c.text('Too many suggestions from here. Try again in ten minutes.', 429);
    }

    const text = field('page');
    const note = field('note').trim();
    const visible = await published.markdown(page);
    const back = backTo(published, route!);
    const look = await lookFor(current.site);
    /** The form again, with what was typed still in it. */
    const again = (message: string, status: 400 | 413) => {
      headers(c);
      return c.html(
        shell(look, 'Suggest a change', suggestForm({ route: route!, text, note, back, message })),
        status,
      );
    };

    if (!text.trim()) return again('Write the change first.', 400);
    if (text.length > PAGE_LIMIT) return again('That page text is too long.', 413);
    if (note.length > NOTE_LIMIT) return again('That note is too long.', 400);
    if (text.trim() === visible.trim()) return again('Nothing was changed yet.', 400);

    try {
      await changes.propose(
        projectId,
        changeSet({
          title: `Suggested edit on ${route}`,
          summary: note || 'A reader suggested an edit from the published page.',
          operations: [{ kind: 'update', path: page.source, content: text }],
        }),
        `reader:${readerFor(c)}`,
      );
    } catch (error) {
      platform.log.warn({ err: error }, 'A reader suggestion could not be stored.');
      return again(
        'The suggestion could not be sent. The page may have moved, or this site cannot take suggestions yet.',
        400,
      );
    }
    return c.redirect(back, 303);
  });
}
