/** Behaviour around the page: theme, mobile menu, menus, dialogs, page actions. */
import { applyReading, readingChoices } from './reading.ts';
import { all, config, copy, loadScript, recall, remember, toast } from './shared.ts';

export function setUpShell(): void {
  const root = document.documentElement;
  const drawer = (open: boolean) => {
    document.body.dataset.drawer = open ? 'open' : 'closed';
    for (const button of all('[data-drawer-toggle]')) button.setAttribute('aria-expanded', String(open));
    // While the menu is open, the page behind it cannot be reached by keyboard or screen reader.
    for (const behind of all('.dx-main, .dx-toc, .dx-footer')) behind.inert = open;
    if (open) document.querySelector<HTMLElement>('.dx-side a, .dx-side summary')?.focus();
    else {
      // Closing must not leave the keyboard nowhere.
      const at = document.activeElement;
      if (!at || at === document.body || at.closest('.dx-side'))
        document.querySelector<HTMLElement>('.dx-menu-btn')?.focus();
    }
  };

  // A phone turned sideways can become wide enough for the sidebar to be always there.
  matchMedia('(min-width: 1024px)').addEventListener('change', (screen) => {
    if (screen.matches) drawer(false);
  });

  document.addEventListener('click', (event) => {
    const target = event.target as Element;

    // Menus close when something else is clicked.
    for (const menu of all<HTMLDetailsElement>('details.dx-menu[open]'))
      if (!menu.contains(target) || target.closest('.ds-menu-item')) menu.open = false;

    if (target.closest('[data-theme-toggle]')) {
      const dark = getComputedStyle(root).colorScheme === 'dark';
      const next = dark ? 'light' : 'dark';
      smoothlyColour(() => {
        root.dataset.theme = next;
        remember('docs-theme', next);
        document.dispatchEvent(new CustomEvent('docs:theme'));
      });
    }

    if (target.closest('[data-drawer-toggle]')) drawer(document.body.dataset.drawer !== 'open');
    else if (target.closest('[data-drawer-close]')) drawer(false);

    const opener = target.closest<HTMLElement>('[data-dialog-open]');
    if (opener) openDialog(opener.dataset.dialogOpen!);
    const closer = target.closest('[data-dialog-close]');
    if (closer) closer.closest('dialog')?.close();
    // A click on the dark area around a dialog closes it.
    if (target instanceof HTMLDialogElement && target.classList.contains('ds-dialog')) target.close();

    if (target.closest('[data-copy-page]')) void copyPage();
    if (target.closest('[data-search-open]')) openSearch();

    const openIn = target.closest<HTMLElement>('[data-open-in]');
    if (openIn) {
      const address = new URL(config.markdownUrl, location.href).href;
      const prompt = encodeURIComponent(`Read ${address} and help me with it.`);
      const targets: Record<string, string> = {
        claude: `https://claude.ai/new?q=${prompt}`,
        chatgpt: `https://chatgpt.com/?q=${prompt}`,
        cursor: `https://cursor.com/link/prompt?text=${prompt}`,
      };
      const url = targets[openIn.dataset.openIn!];
      if (url) window.open(url, '_blank', 'noopener');
    }
  });

  document.addEventListener('change', (event) => {
    const choice = (event.target as Element).closest<HTMLInputElement>('.dx-settings input');
    if (!choice) return;
    remember(choice.name, choice.value);
    // "System" is a choice too: it must win over the site's own default.
    // A colour change eases; a text size or line spacing change is a layout change, so
    // it is applied at once.
    if (choice.name === 'docs-theme')
      smoothlyColour(() => {
        applyReading(readingChoices());
        document.dispatchEvent(new CustomEvent('docs:theme'));
      });
    else applyReading(readingChoices());
  });
  const chosen = readingChoices();
  for (const [name, value] of [
    ['docs-theme', chosen.theme],
    ['docs-text', chosen.text],
    ['docs-leading', chosen.leading],
  ]) {
    const input = document.querySelector<HTMLInputElement>(
      `.dx-settings input[name="${name}"][value="${value}"]`,
    );
    if (input) input.checked = true;
  }

  document.addEventListener('keydown', (event) => {
    const typing = (event.target as Element).closest('input, textarea, select, [contenteditable]');
    // [ and ] go to the previous and next page, like turning a leaf.
    if ((event.key === '[' || event.key === ']') && !typing && !event.metaKey && !event.ctrlKey) {
      if (document.querySelector('dialog[open]')) return;
      document
        .querySelector<HTMLAnchorElement>(`.dx-pager a[rel="${event.key === '[' ? 'prev' : 'next'}"]`)
        ?.click();
      return;
    }
    const shortcut = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
    if (shortcut || (event.key === '/' && !typing)) {
      if (!document.getElementById('search')) return;
      event.preventDefault();
      openSearch();
      return;
    }
    if (event.key !== 'Escape') return;
    if (document.body.dataset.drawer === 'open') drawer(false);
    for (const menu of all<HTMLDetailsElement>('details.dx-menu[open]')) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  });

  rememberSidebar();
  setUpInstallLinks();
  prefetchOnIntent();
}

/**
 * When a reader points at or tabs to a link to another page, it is fetched a moment early,
 * so opening it feels immediate. Not done for people saving data.
 */
function prefetchOnIntent(): void {
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const fetched = new Set([location.pathname]);
  const prefetch = (event: Event) => {
    const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if (!link || link.origin !== location.origin || link.hasAttribute('download')) return;
    // Files and the server's own addresses (such as sign out) are left alone.
    if (fetched.has(link.pathname) || /\.\w+$|\/_/.test(link.pathname)) return;
    fetched.add(link.pathname);
    const hint = document.createElement('link');
    hint.rel = 'prefetch';
    hint.href = link.pathname + link.search;
    document.head.append(hint);
  };
  document.addEventListener('pointerover', prefetch, { passive: true });
  document.addEventListener('focusin', prefetch);
}

let searchLoaded: Promise<void> | undefined;

/** The dialog opens at once; its script arrives a moment later and picks up what was typed. */
function openSearch(): void {
  openDialog('search');
  const input = document.querySelector<HTMLInputElement>('#search input');
  input?.focus();
  input?.select();
  if (searchLoaded) return;
  searchLoaded = loadScript(config.searchScript).catch(() => {
    searchLoaded = undefined;
    toast('Search could not load. Check your connection and try again.', 'danger');
  });
}

export function openDialog(id: string): void {
  const dialog = document.getElementById(id);
  if (dialog instanceof HTMLDialogElement && !dialog.open) dialog.showModal();
}

async function copyPage(): Promise<void> {
  const response = await fetch(config.markdownUrl);
  if (response.ok) await copy(await response.text(), 'Page copied as Markdown');
}

/** Keeps the sidebar where the reader left it, including which folders are open. */
function rememberSidebar(): void {
  const side = document.querySelector<HTMLElement>('.dx-side');
  if (!side) return;
  const key = `docs-side:${config.basePath}:${config.version}`;
  for (const folder of all<HTMLDetailsElement>('details[data-folder]', side)) {
    const saved = recall(`${key}:${folder.dataset.folder}`, 'session');
    // The folder holding the current page always opens.
    if (saved !== null)
      folder.open = saved === 'open' || Boolean(folder.querySelector('[aria-current="page"]'));
    folder.addEventListener('toggle', () =>
      remember(`${key}:${folder.dataset.folder}`, folder.open ? 'open' : 'closed', 'session'),
    );
  }
  const position = Number(recall(key, 'session'));
  if (position) side.scrollTop = position;
  const current = side.querySelector<HTMLElement>('[aria-current="page"]');
  if (current && !position) {
    const offset = current.getBoundingClientRect().top - side.getBoundingClientRect().top;
    if (offset > side.clientHeight - 60) side.scrollTop = offset - side.clientHeight / 2;
  }
  addEventListener('pagehide', () => remember(key, String(side.scrollTop), 'session'));
}

/** One-click set-up of the documentation MCP server in common tools. */
function setUpInstallLinks(): void {
  if (!config.mcpUrl) return;
  const url = new URL(config.mcpUrl, location.href).href;
  const name =
    config.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'docs';
  const links: Record<string, string> = {
    cursor: `cursor://anysphere.cursor-deeplink/mcp/install?name=${name}&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`,
    vscode: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name, type: 'http', url }))}`,
  };
  for (const element of all('[data-install]')) {
    const kind = element.dataset.install!;
    if (kind === 'claude') element.textContent = `claude mcp add --transport http ${name} ${url}`;
    else element.setAttribute('href', links[kind] ?? '#');
  }
}

/**
 * Runs a colour change at once, with the colours easing for the next moment instead of
 * jumping (the `is-theming` class in site.css). The change itself is never delayed: a
 * reader who clicks a link straight after changing the theme still gets the new one.
 * Nothing eases when the person asked for less motion.
 */
function smoothlyColour(change: () => void): void {
  const root = document.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return;
  }
  root.classList.add('is-theming');
  change();
  setTimeout(() => root.classList.remove('is-theming'), 300);
}
