/**
 * Turns one Markdown or MDX file into the document tree. Nothing in the file is ever
 * executed: this is "data mode" (architecture/04-content-architecture.md §3).
 * The parser (Sätteri) is used only in this file, so it can be replaced.
 */
import { type Diagnostic, type FrontMatter, type Node, plainText, type Root } from '@mdxnew/content-model';
import { markdownToMdast, mdxToMdast } from 'satteri';
import { readFrontMatter } from './frontmatter.ts';
import { convertElement, type JsxAttribute, type Reporter } from './jsx.ts';
import { isBlank, readLiteral } from './literal.ts';
import { createSlugger } from './slug.ts';

export { createSlugger, slugify } from './slug.ts';

export interface ParseOptions {
  /** Path shown in error messages. */
  file: string;
  format: 'md' | 'mdx';
  /** Names of the components found in the repository's components/ folder. */
  customComponents?: readonly string[];
  /** Read `$…$` and `$$…$$` as formulas. */
  math?: boolean;
}

export interface ParsedPage {
  frontMatter: FrontMatter;
  /** From front matter, else the first heading; null when the page has neither. */
  title: string | null;
  tree: Root;
  diagnostics: Diagnostic[];
}

/** The subset of the parser's output that is read here. */
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  position?: { start: { line: number } };
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  spread?: boolean;
  checked?: boolean | null;
  align?: (string | null)[];
  url?: string;
  title?: string | null;
  alt?: string | null;
  lang?: string | null;
  meta?: string | null;
  identifier?: string;
  name?: string | null;
  attributes?: JsxAttribute[];
}

const HEADING_ID = /\s*\{#([\p{L}\p{N}_.-]+)\}\s*$/u;

export function parsePage(source: string, options: ParseOptions): ParsedPage {
  const { file, format } = options;
  const diagnostics: Diagnostic[] = [];
  const front = readFrontMatter(source, file);
  diagnostics.push(...front.diagnostics);

  let parsed: MdNode;
  try {
    const text = format === 'mdx' ? escapeHeadingIds(source) : source;
    const settings = { features: { math: options.math ?? false } };
    const parse = format === 'mdx' ? mdxToMdast : markdownToMdast;
    parsed = parse(text, settings) as unknown as MdNode;
  } catch (error) {
    diagnostics.push(syntaxError(error as Error, source, file));
    return {
      frontMatter: front.data,
      title: front.data.title ?? null,
      tree: { type: 'root', children: [] },
      diagnostics,
    };
  }

  const context: Reporter = {
    file,
    customComponents: new Set(options.customComponents),
    report: (d) => diagnostics.push({ ...d, file }),
  };
  const children = convertAll(parsed.children ?? [], context, definitionsIn(parsed));

  // A heading at the very top is the page title; the layout prints it, so drop it here.
  let title = front.data.title ?? null;
  const [first] = children;
  if (first?.type === 'heading' && first.depth === 1) {
    title ??= plainText(first).trim() || null;
    children.shift();
  }

  const tree: Root = { type: 'root', children };
  assignHeadingIds(tree);
  return { frontMatter: front.data, title, tree, diagnostics };
}

/** MDX reads `{#my-id}` as code, so it is escaped to stay ordinary text until it is picked up. */
function escapeHeadingIds(source: string): string {
  let fence: string | null = null;
  return source
    .split('\n')
    .map((line) => {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker.startsWith(fence)) fence = null;
        return line;
      }
      if (fence || !/^#{1,6}\s/.test(line)) return line;
      return line.replace(/(?<!\\)\{(#[\p{L}\p{N}_.-]+\}\s*)$/u, '\\{$1');
    })
    .join('\n');
}

function assignHeadingIds(tree: Root): void {
  const slug = createSlugger();
  const visit = (node: Node) => {
    if (node.type === 'heading') {
      const last = node.children.at(-1);
      let custom: string | undefined;
      if (last?.type === 'text') {
        const match = HEADING_ID.exec(last.value);
        if (match) {
          custom = match[1];
          last.value = last.value.slice(0, match.index);
        }
      }
      node.id = slug(plainText(node), custom);
    } else if ('children' in node) node.children.forEach(visit);
  };
  visit(tree);
}

function syntaxError(error: Error, source: string, file: string): Diagnostic {
  const match = /^(\d+):(\d+):\s*([\s\S]*?)(?:\s*\([\w-]+:[\w-]+\))?$/.exec(error.message);
  const line = match ? Number(match[1]) : undefined;
  const text = line ? (source.split('\n')[line - 1] ?? '') : '';
  let hint = 'Write a literal < or { as \\< or \\{.';
  if (text.includes('<!--')) hint = 'In .mdx files write comments as {/* like this */}.';
  else if (/<(br|hr|img|input)\b[^>]*[^/]>/.test(text))
    hint = 'In .mdx files every tag must be closed: <br />.';
  return { severity: 'error', code: 'syntax', file, line, message: match?.[3] ?? error.message, hint };
}

type Definitions = Map<string, { url: string; title: string | null }>;

/** Collects `[name]: address` lines so links that use them can be filled in. */
function definitionsIn(node: MdNode, found: Definitions = new Map()): Definitions {
  if (node.type === 'definition' && node.identifier && !found.has(node.identifier))
    found.set(node.identifier, { url: node.url ?? '', title: node.title ?? null });
  for (const child of node.children ?? []) definitionsIn(child, found);
  return found;
}

function convertAll(nodes: MdNode[], context: Reporter, definitions: Definitions): Node[] {
  return nodes.flatMap((node) => convert(node, context, definitions));
}

function convert(node: MdNode, context: Reporter, definitions: Definitions): Node[] {
  const line = node.position?.start.line;
  const children = () => convertAll(node.children ?? [], context, definitions);

  switch (node.type) {
    case 'yaml':
    case 'toml':
    case 'definition':
      return [];
    case 'paragraph':
    case 'emphasis':
    case 'strong':
    case 'delete':
    case 'tableRow':
    case 'tableCell':
      return [{ type: node.type, children: children(), line }];
    case 'blockquote':
      return [admonition(children(), line)];
    case 'heading':
      return [{ type: 'heading', depth: node.depth ?? 1, id: '', children: children(), line }];
    case 'list':
      return [
        {
          type: 'list',
          ordered: Boolean(node.ordered),
          start: node.start ?? null,
          spread: Boolean(node.spread),
          children: children(),
          line,
        },
      ];
    case 'listItem':
      return [
        {
          type: 'listItem',
          checked: node.checked ?? null,
          spread: Boolean(node.spread),
          children: children(),
          line,
        },
      ];
    case 'table':
      return [{ type: 'table', align: node.align ?? [], children: children(), line }];
    case 'link':
      return [{ type: 'link', url: node.url ?? '', title: node.title ?? null, children: children(), line }];
    case 'linkReference': {
      const target = definitions.get(node.identifier ?? '');
      return target ? [{ type: 'link', ...target, children: children(), line }] : children();
    }
    case 'image':
      return [{ type: 'image', url: node.url ?? '', alt: node.alt ?? '', title: node.title ?? null, line }];
    case 'imageReference': {
      const target = definitions.get(node.identifier ?? '');
      return target ? [{ type: 'image', ...target, alt: node.alt ?? '', line }] : [];
    }
    case 'text':
    case 'inlineCode':
    case 'math':
    case 'inlineMath':
    case 'html':
      return [{ type: node.type, value: node.value ?? '', line }];
    case 'code':
      return [
        { type: 'code', lang: node.lang ?? null, meta: node.meta ?? null, value: node.value ?? '', line },
      ];
    case 'thematicBreak':
    case 'break':
      return [{ type: node.type, line }];
    case 'footnoteReference':
      return [{ type: 'footnoteReference', identifier: node.identifier ?? '', line }];
    case 'footnoteDefinition':
      return [{ type: 'footnoteDefinition', identifier: node.identifier ?? '', children: children(), line }];
    case 'mdxJsxFlowElement':
    case 'mdxJsxTextElement': {
      const element = {
        name: node.name ?? null,
        attributes: node.attributes ?? [],
        line,
        inline: node.type === 'mdxJsxTextElement',
      };
      const converted = convertElement(element, children(), context);
      return converted.map((n) => (n.type === 'component' && n.name === 'Image' ? asImage(n) : n));
    }
    case 'mdxFlowExpression':
    case 'mdxTextExpression': {
      const code = node.value ?? '';
      if (isBlank(code)) return [];
      const literal = readLiteral(code);
      if (literal.ok && (typeof literal.value === 'string' || typeof literal.value === 'number'))
        return [{ type: 'text', value: String(literal.value), line }];
      context.report({
        severity: 'error',
        code: 'code-in-page',
        line,
        message: `{${code.slice(0, 40)}} is JavaScript, which pages do not run.`,
        hint: 'To show a brace as text, write \\{.',
      });
      return [];
    }
    case 'mdxjsEsm':
      context.report({
        severity: 'error',
        code: 'code-in-page',
        line,
        message: 'import and export lines are not run in pages.',
        hint: 'Built-in components and your components/ folder are available without importing them.',
      });
      return [];
    default:
      return children();
  }
}

function asImage(node: Extract<Node, { type: 'component' }>): Node {
  const { src, dark, alt, title } = node.props;
  return {
    type: 'image',
    url: String(src ?? ''),
    alt: String(alt ?? ''),
    title: typeof title === 'string' ? title : null,
    darkUrl: typeof dark === 'string' ? dark : undefined,
    line: node.line,
  };
}

const ADMONITIONS: Record<string, string> = {
  NOTE: 'note',
  TIP: 'tip',
  IMPORTANT: 'important',
  WARNING: 'warning',
  CAUTION: 'danger',
};

/** GitHub writes callouts as a quote that starts with [!NOTE]. */
function admonition(children: Node[], line: number | undefined): Node {
  const quote: Node = { type: 'blockquote', children, line };
  const [paragraph, ...rest] = children;
  if (paragraph?.type !== 'paragraph') return quote;
  const [text, ...inline] = paragraph.children;
  if (text?.type !== 'text') return quote;
  const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(\r?\n|$)/.exec(text.value);
  if (!match) return quote;

  const remainder = text.value.slice(match[0].length);
  const head: Node[] = remainder ? [{ ...text, value: remainder }, ...inline] : inline;
  if (head[0]?.type === 'break') head.shift();
  const body = head.length > 0 ? [{ ...paragraph, children: head }, ...rest] : rest;
  return {
    type: 'component',
    name: 'Callout',
    props: { type: ADMONITIONS[match[1]!]! },
    children: body,
    inline: false,
    line,
  };
}
