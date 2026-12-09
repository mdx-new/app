/**
 * The search dialog. Loaded the first time someone opens search. On a static site it
 * reads the index files and searches in the browser; on a server it asks the server,
 * which only searches what this reader is allowed to see.
 */
import type { Hit, PartitionSource } from '@mdxnew/search/query';
import { search } from '@mdxnew/search/query';
import { config, recall, remember } from './shared.ts';

interface Answer {
  hits: Hit[];
  tags: string[];
}

interface Recent {
  href: string;
  title: string;
}

const RECENT_KEY = `docs-search-recent:${config.basePath}`;

const ICONS = {
  page: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/>',
  section: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  recent: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ask: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  versions: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
};

const dialog = document.getElementById('search') as HTMLDialogElement;
const input = dialog.querySelector('input')!;
const list = dialog.querySelector<HTMLElement>('#search-results')!;
const filters = dialog.querySelector<HTMLElement>('.docs-search-filters')!;

/**
 * The site's languages, when it has more than one. Older builds leave them out, and
 * then nothing is filtered and the site behaves as it did.
 */
const settings = config as typeof config & {
  language?: string;
  languages?: { id: string; label: string }[];
};
const languages = settings.languages ?? [];
const defaultLanguage = languages[0]?.id;
let language = settings.language ?? 'all';

/** Screen readers hear what happened here; a list of choices may only contain choices. */
const status = dialog.appendChild(document.createElement('p'));
status.className = 'ds-sr-only';
status.setAttribute('role', 'status');

let version = config.version;
let tag = '';
let selected = 0;
let asked = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// ---- asking -------------------------------------------------------------------------

const files = new Map<string, Promise<unknown>>();

function fetchJson(url: string): Promise<unknown> {
  let file = files.get(url);
  if (!file) {
    file = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${url}`);
      return response.json() as Promise<unknown>;
    });
    // A failed download is tried again next time.
    file.catch(() => files.delete(url));
    files.set(url, file);
  }
  return file;
}

async function ask(query: string): Promise<Answer> {
  if (config.searchOnServer) {
    const address = new URL(config.searchUrl, location.href);
    address.searchParams.set('q', query);
    address.searchParams.set('version', version);
    if (tag) address.searchParams.set('tag', tag);
    const response = await fetch(address);
    if (!response.ok) throw new Error('Search failed');
    return (await response.json()) as Answer;
  }
  const folder = new URL('.', new URL(config.searchUrl, location.href));
  const index = (await fetchJson(config.searchUrl)) as {
    partitions: { version: string; language?: string; files: Record<string, string> }[];
  };
  const sources: PartitionSource[] = index.partitions
    .filter((part) => version === 'all' || part.version === version)
    // A partition from an older build has no language; it is searched as before.
    .filter((part) => language === 'all' || !part.language || part.language === language)
    .map((part) => ({
      version: part.version,
      read: (name) => fetchJson(new URL(part.files[name]!, folder).href),
    }));
  const metas = await Promise.all(sources.map((s) => s.read('meta') as Promise<{ tags: string[] }>));
  return {
    hits: await search(sources, query, { tag: tag || undefined }),
    tags: [...new Set(metas.flatMap((m) => m.tags))].sort(),
  };
}

// ---- showing ------------------------------------------------------------------------

function element(tagName: string, className?: string, text?: string): HTMLElement {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name: keyof typeof ICONS): Element {
  const holder = element('span');
  holder.innerHTML = `<svg class="ds-icon ds-icon--sm" viewBox="0 0 24 24" stroke-width="1.75" aria-hidden="true">${ICONS[name]}</svg>`;
  return holder.firstElementChild!;
}

/** Text with the matching words highlighted, built without ever parsing HTML. */
function highlighted(text: string, marks: [number, number][]): HTMLElement {
  const holder = element('span', 'docs-hit-text');
  let at = 0;
  for (const [start, end] of marks) {
    holder.append(text.slice(at, start), element('mark', undefined, text.slice(start, end)));
    at = end;
  }
  holder.append(text.slice(at));
  return holder;
}

const address = (hit: Hit) =>
  `${config.basePath.replace(/\/$/, '')}${hit.route}${hit.anchor ? `#${hit.anchor}` : ''}`;

/**
 * The language of a hit, from its address: another language's pages start with its id,
 * and everything else is in the default language. A server search cannot filter its
 * partitions by language, so its answers are filtered here.
 */
function hitLanguage(route: string): string | undefined {
  const first = route.split('/')[1] ?? '';
  const other = languages.find((l) => l.id === first && l.id !== defaultLanguage);
  return other?.id ?? defaultLanguage;
}

const base = config.basePath.replace(/\/$/, '');

/** What the sidebar already knows about a page: the sections above it and its method. */
function inSidebar(href: string): { trail: string[]; method: Element | null } {
  const link = document.querySelector(`#sidebar a[href="${CSS.escape(href)}"]`);
  const trail: string[] = [];
  for (let node = link?.parentElement; node && node.id !== 'sidebar'; node = node.parentElement) {
    const label = node.matches('.dx-nav-group')
      ? node.querySelector(':scope > .dx-nav-title')
      : node.matches('.dx-nav-folder')
        ? node.querySelector(':scope > summary span')
        : null;
    if (label?.textContent) trail.unshift(label.textContent);
  }
  return { trail, method: link?.querySelector('.dx-method') ?? null };
}

function option(href: string, iconName: keyof typeof ICONS, body: HTMLElement, title: string): HTMLElement {
  const link = element('a', 'ds-cmd-item') as HTMLAnchorElement;
  link.href = href;
  link.setAttribute('role', 'option');
  link.dataset.title = title;
  link.append(icon(iconName), body);
  return link;
}

/** A row that does something instead of opening a page. */
function action(iconName: keyof typeof ICONS, label: string, run: () => void): HTMLElement {
  const row = option('#', iconName, element('span', 'docs-hit-title', label), label);
  row.addEventListener('click', (event) => {
    event.preventDefault();
    run();
  });
  row.dataset.action = '';
  return row;
}

/** Hands the question to the reader assistant, when the site has one. */
function askRow(query: string): HTMLElement[] {
  const panel = document.getElementById('ask');
  const question = panel?.querySelector<HTMLInputElement>('#ask-input');
  const form = panel?.querySelector('form');
  if (!config.askUrl || !(panel instanceof HTMLDialogElement) || !question || !form) return [];
  return [
    action('ask', `Ask AI about “${query}”`, () => {
      dialog.close();
      if (!panel.open) panel.showModal();
      question.value = query;
      form.requestSubmit();
    }),
  ];
}

/** The first few pages of the sidebar, for someone who has not typed anything useful yet. */
function startingPoints(): HTMLElement[] {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('#sidebar .dx-nav-group a.dx-nav-link')];
  const pages = links
    .filter((link) => !link.closest('.dx-mobile-links'))
    .slice(0, 5)
    .map((link) => {
      const title = link.querySelector('span:not(.dx-method)')?.textContent ?? link.textContent ?? '';
      return option(link.getAttribute('href')!, 'page', element('span', undefined, title), title);
    });
  return pages.length ? [element('div', 'ds-cmd-group', 'Jump to'), ...pages] : [];
}

function show(nodes: HTMLElement[], first = 0): void {
  list.replaceChildren(...nodes);
  options().forEach((item, i) => {
    item.id = `search-option-${i}`;
  });
  select(first);
}

const options = () => [...list.querySelectorAll<HTMLAnchorElement>('[role="option"]')];

function select(index: number): void {
  const items = options();
  selected = items.length ? (index + items.length) % items.length : 0;
  for (const [i, item] of items.entries()) item.setAttribute('aria-selected', String(i === selected));
  const current = items[selected];
  if (!current) {
    input.removeAttribute('aria-activedescendant');
    return;
  }
  input.setAttribute('aria-activedescendant', current.id);
  current.scrollIntoView({ block: 'nearest' });
}

function message(title: string, detail: string): HTMLElement {
  const box = element('div', 'docs-search-empty');
  box.setAttribute('role', 'presentation');
  status.textContent = `${title}. ${detail}`;
  box.append(element('b', undefined, title), element('div', 'ds-muted t-small', detail));
  return box;
}

function recent(): Recent[] {
  try {
    return (JSON.parse(recall(RECENT_KEY) ?? '[]') as Recent[]).filter((r) => r.href?.startsWith('/'));
  } catch {
    return [];
  }
}

function showRecent(): void {
  const items = recent().map((r) => option(r.href, 'recent', element('span', undefined, r.title), r.title));
  const nodes = [
    ...(items.length ? [element('div', 'ds-cmd-group', 'Recent'), ...items] : []),
    ...startingPoints(),
  ];
  show(
    nodes.length ? nodes : [message('Type to search', 'Titles, headings, text and code are all searched.')],
  );
}

function showNothing(query: string): void {
  const everywhere =
    config.versions.length > 1 && version !== 'all'
      ? [
          action('versions', 'Search all versions', () => {
            version = 'all';
            input.focus();
            void run();
          }),
        ]
      : [];
  show([
    message(`No results for “${query}”`, 'Try fewer or different words.'),
    ...askRow(query),
    ...everywhere,
    ...startingPoints(),
  ]);
}

function showHits(query: string, all: Hit[]): void {
  const hits = language === 'all' ? all : all.filter((hit) => hitLanguage(hit.route) === language);
  if (!hits.length) {
    showNothing(query);
    return;
  }
  // Sections of one page are listed together, in the order the best one ranked.
  const pages = new Map<string, Hit[]>();
  for (const hit of hits) pages.set(hit.route, [...(pages.get(hit.route) ?? []), hit]);

  const ask = askRow(query);
  const nodes: HTMLElement[] = [...ask];
  for (const group of pages.values()) {
    const first = group[0]!;
    const { trail, method } = inSidebar(first.route === '/' ? base || '/' : base + first.route);
    const label = config.versions.find((v) => v.id === first.version)?.label ?? first.version;
    const path = [...trail, first.title].join(' › ');
    const heading = element(
      'div',
      'ds-cmd-group docs-hit-path',
      first.version === config.version ? path : `${path} · ${label}`,
    );
    if (method) heading.prepend(method.cloneNode(true));
    nodes.push(heading);
    for (const hit of group.slice(0, 4)) {
      const body = element('span', 'docs-hit');
      body.append(element('span', 'docs-hit-title', hit.heading || hit.title));
      if (hit.snippet) body.append(highlighted(hit.snippet, hit.marks));
      const title = hit.heading ? `${hit.title}: ${hit.heading}` : hit.title;
      nodes.push(option(address(hit), hit.anchor ? 'section' : 'page', body, title));
    }
  }
  status.textContent = hits.length === 1 ? '1 result' : `${hits.length} results`;
  // Enter opens the best page, not the assistant.
  show(nodes, ask.length);
}

function showFilters(tags: string[]): void {
  const chip = (label: string, pressed: boolean, choose: () => void) => {
    const button = element('button', 'ds-btn ds-btn--secondary ds-btn--sm', label) as HTMLButtonElement;
    button.type = 'button';
    button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', () => {
      choose();
      input.focus();
      void run();
    });
    return button;
  };
  const chips: HTMLElement[] = [];
  if (config.versions.length > 1) {
    const current = config.versions.find((v) => v.id === config.version)?.label ?? config.version;
    chips.push(
      chip(current, version !== 'all', () => {
        version = config.version;
      }),
      chip('All versions', version === 'all', () => {
        version = 'all';
      }),
    );
  }
  if (languages.length > 1) {
    const current = languages.find((l) => l.id === settings.language) ?? languages[0]!;
    chips.push(
      chip(current.label, language !== 'all', () => {
        language = current.id;
      }),
      chip('All languages', language === 'all', () => {
        language = 'all';
      }),
    );
  }
  if (chips.length && tags.length) chips.push(element('span', 'docs-search-divider'));
  for (const name of tags) {
    chips.push(
      chip(name, tag === name, () => {
        tag = tag === name ? '' : name;
      }),
    );
  }
  filters.replaceChildren(...chips);
  filters.hidden = chips.length === 0;
}

async function run(): Promise<void> {
  const query = input.value.trim();
  const mine = ++asked;
  try {
    const answer = await ask(input.value);
    // A slower, older question must not overwrite a newer one.
    if (mine !== asked) return;
    showFilters(answer.tags);
    if (query) showHits(query, answer.hits);
    else showRecent();
  } catch {
    if (mine === asked) show([message('Search is not available', 'Check your connection and try again.')]);
  }
}

// ---- keys and clicks ----------------------------------------------------------------

input.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => void run(), config.searchOnServer ? 150 : 60);
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    options()[selected]?.click();
  }
});

list.addEventListener('mousemove', (event) => {
  const item = (event.target as Element).closest<HTMLAnchorElement>('[role="option"]');
  const index = item ? options().indexOf(item) : -1;
  if (index >= 0 && index !== selected) select(index);
});

list.addEventListener('click', (event) => {
  const item = (event.target as Element).closest<HTMLAnchorElement>('[role="option"]');
  if (!item || 'action' in item.dataset) return;
  const entry = { href: item.getAttribute('href')!, title: item.dataset.title! };
  remember(RECENT_KEY, JSON.stringify([entry, ...recent().filter((r) => r.href !== entry.href)].slice(0, 5)));
  dialog.close();
});

void run();
