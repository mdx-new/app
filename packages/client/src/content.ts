/** Behaviour of what is inside a page: tabs, code, headings, images, diagrams. */
import { all, config, copy, recall, remember } from './shared.ts';

function selectTab(group: HTMLElement, label: string): void {
  const tabs = all<HTMLButtonElement>(':scope > [role="tablist"] > [role="tab"]', group);
  const chosen = tabs.find((tab) => tab.textContent === label);
  if (!chosen) return;
  for (const tab of tabs) {
    const selected = tab === chosen;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
    if (panel) {
      panel.hidden = !selected;
      // A short fade on the panel that appears confirms the switch; the class is removed
      // first so choosing the same tab twice replays nothing and choosing another does.
      if (selected) {
        panel.classList.remove('is-shown');
        void panel.offsetWidth;
        panel.classList.add('is-shown');
      }
    }
  }
}

/** Choosing "pnpm" in one place chooses it everywhere, now and on later pages. */
function chooseTab(group: HTMLElement, label: string): void {
  const key = group.dataset.tabs ?? '';
  if (group.hasAttribute('data-tabs-local')) {
    selectTab(group, label);
    return;
  }
  for (const other of all('[data-tabs]')) if (other.dataset.tabs === key) selectTab(other, label);
  remember(`docs-tab:${key}`, label);
}

export function setUpContent(): void {
  for (const group of all('[data-tabs]')) {
    const saved = recall(`docs-tab:${group.dataset.tabs}`);
    if (saved) selectTab(group, saved);
  }

  // Pictures can be enlarged from the keyboard too, not only with a pointer.
  for (const image of all<HTMLImageElement>('img[data-zoom]')) {
    if (image.closest('a')) continue;
    image.tabIndex = 0;
    image.setAttribute('aria-haspopup', 'dialog');
    image.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      zoom(image);
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target as Element;

    const tab = target.closest<HTMLElement>('[role="tab"]');
    const group = tab?.closest<HTMLElement>('[data-tabs]');
    if (tab && group) {
      const before = tab.getBoundingClientRect().top;
      chooseTab(group, tab.textContent ?? '');
      // Other groups above may have changed height; keep the clicked tab where it was.
      window.scrollBy({ top: tab.getBoundingClientRect().top - before, behavior: 'instant' });
    }

    const copyButton = target.closest('[data-copy-code]');
    if (copyButton) {
      const lines = all('.ln:not([data-diff="-"])', copyButton.closest('.ds-code')!);
      // A terminal's "$" prompt is shown for the reader, not meant to be pasted.
      const text = lines.map((line) => {
        const prompt = line.querySelector('.prompt')?.textContent ?? '';
        return (line.textContent ?? '').slice(prompt.length);
      });
      void copy(text.join('\n'), 'Code copied');
    }

    const expand = target.closest<HTMLButtonElement>('[data-expand-code]');
    if (expand) {
      const block = expand.closest('.ds-code')!;
      const open = block.classList.toggle('is-open');
      expand.setAttribute('aria-expanded', String(open));
      expand.dataset.label ??= expand.textContent ?? '';
      expand.textContent = open ? 'Show fewer lines' : expand.dataset.label;
      if (!open) block.scrollIntoView({ block: 'nearest' });
    }

    if (target.closest('[data-wrap-code]')) {
      const root = document.documentElement;
      const on = root.dataset.wrap !== 'on';
      if (on) root.dataset.wrap = 'on';
      else delete root.dataset.wrap;
      remember('docs-wrap', on ? 'on' : 'off');
      for (const button of all('[data-wrap-code]')) button.setAttribute('aria-pressed', String(on));
    }

    const anchor = target.closest<HTMLAnchorElement>('a.anchor');
    if (anchor) void copy(anchor.href, 'Link to this section copied');

    const image = target.closest<HTMLImageElement>('img[data-zoom]');
    if (image && !image.closest('a')) zoom(image);
  });

  // Arrow keys move between tabs, as people expect of a tab list.
  document.addEventListener('keydown', (event) => {
    const tab = (event.target as Element).closest?.<HTMLElement>('[role="tab"]');
    if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = all(':scope > [role="tab"]', tab.parentElement!);
    const at = tabs.indexOf(tab);
    const next =
      event.key === 'Home'
        ? tabs[0]
        : event.key === 'End'
          ? tabs.at(-1)
          : tabs[(at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    event.preventDefault();
    next?.focus();
    next?.click();
  });

  if (document.documentElement.dataset.wrap === 'on')
    for (const button of all('[data-wrap-code]')) button.setAttribute('aria-pressed', 'true');

  followHeadings();
  setUpNotes();
  drawDiagramsWhenNear();
}

function zoom(image: HTMLImageElement): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'docs-zoom';
  dialog.setAttribute('aria-label', image.alt || 'Image');
  const large = document.createElement('img');
  large.src = image.currentSrc || image.src;
  large.alt = image.alt;
  if (/\.svg($|\?)/.test(large.src)) dialog.dataset.vector = '';
  dialog.append(large);
  dialog.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * Keeps "On this page" in step with reading: every section on screen is marked, the one
 * being read is named, and on narrow screens its title shows in the bar.
 */
function followHeadings(): void {
  const links = all<HTMLAnchorElement>('.dx-toc-links a');
  if (!links.length) return;
  const sections = new Map<HTMLElement, HTMLAnchorElement[]>();
  for (const link of links) {
    const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (heading) sections.set(heading, [...(sections.get(heading) ?? []), link]);
  }
  const headings = [...sections.keys()];
  const label = document.querySelector<HTMLElement>('[data-toc-current]');
  onScroll(() => {
    const tops = headings.map((heading) => heading.getBoundingClientRect().top);
    const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
    let current = atEnd ? headings.length - 1 : 0;
    if (!atEnd) for (const [i, top] of tops.entries()) if (top <= 130) current = i;
    for (const [i, heading] of headings.entries()) {
      // A section runs from its heading to the next one.
      const visible = tops[i]! < window.innerHeight && (tops[i + 1] ?? Number.POSITIVE_INFINITY) > 90;
      for (const link of sections.get(heading)!) {
        link.toggleAttribute('data-visible', visible);
        if (i === current) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
    if (label) label.textContent = sections.get(headings[current]!)![0]!.textContent;
  });
  // Choosing a section closes the narrow-screen list, so the section is not covered by it.
  const list = document.querySelector<HTMLDetailsElement>('details.dx-toc-inline');
  list?.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) list.open = false;
  });
}

/** Runs now and after each scroll or resize, at most once per frame. */
function onScroll(update: () => void): void {
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  update();
}

/**
 * Sidenotes. With room, they sit in the margin: this stops two from overlapping and fades
 * "On this page" while a note is passing it. Without room, the number opens the note.
 */
function setUpNotes(): void {
  const notes = all<HTMLElement>('.dx-note');
  if (!notes.length) return;
  const margin = matchMedia('(min-width: 1280px)');
  const docs = Boolean(document.querySelector('.dx-grid--docs'));
  const inMargin = () => docs && margin.matches;
  const references = all<HTMLButtonElement>('button.dx-note-ref');

  const arrange = () => {
    // On a wide screen every note is already showing, so the numbers are not switches.
    for (const reference of references) {
      const note = document.getElementById(reference.getAttribute('aria-controls')!);
      if (inMargin()) reference.removeAttribute('aria-expanded');
      else reference.setAttribute('aria-expanded', String(note?.classList.contains('is-open')));
    }
    let free = 0;
    for (const note of notes) {
      note.style.marginTop = '';
      if (!inMargin() || !note.offsetParent) continue;
      const box = note.getBoundingClientRect();
      const top = box.top + scrollY;
      const push = Math.max(free - top, 0);
      if (push) note.style.marginTop = `${push}px`;
      free = top + push + box.height + 16;
    }
  };
  arrange();
  addEventListener('resize', arrange, { passive: true });
  // Fonts, pictures and opened sections move things, so places are worked out again.
  new ResizeObserver(arrange).observe(document.querySelector('.dx-article')!);

  document.addEventListener('click', (event) => {
    const reference = (event.target as Element).closest<HTMLElement>('button.dx-note-ref');
    if (!reference) return;
    const note = document.getElementById(reference.getAttribute('aria-controls')!)!;
    if (inMargin()) {
      note.classList.add('is-lit');
      setTimeout(() => note.classList.remove('is-lit'), 1600);
    } else {
      const open = note.classList.toggle('is-open');
      reference.setAttribute('aria-expanded', String(open));
    }
  });

  const toc = document.querySelector<HTMLElement>('.dx-toc');
  if (!toc) return;
  onScroll(() => {
    const area = toc.querySelector('.dx-toc-foot')?.getBoundingClientRect().bottom ?? 0;
    const passing =
      inMargin() &&
      notes.some((note) => {
        const box = note.getBoundingClientRect();
        return box.height > 0 && box.top < area && box.bottom > toc.getBoundingClientRect().top;
      });
    toc.classList.toggle('is-yielding', passing);
  });
}

/** The diagram library is large, so it is fetched only when a diagram comes near the screen. */
function drawDiagramsWhenNear(): void {
  const diagrams = all('[data-mermaid]');
  if (!diagrams.length || !config.mermaidUrl) return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void drawDiagrams();
    },
    { rootMargin: '300px' },
  );
  for (const diagram of diagrams) observer.observe(diagram);
}

interface Mermaid {
  initialize(options: object): void;
  render(id: string, source: string): Promise<{ svg: string }>;
}

/** A wide diagram scrolls sideways instead of shrinking until its labels cannot be read. */
function keepReadable(diagram: HTMLElement): void {
  const svg = diagram.querySelector('svg');
  const natural = svg?.viewBox.baseVal?.width;
  if (!svg || !natural) return;
  // Three quarters of full size keeps the 16px labels at 12px or more.
  svg.style.minWidth = `${Math.round(natural * 0.75)}px`;
}

async function drawDiagrams(): Promise<void> {
  const diagrams = all('[data-mermaid]');
  if (!diagrams.length || !config.mermaidUrl) return;
  const sources = diagrams.map((d) => d.textContent ?? '');
  let mermaid: Mermaid;
  try {
    mermaid = ((await import(config.mermaidUrl)) as { default: Mermaid }).default;
  } catch {
    return; // the written source stays visible
  }
  let run = 0;
  const draw = async () => {
    // Diagrams take their colours from the site's theme, so they match light, dark and brand.
    const styles = getComputedStyle(document.documentElement);
    const colour = (name: string) => styles.getPropertyValue(name).trim();
    // "dagre" is the classic layout. The default one is a further 500 KB; a diagram that
    // needs it can still ask for it in its own settings.
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: {
        darkMode: styles.colorScheme === 'dark',
        background: colour('--bg'),
        primaryColor: colour('--surface'),
        primaryTextColor: colour('--text'),
        primaryBorderColor: colour('--control-border'),
        secondaryColor: colour('--surface-sunken'),
        tertiaryColor: colour('--surface-sunken'),
        lineColor: colour('--text-3'),
      },
      fontFamily: 'inherit',
      layout: 'dagre',
    });
    run++;
    for (const [index, diagram] of diagrams.entries()) {
      try {
        const { svg } = await mermaid.render(`mermaid-${run}-${index}`, sources[index]!);
        diagram.innerHTML = svg;
        keepReadable(diagram);
      } catch {
        // A mistake in the diagram: leave its source on the page.
      }
    }
  };
  await draw();
  document.addEventListener('docs:theme', () => void draw());
}
