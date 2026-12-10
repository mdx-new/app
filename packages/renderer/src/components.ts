/** How each built-in component looks on the web. */
import { type ComponentNode, type Node, plainText, SAFE_HTML_TAGS } from '@mdxnew/content-model';
import { codeBlock, parseCodeMeta } from './code.ts';
import { attributes, escapeHtml, safeUrl } from './escape.ts';
import { type Context, sidenote } from './html.ts';
import { iconSvg } from './icons.ts';
import { tagAttributes, VOID_TAGS } from './raw-html.ts';
import { slugForId } from './text.ts';

const CALLOUTS: Record<string, { label: string; icon: string; modifier: string }> = {
  note: { label: 'Note', icon: 'info', modifier: '' },
  tip: { label: 'Tip', icon: 'check-circle', modifier: 'ds-callout--tip' },
  important: { label: 'Important', icon: 'info', modifier: 'ds-callout--info' },
  warning: { label: 'Warning', icon: 'alert', modifier: 'ds-callout--warning' },
  danger: { label: 'Caution', icon: 'x-circle', modifier: 'ds-callout--danger' },
  success: { label: 'Done', icon: 'check-circle', modifier: 'ds-callout--tip' },
};

export function renderComponent(node: ComponentNode, context: Context): string {
  const { name, props, children } = node;
  const str = (key: string) => (typeof props[key] === 'string' ? (props[key] as string) : '');
  const inner = (nodes: Node[] = children) => context.raw.scope(() => context.render(nodes));
  const hidden = (nodes: Node[]) => {
    context.hidden++;
    const html = inner(nodes);
    context.hidden--;
    return html;
  };
  const icon = (key = 'icon') => (str(key) ? iconSvg(str(key)) : '');
  if (str('class')) for (const word of str('class').split(/\s+/)) context.classes.add(word);

  switch (name) {
    case 'Callout': {
      const kind = CALLOUTS[str('type') || 'note'] ?? CALLOUTS.note!;
      return (
        `<div class="ds-callout ${kind.modifier}" role="note">${iconSvg(str('icon') || kind.icon)}` +
        `<div><p class="docs-callout-title">${escapeHtml(str('title') || kind.label)}</p>${inner()}</div></div>`
      );
    }
    case 'Tabs': {
      const tabs = children.filter((c): c is ComponentNode => c.type === 'component' && c.name === 'Tab');
      const before = children.filter((c) => !(c.type === 'component' && c.name === 'Tab'));
      return (
        inner(before) +
        tabList(
          context,
          str('sync'),
          tabs.map((tab) => ({ title: String(tab.props.title ?? ''), html: hidden(tab.children) })),
          'docs-tabs',
        )
      );
    }
    case 'CodeGroup': {
      const blocks = children.filter((c) => c.type === 'code');
      return tabList(
        context,
        str('sync'),
        blocks.map((block, i) => ({
          title: parseCodeMeta(block.meta ?? '').title || block.lang || `Example ${i + 1}`,
          html: codeBlock({ ...block, untitled: true }, context.highlight),
        })),
        'docs-tabs docs-codegroup',
      );
    }
    case 'RequestExample':
    case 'ResponseExample': {
      const request = name === 'RequestExample';
      const blocks = children.filter((c) => c.type === 'code');
      const rest = children.filter((c) => c.type !== 'code');
      const tryMethod = request ? str('method') : '';
      const tryUrl = request ? str('url') : '';
      const trySpec =
        tryMethod && tryUrl
          ? JSON.stringify({
              method: tryMethod.toUpperCase(),
              url: tryUrl,
              ...(props.auth ? { auth: true } : {}),
              ...(str('body') ? { body: str('body') } : {}),
            })
          : '';
      const playground = trySpec
        ? `<details class="dx-try" data-api-try="${escapeHtml(trySpec)}">` +
          `<summary class="dx-try-toggle">${iconSvg('terminal', { class: 'ds-icon--sm' })}<span>Try it</span><code class="dx-try-url">${escapeHtml(tryMethod.toUpperCase())} ${escapeHtml(tryUrl)}</code></summary>` +
          `<div class="dx-try-body"><p class="ds-muted t-small">Enable JavaScript to send live requests from the browser.</p></div></details>`
        : '';
      return (
        `<section class="dx-example" data-example="${request ? 'request' : 'response'}">` +
        `<p class="dx-example-title">${request ? 'Request' : 'Response'}</p>${inner(rest)}` +
        tabList(
          context,
          // The reader's language follows them from page to page; a status code does not.
          request ? 'api-language' : '',
          blocks.map((block, i) => ({
            title: parseCodeMeta(block.meta ?? '').title || block.lang || `Example ${i + 1}`,
            html: codeBlock({ ...block, untitled: true }, context.highlight),
          })),
          'docs-tabs docs-codegroup',
          { remember: request },
        ) +
        playground +
        '</section>'
      );
    }
    case 'Tab':
      return `<div class="docs-tab"><p class="docs-tab-title">${escapeHtml(str('title'))}</p>${inner()}</div>`;
    case 'Steps':
      return `<ol class="docs-steps">${inner()}</ol>`;
    case 'Step':
      return `<li><div><p class="docs-step-title">${escapeHtml(str('title'))}</p>${inner()}</div></li>`;
    case 'Cards':
    case 'Columns':
      return `<div class="docs-grid" data-cols="${clamp(props.cols, 2)}">${inner()}</div>`;
    case 'Column':
      return `<div>${inner()}</div>`;
    case 'Card': {
      const href = str('href');
      const tag = href ? 'a' : 'div';
      return (
        `<${tag}${attributes({ class: href ? 'docs-card docs-card--link' : 'docs-card', href: href ? safeUrl(href) : null })}>` +
        `${icon()}<p class="docs-card-title">${escapeHtml(str('title'))}</p><div class="docs-card-body">${inner()}</div></${tag}>`
      );
    }
    case 'Hero': {
      const image = str('image');
      return (
        `<section class="docs-hero${str('align') === 'center' ? ' docs-hero--center' : ''}">` +
        '<div class="docs-hero-text">' +
        `<p class="docs-hero-title">${escapeHtml(str('title'))}</p>` +
        (str('tagline') ? `<p class="docs-hero-tagline">${escapeHtml(str('tagline'))}</p>` : '') +
        `<div class="docs-hero-actions">${inner()}</div>` +
        '</div>' +
        (image ? `<img class="docs-hero-image" src="${safeUrl(image)}" alt="">` : '') +
        '</section>'
      );
    }
    case 'Button': {
      const variant = str('variant') === 'secondary' ? 'ds-btn--secondary' : 'ds-btn--primary';
      return `<a class="ds-btn ${variant} docs-button" href="${safeUrl(str('href'))}">${icon()}${inner()}</a>`;
    }
    case 'AccordionGroup':
      return `<div class="docs-accordions">${inner()}</div>`;
    case 'Accordion':
      return (
        `<details class="docs-accordion"${props.open ? ' open' : ''}><summary>${iconSvg('chevron-right', { class: 'docs-chevron' })}` +
        `${icon()}<span>${escapeHtml(str('title'))}</span></summary><div class="docs-accordion-body">${hidden(children)}</div></details>`
      );
    case 'Badge': {
      const variant = str('variant');
      const modifier = variant && variant !== 'neutral' ? ` ds-badge--${escapeHtml(variant)}` : '';
      return `<span class="ds-badge${modifier}">${icon()}${inner()}</span>`;
    }
    case 'FileTree':
      return `<div class="docs-filetree">${fileTree(children)}</div>`;
    case 'ParamField':
    case 'ResponseField':
      return field(node, inner());
    case 'Tooltip': {
      const id = context.nextId();
      return (
        `<span class="docs-tooltip" tabindex="0" aria-describedby="${id}">${inner()}` +
        `<span role="tooltip" id="${id}">${escapeHtml(str('tip'))}</span></span>`
      );
    }
    case 'Icon':
      return iconSvg(str('name'), {
        label: str('label') || undefined,
        size: typeof props.size === 'number' ? props.size : undefined,
      });
    case 'Frame':
      return `<figure class="docs-frame">${inner()}${
        str('caption') ? `<figcaption>${escapeHtml(str('caption'))}</figcaption>` : ''
      }</figure>`;
    case 'Sidenote': {
      // Inside a sentence it is numbered; on its own line it sits beside the next paragraph.
      if (!node.inline) return `<div class="dx-note dx-note--block is-open" role="note">${inner()}</div>`;
      const id = context.nextId();
      context.flat++;
      const text = inner();
      context.flat--;
      return sidenote(id, ++context.notes, text, `${id}-ref`);
    }
    case 'Version':
    case 'Audience':
      return inner();
  }

  if (SAFE_HTML_TAGS.has(name)) {
    const open = `<${name}${tagAttributes(name, props as Record<string, string>)}>`;
    return VOID_TAGS.has(name) ? open : `${open}${inner()}</${name}>`;
  }

  const custom = context.options.custom?.(name, props, inner());
  return (
    custom ??
    `<div class="docs-placeholder">The <code>${escapeHtml(name)}</code> component is not run in this build.</div>`
  );
}

const clamp = (value: unknown, fallback: number) => Math.min(Math.max(Number(value) || fallback, 1), 4);

function tabList(
  context: Context,
  sync: string,
  tabs: { title: string; html: string }[],
  className: string,
  { remember = true } = {},
): string {
  if (tabs.length === 0) return '';
  const id = context.nextId();
  // Groups offering the same choices stay in step across the site.
  const key = remember ? sync || tabs.map((t) => t.title).join('|') : id;
  const buttons = tabs.map(
    (tab, i) =>
      `<button type="button" class="ds-tab" role="tab" id="${id}-t${i}" aria-controls="${id}-p${i}" ` +
      `aria-selected="${i === 0}"${i === 0 ? '' : ' tabindex="-1"'}>${escapeHtml(tab.title)}</button>`,
  );
  const panels = tabs.map(
    (tab, i) =>
      `<div class="docs-tabpanel" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}"` +
      `${i === 0 ? '' : ' hidden'}><p class="docs-tab-title">${escapeHtml(tab.title)}</p>${tab.html}</div>`,
  );
  return (
    `<div class="${className}" data-tabs="${escapeHtml(key)}"${remember ? '' : ' data-tabs-local'}>` +
    `<div class="ds-tabs" role="tablist">${buttons.join('')}</div>${panels.join('')}</div>`
  );
}

function fileTree(nodes: Node[]): string {
  return nodes
    .map((node) => {
      if (node.type !== 'list') return '';
      const items = node.children.map((item) => {
        const parts = 'children' in item ? item.children : [];
        const label = parts.filter((p) => p.type !== 'list');
        const nested = parts.filter((p) => p.type === 'list');
        const name = label.map(plainText).join('').trim();
        const isFolder = name.endsWith('/') || nested.length > 0;
        return `<li>${iconSvg(isFolder ? 'folder' : 'file')}<span>${escapeHtml(name)}</span>${fileTree(nested)}</li>`;
      });
      return `<ul>${items.join('')}</ul>`;
    })
    .join('');
}

function field(node: ComponentNode, body: string): string {
  const { props } = node;
  const str = (key: string) => (typeof props[key] === 'string' ? (props[key] as string) : '');
  const place = ['query', 'path', 'body', 'header'].find((key) => str(key));
  const name = str('name') || (place ? str(place) : '');
  const note = (label: string, className: string) => `<span class="${className}">${label}</span>`;
  return (
    `<div class="docs-field" id="field-${escapeHtml(slugForId(name))}"><p class="docs-field-head">` +
    `<code>${escapeHtml(name)}</code>` +
    (str('type') ? `<span class="docs-field-type">${escapeHtml(str('type'))}</span>` : '') +
    (place ? note(`in ${place}`, 'docs-field-in') : '') +
    (props.required ? note('required', 'docs-field-required') : '') +
    (props.deprecated ? note('deprecated', 'docs-field-deprecated') : '') +
    (str('default')
      ? `<span class="docs-field-type">default <code>${escapeHtml(str('default'))}</code></span>`
      : '') +
    `</p><div class="docs-field-body">${body}</div></div>`
  );
}
