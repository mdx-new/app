/**
 * The public feedback board, at /_feedback on a documentation site.
 *
 * It is plain HTML with forms, not a client-side app. That is a deliberate choice: a
 * suggestion box has to work on a phone with a bad connection, has to be readable by a
 * search engine, and has to keep working when a script fails to load. Voting, posting and
 * commenting are ordinary form submissions, so the page is useful before any JavaScript
 * runs, and there is no second copy of the access rules to keep in step.
 *
 * The board is off unless a project turns it on, and a preview environment is only for the
 * people working on the docs, exactly as a page is.
 */

import { randomUUID } from 'node:crypto';
import type {
  ChangelogEntry,
  DuplicateCandidate,
  FeedbackBoard,
  FeedbackKind,
  FeedbackPost,
  FeedbackStatus,
  RoadmapView,
} from '@mdxnew/api-contract';
import { escapeHtml } from '@mdxnew/renderer';
import type { Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Platform } from '../../platform/index.ts';
import type { Feedback } from '../feedback/index.ts';
import type { Identity, User } from '../identity/index.ts';
import type { PageLook } from './gate.ts';
import { localPath, type Visit } from './serve.ts';
import type { Site } from './sites.ts';

/** Underscore paths can never be documentation pages, so this cannot collide. */
export const FEEDBACK_PATH = '/_feedback';

const VOTER_COOKIE = 'docs_voter';
const VOTER_DAYS = 365;

/**
 * Where a form goes afterwards: the reader's own page, or the board if the address is not on
 * this site. The same rule as the sign-in forms, so "next" can never point elsewhere.
 */
function nextPath(value: string): string {
  const path = localPath(value);
  // localPath answers "/" for anything else; the board is the friendlier place to land.
  return path === '/' && value !== '/' ? FEEDBACK_PATH : path;
}

/**
 * A request as a reader may see it. The internal author key (`user:<id>`, `reader:<uuid>`)
 * stays on the dashboard: the public board already shows the display name.
 */
function publicPost(post: FeedbackPost): Omit<FeedbackPost, 'author'> {
  const copy: Partial<FeedbackPost> = { ...post };
  delete copy.author;
  return copy as Omit<FeedbackPost, 'author'>;
}

export interface FeedbackRouteDependencies {
  platform: Platform;
  feedback: Feedback;
  identity: Identity;
  visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'>;
  mayEnter(visit: Visit): boolean;
  limited(c: Context, kind: string, max: number): Promise<boolean>;
  /** The site's own stylesheet and theme script, so the board looks like the docs. */
  lookFor(site: Site): Promise<PageLook>;
}

const STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: 'Open',
  planned: 'Planned',
  in_progress: 'In progress',
  shipped: 'Shipped',
  declined: 'Declined',
  duplicate: 'Merged',
};

const STATUS_TONE: Record<FeedbackStatus, string> = {
  open: 'ds-badge--outline',
  planned: 'ds-badge--info',
  in_progress: 'ds-badge--warning',
  shipped: 'ds-badge--success',
  declined: 'ds-badge--outline',
  duplicate: 'ds-badge--outline',
};

/** The board's own stylesheet. Inline styles are blocked by the page's policy. */
const BOARD_CSS = `
.fb-head{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:space-between;
  padding:1rem clamp(1rem,4vw,2.5rem);border-bottom:1px solid var(--ds-border,#e5e7eb)}
.fb-head a{text-decoration:none}
.fb-brand{font-weight:600}
.fb-nav{display:flex;gap:1rem;flex-wrap:wrap}
.fb-nav a[aria-current="page"]{font-weight:600;text-decoration:underline}
.fb-main{max-width:56rem;margin:0 auto;padding:clamp(1.25rem,4vw,2.5rem) clamp(1rem,4vw,2.5rem) 4rem}
.fb-main h1{margin-top:0}
.fb-lede{color:var(--ds-muted,#6b7280);margin-top:-.5rem}
.fb-filters{display:flex;flex-wrap:wrap;gap:.5rem;margin:1.5rem 0}
.fb-filters a{padding:.25rem .6rem;border:1px solid var(--ds-border,#e5e7eb);border-radius:999px;
  font-size:.875rem;text-decoration:none}
/* The chosen filter is marked with the page's own text colour, so it reads on a light site
   and a dark one without depending on theme variables the site may not define. */
.fb-filters a[aria-current="true"]{border-color:currentColor;font-weight:600;
  background:color-mix(in srgb,currentColor 12%,transparent)}
.fb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.75rem}
.fb-item{display:flex;gap:1rem;padding:1rem;border:1px solid var(--ds-border,#e5e7eb);border-radius:.75rem}
.fb-vote{display:flex;flex-direction:column;align-items:center;gap:.15rem;min-width:3.25rem}
.fb-vote button{display:flex;flex-direction:column;align-items:center;gap:.1rem;width:100%;
  padding:.4rem .25rem;border:1px solid var(--ds-border,#e5e7eb);border-radius:.5rem;
  background:transparent;cursor:pointer;font:inherit;line-height:1.1}
.fb-vote button[aria-pressed="true"]{border-color:currentColor;font-weight:600;
  background:color-mix(in srgb,currentColor 10%,transparent)}
.fb-vote span{font-size:.75rem;color:var(--ds-muted,#6b7280)}
.fb-item-main{flex:1;min-width:0}
/* One request, in full: the title and its facts on the left, the vote on the right. */
.fb-detail-head{display:flex;gap:1.5rem;align-items:flex-start;justify-content:space-between;
  flex-wrap:wrap;margin-bottom:1rem}
.fb-detail-main{flex:1;min-width:14rem}
.fb-detail-main h1{margin:0 0 .5rem}
.fb-item-title{margin:0 0 .25rem;font-size:1.0625rem}
.fb-item-title a{text-decoration:none}
.fb-item-body{margin:0;color:var(--ds-muted,#6b7280);font-size:.9375rem;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.fb-meta{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-top:.5rem;font-size:.8125rem;
  color:var(--ds-muted,#6b7280)}
.fb-form{display:flex;flex-direction:column;gap:.75rem;margin:1rem 0 2rem;padding:1rem;
  border:1px solid var(--ds-border,#e5e7eb);border-radius:.75rem}
.fb-form label{font-weight:600;font-size:.875rem}
.fb-form input,.fb-form textarea,.fb-form select{width:100%;padding:.5rem .6rem;font:inherit;
  border:1px solid var(--ds-border,#e5e7eb);border-radius:.5rem;background:transparent;color:inherit}
.fb-form textarea{min-height:7rem;resize:vertical}
.fb-row{display:flex;gap:.75rem;flex-wrap:wrap}
.fb-row>*{flex:1;min-width:10rem}
.fb-actions{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}
.fb-columns{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));margin-top:1.5rem}
.fb-column h2{font-size:1rem;margin:0 0 .5rem}
.fb-column ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.fb-column li{padding:.6rem .75rem;border:1px solid var(--ds-border,#e5e7eb);border-radius:.5rem}
.fb-column a{text-decoration:none;font-weight:500}
/* Shipped sits below the columns, so it needs room to read as a separate list. */
.fb-shipped{margin-top:2.5rem}
.fb-shipped h2{font-size:1rem;margin:0 0 .5rem}
.fb-empty{padding:2rem 1rem;text-align:center;color:var(--ds-muted,#6b7280);
  border:1px dashed var(--ds-border,#e5e7eb);border-radius:.75rem}
.fb-entry{padding:1rem 0;border-bottom:1px solid var(--ds-border,#e5e7eb)}
.fb-entry h2{margin:0 0 .25rem;font-size:1.125rem}
.fb-entry p{white-space:pre-wrap}
.fb-comment{padding:.75rem 0;border-top:1px solid var(--ds-border,#e5e7eb)}
.fb-comment p{margin:.25rem 0 0;white-space:pre-wrap}
.fb-note{font-size:.8125rem;color:var(--ds-muted,#6b7280)}
.fb-candidate{padding:.75rem;border:1px solid var(--ds-border,#e5e7eb);border-radius:.5rem;margin-bottom:.5rem}
/* A button that reads as a link, for the one action that is not a decision. */
.fb-forget{display:flex;flex-wrap:wrap;gap:.5rem;align-items:baseline;margin-top:2.5rem;
  padding-top:1rem;border-top:1px solid var(--ds-border,#e5e7eb)}
.fb-link{padding:0;border:0;background:none;font:inherit;color:inherit;cursor:pointer;
  text-decoration:underline;text-underline-offset:.15em}
`;

/** A page shell that matches the site, wide enough for a list. */
function page(look: PageLook, title: string, body: string) {
  return (
    '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${escapeHtml(title)} · ${escapeHtml(look.siteName)}</title>\n` +
    (look.themeScript ? `<script src="${escapeHtml(look.themeScript)}"></script>\n` : '') +
    look.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">\n`).join('') +
    `<link rel="stylesheet" href="${FEEDBACK_PATH}.css">\n` +
    '</head>\n<body>\n' +
    `<header class="fb-head"><a class="fb-brand" href="/">${escapeHtml(look.siteName)}</a>` +
    `<nav class="fb-nav" aria-label="Feedback">${navLinks('board')}</nav></header>\n` +
    `<main class="fb-main">\n${body}\n</main>\n</body>\n</html>\n`
  );
}

function navLinks(current: 'board' | 'roadmap' | 'changelog'): string {
  const items: [string, string, string][] = [
    ['board', `${FEEDBACK_PATH}`, 'Requests'],
    ['roadmap', `${FEEDBACK_PATH}?view=roadmap`, 'Roadmap'],
    ['changelog', `${FEEDBACK_PATH}?view=changelog`, 'Changelog'],
  ];
  return items
    .map(
      ([id, href, label]) =>
        `<a href="${href}"${id === current ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`,
    )
    .join('');
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A short, safe excerpt: the first paragraph, cut at a word boundary. */
function excerpt(text: string, limit = 220): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  return `${cut.slice(0, cut.lastIndexOf(' ')) || cut}…`;
}

function voteForm(post: FeedbackPost, next: string): string {
  return (
    `<form method="post" action="${FEEDBACK_PATH}/vote" class="fb-vote">` +
    `<input type="hidden" name="post" value="${escapeHtml(post.id)}">` +
    `<input type="hidden" name="next" value="${escapeHtml(next)}">` +
    `<button type="submit" aria-pressed="${post.voted}" aria-label="${post.voted ? 'Remove your vote' : 'Vote for'} ${escapeHtml(post.title)}">` +
    `<span aria-hidden="true">▲</span>${post.votes}</button>` +
    `<span>${post.votes === 1 ? 'vote' : 'votes'}</span></form>`
  );
}

function postItem(post: FeedbackPost, next: string): string {
  const href = `${FEEDBACK_PATH}?post=${encodeURIComponent(post.id)}`;
  return (
    '<li class="fb-item">' +
    voteForm(post, next) +
    '<div class="fb-item-main">' +
    `<h2 class="fb-item-title"><a href="${href}">${escapeHtml(post.title)}</a></h2>` +
    (post.body ? `<p class="fb-item-body">${escapeHtml(excerpt(post.body))}</p>` : '') +
    '<p class="fb-meta">' +
    `<span class="ds-badge ${STATUS_TONE[post.status]}">${STATUS_LABEL[post.status]}</span>` +
    `<span>${post.kind === 'bug' ? 'Bug' : 'Request'}</span>` +
    `<span>${plural(post.comments, 'comment')}</span>` +
    `<span>by ${escapeHtml(post.authorName)}</span>` +
    (post.issue
      ? `<a href="${escapeHtml(post.issue.url)}" rel="noreferrer noopener">Issue #${post.issue.number}</a>`
      : '') +
    '</p></div></li>'
  );
}

function newRequestForm(kind: FeedbackKind, next: string): string {
  return (
    '<details class="fb-form"><summary><strong>Ask for something, or report a bug</strong></summary>' +
    `<form method="post" action="${FEEDBACK_PATH}/request" class="fb-form">` +
    `<input type="hidden" name="next" value="${escapeHtml(next)}">` +
    '<div class="fb-row">' +
    '<div><label for="fb-kind">What is it?</label>' +
    `<select id="fb-kind" name="kind"><option value="feature"${kind === 'feature' ? ' selected' : ''}>A feature request</option>` +
    `<option value="bug"${kind === 'bug' ? ' selected' : ''}>A bug report</option></select></div>` +
    '<div><label for="fb-name">Your name</label>' +
    '<input id="fb-name" name="name" maxlength="80" autocomplete="name" placeholder="Optional"></div>' +
    '</div>' +
    '<div><label for="fb-title">Title</label>' +
    '<input id="fb-title" name="title" required minlength="4" maxlength="160" ' +
    'placeholder="One line: what should change?"></div>' +
    '<div><label for="fb-body">Details</label>' +
    '<textarea id="fb-body" name="body" maxlength="20000" ' +
    'placeholder="What are you trying to do, and what gets in the way?"></textarea></div>' +
    '<div class="fb-actions"><button class="ds-btn ds-btn--primary" type="submit">Send it</button>' +
    '<span class="fb-note">We check for an existing request first.</span></div>' +
    '</form></details>'
  );
}

function boardView(
  board: FeedbackBoard,
  options: { kind?: FeedbackKind; status?: string; next: string; anonymous: boolean },
): string {
  const filters: [string, string, boolean][] = [
    ['All', `${FEEDBACK_PATH}`, !options.kind && !options.status],
    ['Requests', `${FEEDBACK_PATH}?kind=feature`, options.kind === 'feature'],
    ['Bugs', `${FEEDBACK_PATH}?kind=bug`, options.kind === 'bug'],
    ['Planned', `${FEEDBACK_PATH}?status=planned`, options.status === 'planned'],
    ['Shipped', `${FEEDBACK_PATH}?status=shipped`, options.status === 'shipped'],
  ];
  const list = board.posts.length
    ? `<ul class="fb-list">${board.posts.map((post) => postItem(post, options.next)).join('')}</ul>`
    : '<p class="fb-empty">Nothing here yet. The first request is the hardest.</p>';

  return (
    '<h1>Feedback</h1>' +
    `<p class="fb-lede">${plural(board.counts.feature, 'request')}, ${plural(board.counts.bug, 'bug report')}. ` +
    'Vote for what matters to you; the most voted rise to the top.</p>' +
    newRequestForm(options.kind ?? 'feature', options.next) +
    `<nav class="fb-filters" aria-label="Filter">${filters
      .map(([label, href, current]) => `<a href="${href}" aria-current="${current}">${label}</a>`)
      .join('')}</nav>` +
    list +
    // Only a reader without an account has a browser identity to forget. A signed-in
    // reader's votes follow the account, so the cookie would not change anything.
    (options.anonymous
      ? `<form method="post" action="${FEEDBACK_PATH}/forget" class="fb-forget">` +
        '<button class="fb-link" type="submit">Forget this browser</button>' +
        '<span class="fb-note">Your votes stay counted; this browser stops being recognised.</span>' +
        '</form>'
      : '')
  );
}

function postView(
  post: FeedbackPost,
  comments: { id: string; authorName: string; body: string; createdAt: number }[],
  next: string,
): string {
  const thread = comments.length
    ? comments
        .map(
          (comment) =>
            `<div class="fb-comment"><strong>${escapeHtml(comment.authorName)}</strong> ` +
            `<span class="fb-note">${new Date(comment.createdAt).toISOString().slice(0, 10)}</span>` +
            `<p>${escapeHtml(comment.body)}</p></div>`,
        )
        .join('')
    : '<p class="fb-note">No comments yet.</p>';

  return (
    `<p><a href="${FEEDBACK_PATH}">← All feedback</a></p>` +
    // The vote sits beside the title, where it is the first thing a reader looks for.
    '<div class="fb-detail-head"><div class="fb-detail-main">' +
    `<h1>${escapeHtml(post.title)}</h1>` +
    '<p class="fb-meta">' +
    `<span class="ds-badge ${STATUS_TONE[post.status]}">${STATUS_LABEL[post.status]}</span>` +
    `<span>${post.kind === 'bug' ? 'Bug report' : 'Feature request'}</span>` +
    `<span>by ${escapeHtml(post.authorName)}</span>` +
    `<span>${new Date(post.createdAt).toISOString().slice(0, 10)}</span>` +
    (post.issue
      ? `<a href="${escapeHtml(post.issue.url)}" rel="noreferrer noopener">Issue #${post.issue.number}</a>`
      : '') +
    '</p></div>' +
    voteForm(post, next) +
    '</div>' +
    (post.body ? `<p>${escapeHtml(post.body)}</p>` : '') +
    (post.decisionNote
      ? `<p class="fb-note"><strong>Decision:</strong> ${escapeHtml(post.decisionNote)}</p>`
      : '') +
    `<h2>${plural(post.comments, 'comment')}</h2>` +
    thread +
    `<form method="post" action="${FEEDBACK_PATH}/comment" class="fb-form">` +
    `<input type="hidden" name="post" value="${escapeHtml(post.id)}">` +
    `<input type="hidden" name="next" value="${escapeHtml(next)}">` +
    '<div><label for="fb-comment">Add a comment</label>' +
    '<textarea id="fb-comment" name="body" required maxlength="10000"></textarea></div>' +
    '<div class="fb-actions"><button class="ds-btn ds-btn--primary" type="submit">Comment</button></div>' +
    '</form>'
  );
}

function roadmapView(roadmap: RoadmapView): string {
  const columns = roadmap.columns
    .map((column) => {
      const items = column.posts.length
        ? `<ul>${column.posts
            .map(
              (post) =>
                `<li><a href="${FEEDBACK_PATH}?post=${encodeURIComponent(post.id)}">${escapeHtml(post.title)}</a>` +
                `<div class="fb-note">${plural(post.votes, 'vote')} · ${STATUS_LABEL[post.status]}</div></li>`,
            )
            .join('')}</ul>`
        : '<p class="fb-note">Nothing here yet.</p>';
      return `<section class="fb-column"><h2>${escapeHtml(column.title)}</h2>${items}</section>`;
    })
    .join('');

  const shipped = roadmap.shipped.length
    ? `<section class="fb-shipped"><h2>Shipped</h2><ul class="fb-list">${roadmap.shipped
        .map(
          (post) =>
            `<li class="fb-item"><div class="fb-item-main">` +
            `<h3 class="fb-item-title"><a href="${FEEDBACK_PATH}?post=${encodeURIComponent(post.id)}">${escapeHtml(post.title)}</a></h3>` +
            `<p class="fb-meta"><span>${new Date(post.decidedAt ?? post.createdAt).toISOString().slice(0, 10)}</span>` +
            `<span>${plural(post.votes, 'vote')}</span></p></div></li>`,
        )
        .join('')}</ul></section>`
    : '';

  return (
    '<h1>Roadmap</h1>' +
    '<p class="fb-lede">What we are working on, and what is next. Every item here came from a request.</p>' +
    `<div class="fb-columns">${columns}</div>` +
    shipped +
    `<p class="fb-note"><a href="${FEEDBACK_PATH}">Vote on a request</a> to move it up.</p>`
  );
}

function changelogView(entries: ChangelogEntry[]): string {
  if (entries.length === 0) {
    return '<h1>Changelog</h1><p class="fb-empty">Nothing has shipped yet.</p>';
  }
  const items = entries
    .map((entry) => {
      const linked = entry.posts.length
        ? `<p class="fb-note">Answers: ${entry.posts
            .map(
              (post) =>
                `<a href="${FEEDBACK_PATH}?post=${encodeURIComponent(post.id)}">${escapeHtml(post.title)}</a>`,
            )
            .join(', ')}</p>`
        : '';
      return (
        '<article class="fb-entry">' +
        `<h2>${escapeHtml(entry.title)}</h2>` +
        `<p class="fb-note">${new Date(entry.publishedAt ?? entry.createdAt).toISOString().slice(0, 10)}` +
        (entry.version ? ` · ${escapeHtml(entry.version)}` : '') +
        '</p>' +
        (entry.body ? `<p>${escapeHtml(entry.body)}</p>` : '') +
        linked +
        '</article>'
      );
    })
    .join('');
  return `<h1>Changelog</h1><p class="fb-lede">What changed, and which requests it answers.</p>${items}`;
}

/** The page shown when a new request looks like one that already exists. */
function duplicateView(
  candidates: DuplicateCandidate[],
  fields: { kind: FeedbackKind; title: string; body: string; name: string; next: string },
): string {
  const carried: [string, string][] = [
    ['kind', fields.kind],
    ['title', fields.title],
    ['body', fields.body],
    ['name', fields.name],
    ['next', fields.next],
    ['confirm', '1'],
  ];
  const hidden = carried
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
    .join('');
  const list = candidates
    .map(
      (candidate) =>
        '<div class="fb-candidate">' +
        `<a href="${FEEDBACK_PATH}?post=${encodeURIComponent(candidate.post.id)}">${escapeHtml(candidate.post.title)}</a>` +
        `<div class="fb-note">${plural(candidate.post.votes, 'vote')} · ` +
        `shares ${candidate.shared.map((word) => escapeHtml(word)).join(', ')}</div></div>`,
    )
    .join('');
  return (
    '<h1>Is this already asked for?</h1>' +
    `<p class="fb-lede">${plural(candidates.length, 'request')} looks like yours. ` +
    'Voting for one of them counts more than adding another.</p>' +
    list +
    `<form method="post" action="${FEEDBACK_PATH}/request" class="fb-form">${hidden}` +
    '<div class="fb-actions"><button class="ds-btn ds-btn--secondary" type="submit">' +
    'Mine is different, post it</button>' +
    `<a class="ds-btn ds-btn--ghost" href="${FEEDBACK_PATH}">Cancel</a></div></form>`
  );
}

export function feedbackRoute(app: Hono, deps: FeedbackRouteDependencies) {
  const { platform, feedback, visit, mayEnter, limited } = deps;
  const { config, secrets } = platform;

  /** The stylesheet, served once and cached: it never changes between requests. */
  app.get(`${FEEDBACK_PATH}.css`, (c) =>
    c.body(BOARD_CSS, 200, {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'public, max-age=300',
    }),
  );

  /**
   * Who is voting. A signed-in person is known by their account, so their votes follow them
   * between devices. Anyone else gets a random id in a signed cookie: one vote per browser,
   * with no address stored and nothing to leak if the cookie is copied.
   */
  function voterFor(c: Context, user: { id: string; name: string } | null): { key: string; name: string } {
    if (user) return { key: `user:${user.id}`, name: user.name };
    const existing = getCookie(c, VOTER_COOKIE);
    const id = existing ? secrets.verify(existing) : null;
    if (id) return { key: `reader:${id}`, name: 'A reader' };
    const fresh = randomUUID();
    setCookie(c, VOTER_COOKIE, secrets.sign(fresh), {
      httpOnly: true,
      secure: config.docsUrl.startsWith('https:'),
      sameSite: 'Lax',
      path: '/',
      maxAge: VOTER_DAYS * 86_400,
    });
    return { key: `reader:${fresh}`, name: 'A reader' };
  }

  /** Only our own pages may submit these forms. */
  function sameOrigin(c: Context): boolean {
    const origin = c.req.header('origin');
    if (!origin) return true;
    try {
      return new URL(origin).host === new URL(c.req.url).host;
    } catch {
      return false;
    }
  }

  async function form(c: Context) {
    if (!sameOrigin(c)) return null;
    const current = await visit(c);
    if (current === 'bad-token' || current === 'unknown-site') return null;
    if (!mayEnter(current)) return null;
    const settings = await feedback.settings.get(current.site.project.id);
    if (!settings.enabled) return null;
    const body = await c.req.parseBody();
    const field = (name: string) => (typeof body[name] === 'string' ? (body[name] as string) : '');
    return { current, settings, field };
  }

  app.get(FEEDBACK_PATH, async (c) => {
    const current = await visit(c);
    if (current === 'bad-token') return c.text('That token is not valid.', 401);
    if (current === 'unknown-site') return c.text('No documentation here.', 404);
    if (!mayEnter(current)) return c.text('Sign in to see this feedback board.', 401);
    const projectId = current.site.project.id;
    const settings = await feedback.settings.get(projectId);
    if (!settings.enabled) return c.text('There is no feedback board here.', 404);

    const url = new URL(c.req.url);
    const view = url.searchParams.get('view');
    const postId = url.searchParams.get('post');
    const kindParam = url.searchParams.get('kind');
    const kind = kindParam === 'bug' || kindParam === 'feature' ? kindParam : undefined;
    const statusParam = url.searchParams.get('status') ?? undefined;
    const user = await platformUser(c);
    const voter = voterFor(c, user);
    const next = `${FEEDBACK_PATH}${url.search}`;
    const shell = await deps.lookFor(current.site);

    c.header('cache-control', 'private, no-store');
    c.header('x-robots-tag', 'noindex');

    if (postId) {
      const post = await feedback.posts.get(projectId, postId, voter.key);
      if (!post.visible) return c.text('There is no request at this address.', 404);
      const comments = await feedback.comments.list(projectId, postId);
      return c.html(page(shell, post.title, postView(post, comments, next)));
    }

    if (view === 'roadmap') {
      const roadmap = await feedback.roadmap.view(projectId, { voter: voter.key });
      return c.html(page(shell, 'Roadmap', roadmapView(roadmap)));
    }

    if (view === 'changelog') {
      const entries = await feedback.changelog.list(projectId, { status: 'published', limit: 50 });
      return c.html(page(shell, 'Changelog', changelogView(entries)));
    }

    const board = await feedback.board(projectId, {
      voter: voter.key,
      ...(kind ? { kind } : {}),
      ...(statusParam ? { status: [statusParam as FeedbackStatus] } : {}),
    });
    // A reader is not shown totals that include a request waiting for approval.
    board.counts = await feedback.posts.counts(projectId, { public: true });
    return c.html(
      page(
        shell,
        'Feedback',
        boardView(board, {
          ...(kind ? { kind } : {}),
          ...(statusParam ? { status: statusParam } : {}),
          next,
          anonymous: !user,
        }),
      ),
    );
  });

  /** The same board as JSON, for a script or an agent that would rather not parse HTML. */
  app.get(`${FEEDBACK_PATH}.json`, async (c) => {
    const current = await visit(c);
    if (current === 'bad-token') return c.json({ title: 'invalid_token', status: 401 }, 401);
    if (current === 'unknown-site') return c.json({ title: 'not_found', status: 404 }, 404);
    if (!mayEnter(current)) return c.json({ title: 'unauthorized', status: 401 }, 401);
    const projectId = current.site.project.id;
    const settings = await feedback.settings.get(projectId);
    if (!settings.enabled) return c.json({ title: 'not_found', status: 404 }, 404);
    const voter = voterFor(c, await platformUser(c));
    c.header('cache-control', 'private, no-store');
    const board = await feedback.board(projectId, { voter: voter.key });
    board.counts = await feedback.posts.counts(projectId, { public: true });
    const roadmap = await feedback.roadmap.view(projectId, { voter: voter.key });
    return c.json({
      board: { ...board, posts: board.posts.map(publicPost) },
      roadmap: {
        columns: roadmap.columns.map((column) => ({ ...column, posts: column.posts.map(publicPost) })),
        shipped: roadmap.shipped.map(publicPost),
      },
      // The author key stays on the dashboard, as on the posts above.
      changelog: (await feedback.changelog.list(projectId, { status: 'published', limit: 50 })).map(
        ({ createdBy: _createdBy, ...entry }) => entry,
      ),
    });
  });

  app.post(`${FEEDBACK_PATH}/request`, async (c) => {
    const input = await form(c);
    if (!input) return c.text('That request did not come from this site.', 403);
    const { current, settings, field } = input;
    if (await limited(c, `feedback:request:${current.site.project.id}`, 10)) {
      return c.text('Too many requests from here. Try again in ten minutes.', 429);
    }
    const user = await platformUser(c);
    if (!user && !settings.allowAnonymous) {
      return c.redirect(`${FEEDBACK_PATH}?signin=1`, 303);
    }
    const voter = voterFor(c, user);
    const kind: FeedbackKind = field('kind') === 'bug' ? 'bug' : 'feature';
    const title = field('title').trim();
    const body = field('body').trim();
    const name = field('name').trim() || voter.name;
    const next = nextPath(field('next'));
    const projectId = current.site.project.id;

    if (title.length < 4) return c.text('Give the request a title of at least 4 characters.', 400);

    // The check happens before anything is written, so a duplicate is never created and
    // then deleted. The reader decides: "mine is different" posts it anyway.
    if (field('confirm') !== '1') {
      const candidates = await feedback.duplicates(projectId, { title, body, kind });
      if (candidates.length > 0) {
        const shell = await deps.lookFor(current.site);
        c.header('cache-control', 'private, no-store');
        return c.html(
          page(
            shell,
            'Is this already asked for?',
            duplicateView(candidates, { kind, title, body, name, next }),
          ),
        );
      }
    }

    const post = await feedback.submit({
      projectId,
      kind,
      title,
      body,
      author: voter.key,
      authorName: name,
      authorEmail: user?.email ?? null,
    });
    return c.redirect(`${FEEDBACK_PATH}?post=${encodeURIComponent(post.id)}`, 303);
  });

  app.post(`${FEEDBACK_PATH}/vote`, async (c) => {
    const input = await form(c);
    if (!input) return c.text('That vote did not come from this site.', 403);
    const { current, field } = input;
    if (await limited(c, `feedback:vote:${current.site.project.id}`, 120)) {
      return c.text('Too many votes from here. Try again in ten minutes.', 429);
    }
    const voter = voterFor(c, await platformUser(c));
    const postId = field('post');
    const next = nextPath(field('next'));
    try {
      await feedback.votes.toggle(current.site.project.id, postId, voter.key);
    } catch {
      // A merged or declined request cannot take votes; the page will say so.
    }
    return c.redirect(next, 303);
  });

  app.post(`${FEEDBACK_PATH}/comment`, async (c) => {
    const input = await form(c);
    if (!input) return c.text('That comment did not come from this site.', 403);
    const { current, settings, field } = input;
    if (await limited(c, `feedback:comment:${current.site.project.id}`, 30)) {
      return c.text('Too many comments from here. Try again in ten minutes.', 429);
    }
    const user = await platformUser(c);
    if (!user && !settings.allowAnonymous) return c.redirect(`${FEEDBACK_PATH}?signin=1`, 303);
    const voter = voterFor(c, user);
    const postId = field('post');
    const next = nextPath(field('next'));
    try {
      await feedback.comments.add({
        projectId: current.site.project.id,
        postId,
        author: voter.key,
        authorName: user?.name ?? 'A reader',
        body: field('body'),
      });
    } catch {
      return c.redirect(next, 303);
    }
    return c.redirect(next, 303);
  });

  /** Signing out of the board forgets the browser's vote identity too. */
  app.post(`${FEEDBACK_PATH}/forget`, async (c) => {
    if (!sameOrigin(c)) return c.text('That request did not come from this site.', 403);
    deleteCookie(c, VOTER_COOKIE, { path: '/' });
    return c.redirect(FEEDBACK_PATH, 303);
  });

  /** The signed-in person, if this site has a session for them. */
  function platformUser(c: Context): Promise<User | null> {
    return deps.identity.userFor(c.req.raw.headers);
  }
}
