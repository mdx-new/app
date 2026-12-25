/**
 * Writes a page back as plain Markdown, for `<page>.md`, llms.txt, "Copy page" and AI
 * agents. Components become ordinary headings, lists and quotes, so the result never
 * contains tags an agent would have to understand.
 */
import { type ComponentNode, type Node, plainText, type Root } from '@mdxnew/content-model';
import type { BlockContent, Root as MdRoot, PhrasingContent } from 'mdast';
import { gfmToMarkdown } from 'mdast-util-gfm';
import { toMarkdown as write } from 'mdast-util-to-markdown';

export function toMarkdown(tree: Root, title?: string): string {
  const children = blocks(tree.children);
  if (title) children.unshift({ type: 'heading', depth: 1, children: [{ type: 'text', value: title }] });
  const root: MdRoot = { type: 'root', children };
  return write(root, {
    extensions: [gfmToMarkdown({ tablePipeAlign: false })],
    bullet: '-',
    fences: true,
    rule: '-',
    listItemIndent: 'one',
  });
}

const PHRASING = new Set([
  'text',
  'emphasis',
  'strong',
  'delete',
  'inlineCode',
  'inlineMath',
  'link',
  'image',
  'break',
  'footnoteReference',
]);

const CALLOUT_MARKERS: Record<string, string> = {
  note: 'NOTE',
  tip: 'TIP',
  important: 'IMPORTANT',
  warning: 'WARNING',
  danger: 'CAUTION',
  success: 'TIP',
};

/** Converts nodes that appear between paragraphs; loose words are gathered into one. */
function blocks(nodes: Node[]): BlockContent[] {
  const out: BlockContent[] = [];
  let loose: PhrasingContent[] = [];
  const flush = () => {
    if (loose.some((n) => n.type !== 'text' || n.value.trim()))
      out.push({ type: 'paragraph', children: loose });
    loose = [];
  };
  for (const node of nodes) {
    const isInline = PHRASING.has(node.type) || (node.type === 'component' && node.inline);
    if (isInline) loose.push(...inline(node));
    else {
      flush();
      out.push(...block(node));
    }
  }
  flush();
  return out;
}

const bold = (text: string): BlockContent => ({
  type: 'paragraph',
  children: [{ type: 'strong', children: [{ type: 'text', value: text }] }],
});

const text = (value: string): PhrasingContent => ({ type: 'text', value });

function block(node: Node): BlockContent[] {
  switch (node.type) {
    case 'paragraph':
      return [{ type: 'paragraph', children: node.children.flatMap(inline) }];
    case 'heading':
      return [{ type: 'heading', depth: node.depth as 1, children: node.children.flatMap(inline) }];
    case 'blockquote':
      return [{ type: 'blockquote', children: blocks(node.children) }];
    case 'code':
      return [{ type: 'code', lang: node.lang, meta: node.meta, value: node.value }];
    case 'math':
      // Written as it is, here and below: escaping would change the formula.
      return [{ type: 'html', value: `$$\n${node.value}\n$$` }];
    case 'thematicBreak':
      return [{ type: 'thematicBreak' }];
    case 'list':
      return [
        {
          type: 'list',
          ordered: node.ordered,
          start: node.start,
          spread: node.spread,
          children: node.children.map((item) => ({
            type: 'listItem',
            checked: item.type === 'listItem' ? item.checked : null,
            spread: item.type === 'listItem' && item.spread,
            children: blocks('children' in item ? item.children : []),
          })),
        },
      ];
    case 'table':
      return [
        {
          type: 'table',
          align: node.align as ('left' | 'right' | 'center' | null)[],
          children: node.children.map((row) => ({
            type: 'tableRow',
            children: ('children' in row ? row.children : []).map((cell) => ({
              type: 'tableCell',
              children: 'children' in cell ? cell.children.flatMap(inline) : [],
            })),
          })),
        },
      ];
    case 'footnoteDefinition': {
      // The type library files footnotes separately, but they are written like any block.
      const note = {
        type: 'footnoteDefinition',
        identifier: node.identifier,
        children: blocks(node.children),
      };
      return [note as unknown as BlockContent];
    }
    case 'html': {
      const words = stripTags(node.value);
      return words ? [{ type: 'paragraph', children: [text(words)] }] : [];
    }
    case 'component':
      return component(node);
    default:
      return blocks('children' in node ? node.children : []);
  }
}

function component(node: ComponentNode): BlockContent[] {
  const { name, props, children } = node;
  const str = (key: string) => (typeof props[key] === 'string' ? (props[key] as string) : '');
  const parts = children.filter((c): c is ComponentNode => c.type === 'component');

  switch (name) {
    case 'Callout': {
      const marker: BlockContent = {
        type: 'paragraph',
        children: [{ type: 'html', value: `[!${CALLOUT_MARKERS[str('type')] ?? 'NOTE'}]` }],
      };
      const heading = str('title') ? [bold(str('title'))] : [];
      return [{ type: 'blockquote', children: [marker, ...heading, ...blocks(children)] }];
    }
    case 'Steps':
      return [
        {
          type: 'list',
          ordered: true,
          spread: true,
          children: parts.map((step) => ({
            type: 'listItem',
            spread: true,
            children: [bold(String(step.props.title ?? '')), ...blocks(step.children)],
          })),
        },
      ];
    case 'Tab':
    case 'Accordion':
      return [bold(str('title')), ...blocks(children)];
    case 'CodeGroup':
      return blocks(children);
    case 'Card': {
      const label: PhrasingContent = { type: 'strong', children: [text(str('title'))] };
      const head: PhrasingContent = str('href')
        ? { type: 'link', url: str('href'), children: [label] }
        : label;
      return [{ type: 'paragraph', children: [head] }, ...blocks(children)];
    }
    case 'ParamField':
    case 'ResponseField': {
      const place = ['query', 'path', 'body', 'header'].find((key) => str(key));
      const field = str('name') || (place ? str(place) : '');
      const notes = [
        str('type'),
        place ?? '',
        props.required ? 'required' : '',
        str('default') ? `default: ${str('default')}` : '',
        props.deprecated ? 'deprecated' : '',
      ].filter(Boolean);
      const head: PhrasingContent[] = [{ type: 'inlineCode', value: field }];
      if (notes.length) head.push(text(` (${notes.join(', ')})`));
      return [{ type: 'paragraph', children: head }, ...blocks(children)];
    }
    case 'RequestExample':
      return [bold('Example request'), ...blocks(children)];
    case 'ResponseExample':
      return [bold('Example response'), ...blocks(children)];
    case 'Sidenote':
      return [{ type: 'blockquote', children: blocks(children) }];
    case 'Frame':
      return [...blocks(children), ...(str('caption') ? [paragraph(str('caption'))] : [])];
    case 'img':
      return [{ type: 'paragraph', children: inline(node) }];
    case 'br':
    case 'hr':
      return [];
    default:
      // Containers (Tabs, Cards, Columns, HTML elements…) are just their content.
      // A component from the repository cannot be run here, so it is named instead.
      if (/^[A-Z]/.test(name) && children.length === 0 && !['Version', 'Audience'].includes(name))
        return [paragraph(`(Interactive component: ${name})`)];
      return blocks(children);
  }
}

const paragraph = (value: string): BlockContent => ({ type: 'paragraph', children: [text(value)] });

function inline(node: Node): PhrasingContent[] {
  const nested = () => ('children' in node ? node.children.flatMap(inline) : []);
  switch (node.type) {
    case 'text':
      return [text(node.value)];
    case 'inlineCode':
      return [{ type: 'inlineCode', value: node.value }];
    case 'inlineMath':
      return [{ type: 'html', value: `$${node.value}$` }];
    case 'emphasis':
    case 'strong':
    case 'delete':
      return [{ type: node.type, children: nested() }];
    case 'break':
      return [{ type: 'break' }];
    case 'link':
      return [{ type: 'link', url: node.url, title: node.title, children: nested() }];
    case 'image':
      return [{ type: 'image', url: node.url, alt: node.alt, title: node.title }];
    case 'footnoteReference':
      return [{ type: 'footnoteReference', identifier: node.identifier }];
    case 'html': {
      const words = stripTags(node.value);
      return words ? [text(words)] : [];
    }
    case 'component': {
      const { name, props } = node;
      if (name === 'Tooltip') return [...nested(), text(` (${String(props.tip ?? '')})`)];
      if (name === 'Sidenote') return [text(' (Note: '), ...nested(), text(')')];
      if (name === 'Icon') return props.label ? [text(String(props.label))] : [];
      if (name === 'br') return [{ type: 'break' }];
      if (name === 'a' && typeof props.href === 'string')
        return [{ type: 'link', url: props.href, children: nested() }];
      if (name === 'img')
        return [{ type: 'image', url: String(props.src ?? ''), alt: String(props.alt ?? '') }];
      if (name === 'code') return [{ type: 'inlineCode', value: plainText(node) }];
      return nested();
    }
    default:
      return nested();
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}
