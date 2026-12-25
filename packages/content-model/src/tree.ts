/**
 * The document tree: the one form every page takes after parsing. The website, the
 * Markdown copies, search, the assistant and MCP all read this and nothing else.
 * Plain data only — nothing in it can be executed.
 */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

interface Base {
  /** 1-based line in the source file, for error messages. */
  line?: number;
}

export interface Parent extends Base {
  children: Node[];
}

export type Node =
  | ({ type: 'root' } & Parent)
  | ({
      type: 'paragraph' | 'blockquote' | 'emphasis' | 'strong' | 'delete' | 'tableRow' | 'tableCell';
    } & Parent)
  | ({ type: 'heading'; depth: number; id: string } & Parent)
  | ({ type: 'list'; ordered: boolean; start: number | null; spread: boolean } & Parent)
  | ({ type: 'listItem'; checked: boolean | null; spread: boolean } & Parent)
  | ({ type: 'table'; align: (string | null)[] } & Parent)
  | ({ type: 'link'; url: string; title: string | null } & Parent)
  | ({ type: 'footnoteDefinition'; identifier: string } & Parent)
  | ({ type: 'component'; name: string; props: Record<string, Json>; inline: boolean } & Parent)
  | ({ type: 'image'; url: string; alt: string; title: string | null; darkUrl?: string } & Base)
  | ({ type: 'text' | 'inlineCode' | 'html' | 'math' | 'inlineMath'; value: string } & Base)
  | ({ type: 'code'; lang: string | null; meta: string | null; value: string } & Base)
  | ({ type: 'footnoteReference'; identifier: string } & Base)
  | ({ type: 'thematicBreak' | 'break' } & Base);

export type Root = Extract<Node, { type: 'root' }>;
export type ComponentNode = Extract<Node, { type: 'component' }>;
export type HeadingNode = Extract<Node, { type: 'heading' }>;

export function childrenOf(node: Node): Node[] {
  return 'children' in node ? node.children : [];
}

/** Visits every node, parents before children. Return false to skip a node's children. */
export function walk(
  node: Node,
  visit: (node: Node, parent: Node | null) => unknown,
  parent: Node | null = null,
): void {
  if (visit(node, parent) === false) return;
  for (const child of childrenOf(node)) walk(child, visit, node);
}

/** Returns a new tree with some nodes dropped or replaced. The input is not changed. */
export function transform(node: Node, change: (node: Node) => Node | Node[] | null): Node[] {
  const result = change(node);
  if (result === null) return [];
  const nodes = Array.isArray(result) ? result : [result];
  return nodes.map((n) =>
    'children' in n ? ({ ...n, children: n.children.flatMap((c) => transform(c, change)) } as Node) : n,
  );
}

/**
 * Resolves conditional blocks such as <Version> and <Audience>: each one named `name`
 * is replaced by its contents when `keep` says so, and removed otherwise.
 */
export function resolveBlocks(tree: Root, name: string, keep: (node: ComponentNode) => boolean): Root {
  const resolve = (nodes: Node[]): Node[] =>
    nodes.flatMap((node) => {
      if (node.type === 'component' && node.name === name) return keep(node) ? resolve(node.children) : [];
      return 'children' in node ? [{ ...node, children: resolve(node.children) } as Node] : [node];
    });
  return { ...tree, children: resolve(tree.children) };
}

/** The readable words inside a node, used for titles, search and reading time. */
export function plainText(node: Node): string {
  switch (node.type) {
    case 'text':
    case 'inlineCode':
    case 'math':
    case 'inlineMath':
    case 'code':
      return node.value;
    case 'image':
      return node.alt;
    case 'break':
      return ' ';
    case 'html':
    case 'thematicBreak':
    case 'footnoteReference':
      return '';
    default: {
      const inline = new Set(['paragraph', 'heading', 'link', 'strong', 'emphasis', 'delete', 'tableCell']);
      const joiner = inline.has(node.type) || (node.type === 'component' && node.inline) ? '' : ' ';
      const text = node.children.map(plainText).join(joiner);
      if (node.type !== 'component') return text;
      const title = typeof node.props.title === 'string' ? node.props.title : '';
      return [title, text].filter(Boolean).join(' ');
    }
  }
}
