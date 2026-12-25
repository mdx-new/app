/** Draws the document tree as HTML: ordinary Markdown here, components in components.ts. */
import { type ComponentNode, type Node, plainText, type Root, walk } from '@mdxnew/content-model';
import { codeBlock, loadLanguages } from './code.ts';
import { renderComponent } from './components.ts';
import { attributes, escapeHtml, safeUrl } from './escape.ts';
import { formula } from './math.ts';
import { RawHtml } from './raw-html.ts';

export interface ImageInfo {
  width: number;
  height: number;
  /** Smaller or more efficient copies, best format first. */
  sources: { type: string; srcset: string }[];
}

export interface RenderOptions {
  image?(url: string): ImageInfo | undefined;
  /** Draws a component from the repository. Undefined when repository code is not run. */
  custom?(name: string, props: Record<string, unknown>, childrenHtml: string): string | undefined;
}

export interface Heading {
  depth: number;
  id: string;
  text: string;
}

export interface RenderedBody {
  html: string;
  /** Headings for "On this page"; those hidden inside tabs or accordions are left out. */
  headings: Heading[];
  mermaid: boolean;
  /** Class names written by the author, so utility CSS can be generated for them. */
  classes: Set<string>;
}

export interface Footnote {
  number: number;
  html: string;
  /** The note as running text, when it is simple enough to sit in the margin. */
  inline: Node[][] | null;
  placed: boolean;
  /** True when the note must also appear in the list at the end of the page. */
  listed: boolean;
}

export interface Context {
  options: RenderOptions;
  raw: RawHtml;
  headings: Heading[];
  mermaid: boolean;
  classes: Set<string>;
  highlight: (code: string, lang: string) => string[];
  footnotes: Map<string, Footnote>;
  /** How many numbered notes the page has so far. */
  notes: number;
  /** Greater than zero where a note cannot sit in the margin, such as a table or heading. */
  flat: number;
  /** Greater than zero inside content the reader has to open. */
  hidden: number;
  nextId(): string;
  render(nodes: Node[]): string;
}

/** A page with request or response examples starts with this, and is laid out in two columns. */
export const API_LAYOUT = '<div class="dx-api">';

const isExample = (node: Node) =>
  node.type === 'component' && (node.name === 'RequestExample' || node.name === 'ResponseExample');

export async function renderBody(tree: Root, options: RenderOptions = {}): Promise<RenderedBody> {
  const languages = new Set<string>();
  walk(tree, (node) => {
    if (node.type === 'code' && node.lang) languages.add(node.lang);
  });

  let ids = 0;
  const context: Context = {
    options,
    raw: new RawHtml(),
    headings: [],
    mermaid: false,
    classes: new Set(),
    highlight: await loadLanguages(languages),
    footnotes: new Map(),
    notes: 0,
    flat: 0,
    hidden: 0,
    nextId: () => `d${++ids}`,
    render: (nodes) => nodes.map((node) => renderNode(node, context)).join(''),
  };

  walk(tree, (node) => {
    if (node.type !== 'footnoteDefinition') return;
    const simple = node.children.every((child) => child.type === 'paragraph');
    context.flat++;
    context.footnotes.set(node.identifier, {
      number: 0,
      html: context.render(node.children),
      inline: simple ? node.children.map((child) => ('children' in child ? child.children : [])) : null,
      placed: false,
      listed: false,
    });
    context.flat--;
  });

  // With examples, the page has three parts: what comes before the first heading, the
  // examples, and the rest. On a phone they read in that order; on a wide screen the
  // examples move into their own column.
  const examples = tree.children.filter(isExample);
  const written = tree.children.filter((node) => !isExample(node));
  const firstHeading = written.findIndex((node) => node.type === 'heading');
  const split = examples.length ? (firstHeading < 0 ? written.length : firstHeading) : 0;
  const draw = (nodes: Node[]) => context.raw.scope(() => context.render(nodes));
  const intro = draw(written.slice(0, split));
  let html = draw(written.slice(split));

  const used = [...context.footnotes]
    .filter(([, note]) => note.listed)
    .sort(([, a], [, b]) => a.number - b.number);
  if (used.length) {
    html += `<section class="docs-footnotes" aria-label="Footnotes"><ol>${used
      .map(
        ([id, note]) =>
          `<li id="fn-${escapeHtml(id)}" value="${note.number}">${note.html}<a href="#fnref-${escapeHtml(id)}" aria-label="Back to text">↩</a></li>`,
      )
      .join('')}</ol></section>`;
  }

  if (examples.length) {
    html =
      `${API_LAYOUT}<div class="dx-api-intro ds-prose">${intro}</div>` +
      `<div class="dx-examples">${draw(examples)}</div><div class="dx-api-main ds-prose">${html}</div></div>`;
  }

  return { html, headings: context.headings, mermaid: context.mermaid, classes: context.classes };
}

/**
 * A numbered note. On a wide screen it sits in the margin beside its line; on a narrow one
 * the number opens it in place.
 */
export function sidenote(id: string, number: number, html: string, referenceId: string): string {
  return (
    `<sup class="dx-note-mark"><button type="button" class="dx-note-ref" id="${referenceId}" aria-expanded="false" aria-controls="${id}" aria-label="Note ${number}">${number}</button></sup>` +
    `<span class="dx-note" id="${id}" role="note"><span class="dx-note-num" aria-hidden="true">${number}</span>${html}</span>`
  );
}

function renderNode(node: Node, context: Context): string {
  switch (node.type) {
    case 'root':
      return context.render(node.children);
    case 'text':
      return escapeHtml(node.value);
    case 'paragraph':
      return `<p>${context.render(node.children)}</p>`;
    case 'emphasis':
      return `<em>${context.render(node.children)}</em>`;
    case 'strong':
      return `<strong>${context.render(node.children)}</strong>`;
    case 'delete':
      return `<del>${context.render(node.children)}</del>`;
    case 'inlineCode':
      return `<code>${escapeHtml(node.value)}</code>`;
    case 'math':
    case 'inlineMath':
      return formula(node.value, node.type === 'math');
    case 'break':
      return '<br>';
    case 'thematicBreak':
      return '<hr>';
    case 'blockquote':
      return `<blockquote>${context.render(node.children)}</blockquote>`;
    case 'heading': {
      // The page title is the only first-level heading.
      const depth = Math.min(Math.max(node.depth, 2), 6);
      const text = plainText(node);
      if (context.hidden === 0) context.headings.push({ depth, id: node.id, text });
      const anchor = `<a class="anchor" href="#${escapeHtml(node.id)}" aria-label="Link to ${escapeHtml(text)}">§</a>`;
      context.flat++;
      const title = context.render(node.children);
      context.flat--;
      return `<h${depth} id="${escapeHtml(node.id)}">${title}${anchor}</h${depth}>`;
    }
    case 'link':
      return `<a${attributes({ href: safeUrl(node.url), title: node.title })}>${context.render(node.children)}</a>`;
    case 'image':
      return image(node, context);
    case 'code': {
      if (node.lang === 'mermaid') {
        context.mermaid = true;
        // Wide diagrams scroll sideways, so the area has to be reachable with the keyboard.
        return `<div class="docs-mermaid" data-mermaid role="group" aria-label="Diagram" tabindex="0"><pre>${escapeHtml(node.value)}</pre></div>`;
      }
      return codeBlock(node, context.highlight);
    }
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul';
      const items = node.children.map((item) => {
        if (item.type !== 'listItem') return context.render([item]);
        // In a compact list the text sits directly in the item, without paragraph spacing.
        const content = node.spread
          ? context.render(item.children)
          : item.children
              .map((child) => context.render(child.type === 'paragraph' ? child.children : [child]))
              .join('');
        if (item.checked === null) return `<li>${content}</li>`;
        const box = `<input type="checkbox" disabled${item.checked ? ' checked' : ''} aria-label="${item.checked ? 'Done' : 'Not done'}">`;
        return `<li class="docs-task">${box}<div>${content}</div></li>`;
      });
      const start = node.ordered && node.start !== null && node.start !== 1 ? ` start="${node.start}"` : '';
      return `<${tag}${start}>${items.join('')}</${tag}>`;
    }
    case 'table': {
      const row = (cells: Node, tag: 'th' | 'td') =>
        `<tr>${('children' in cells ? cells.children : [])
          .map((cell, i) => {
            const align = node.align[i];
            return `<${tag}${align ? ` class="align-${align}"` : ''}>${context.render('children' in cell ? cell.children : [])}</${tag}>`;
          })
          .join('')}</tr>`;
      const [head, ...body] = node.children;
      context.flat++;
      const table = `${head ? `<thead>${row(head, 'th')}</thead>` : ''}<tbody>${body.map((r) => row(r, 'td')).join('')}</tbody>`;
      context.flat--;
      return `<div class="ds-table-wrap" tabindex="0" role="group" aria-label="Table"><table class="ds-table">${table}</table></div>`;
    }
    case 'html':
      return context.raw.clean(node.value);
    case 'footnoteDefinition':
      return '';
    case 'footnoteReference': {
      const note = context.footnotes.get(node.identifier);
      if (!note) return '';
      note.number ||= ++context.notes;
      const id = escapeHtml(node.identifier);
      if (note.inline && !context.flat) {
        // A second mention of the same note simply points at it.
        if (note.placed)
          return `<sup class="dx-note-mark"><a class="dx-note-ref" href="#note-${id}">${note.number}</a></sup>`;
        note.placed = true;
        context.flat++;
        const text = note.inline
          .map((part) => context.render(part))
          .join('<span class="dx-note-gap"></span>');
        context.flat--;
        return sidenote(`note-${id}`, note.number, text, `fnref-${id}`);
      }
      note.listed = true;
      return `<sup><a href="#fn-${id}" id="fnref-${id}">${note.number}</a></sup>`;
    }
    case 'component':
      return renderComponent(node as ComponentNode, context);
    default:
      return '';
  }
}

export function image(node: Extract<Node, { type: 'image' }>, context: Context): string {
  const one = (url: string, className?: string) => {
    const info = context.options.image?.(url);
    const img = `<img${attributes({
      src: safeUrl(url),
      alt: node.alt,
      title: node.title,
      width: info?.width,
      height: info?.height,
      loading: 'lazy',
      decoding: 'async',
      class: info?.sources.length ? undefined : className,
      'data-zoom': true,
    })}>`;
    if (!info?.sources.length) return img;
    const sources = info.sources
      .map(
        (s) =>
          `<source type="${s.type}" srcset="${escapeHtml(s.srcset)}" sizes="(max-width: 760px) 100vw, 704px">`,
      )
      .join('');
    return `<picture${attributes({ class: className })}>${sources}${img}</picture>`;
  };
  return node.darkUrl
    ? one(node.url, 'docs-only-light') + one(node.darkUrl, 'docs-only-dark')
    : one(node.url);
}
