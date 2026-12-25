/**
 * Opens a page: turns its text into a document to edit, and remembers where in the text
 * every part came from.
 *
 * The rule throughout is "understand it completely, or protect it". A part is only made
 * editable when every character of it is accounted for. If anything is left over, that part
 * becomes a protected block holding its own source, and nothing is lost by not understanding.
 */
import { BUILT_IN_COMPONENTS, COMPONENT_ALIASES } from '@mdxnew/content-model/components';
import type { Node as PageNode, Schema } from '@tiptap/pm/model';
import type { Nodes, Paragraph, PhrasingContent, RootContent, Table } from 'mdast';
import { type PageFormat, PageSyntaxError, parseMarkdown, range, unmask } from './parse.ts';
import { ALERT_KINDS } from './schema.ts';
import { readOpeningTag } from './tags.ts';
import { assertCovers, dedent, readUnits, toContent, type Unit, Unmappable } from './units.ts';

/** Where a part of the document came from. */
export interface Place {
  from: number;
  to: number;
  /** What each further line inside this part starts with, such as `> ` or two spaces. */
  prefix: string;
  /** For a part that holds letters: where they begin and end, and each one's place. */
  text?: { from: number; to: number; units(): Unit[] };
}

/** A page as it was read, kept beside the document so that saving can copy from it. */
export interface Opened {
  source: string;
  format: PageFormat;
  doc: PageNode;
  places: Map<PageNode, Place>;
  /** Names used by links and footnotes, which decide what `[text][name]` means. */
  names: { links: string[]; notes: string[] };
}

/** Components whose contents are ordinary page content, so they can be edited in place. */
const CLOSED_COMPONENTS = new Set(['Badge', 'Tooltip', 'Icon', 'Image', 'Button', 'Sidenote']);

/** The component a tag stands for, or null when its contents must not be edited in place. */
export function editableComponent(name: string): string | null {
  const known = Object.hasOwn(COMPONENT_ALIASES, name) ? COMPONENT_ALIASES[name]!.name : name;
  return Object.hasOwn(BUILT_IN_COMPONENTS, known) && !CLOSED_COMPONENTS.has(known) ? known : null;
}

const ALERT = new RegExp(`^\\[!(${ALERT_KINDS.join('|')})\\][ \\t]*(\\r\\n|\\n|\\r|$)`);
const ITEM = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]+\[[ \txX]\](?=\s|$))?[ \t]*/;

/** A tag we do not know, alone on its line: a block of the page, not part of a sentence. */
const isUnknownComponent = (node: PhrasingContent) =>
  node.type === 'mdxJsxTextElement' && !CLOSED_COMPONENTS.has(node.name ?? '');

type Jsx = Extract<Nodes, { type: 'mdxJsxFlowElement' | 'mdxJsxTextElement' }>;

export function openPage(source: string, format: PageFormat, schema: Schema): Opened {
  const tree = parseMarkdown(source, format);
  const names = { links: [] as string[], notes: [] as string[] };
  const collect = (node: Nodes) => {
    if (node.type === 'definition') names.links.push(node.label ?? node.identifier);
    if (node.type === 'footnoteDefinition') names.notes.push(node.label ?? node.identifier);
    if ('children' in node) node.children.forEach(collect);
  };
  collect(tree);

  const reader = new Reader(source, schema);
  const blocks: PageNode[] = [];
  let at = 0;
  // Whatever the parser passed over in silence is kept, visibly, as a protected block.
  const keepBetween = (until: number) => {
    const text = source.slice(at, until);
    if (text.trim() === '') return;
    const from = at + text.search(/\S/);
    blocks.push(reader.protect(from, at + text.trimEnd().length, ''));
  };
  for (const node of tree.children) {
    const { from, to } = range(node);
    keepBetween(from);
    blocks.push(...reader.block(node, ''));
    at = Math.max(at, to);
  }
  keepBetween(source.length);
  const doc = schema.nodes.doc!.create(null, blocks.length > 0 ? blocks : [reader.empty()]);
  doc.check();
  return { source, format, doc, places: reader.places, names };
}

class Reader {
  readonly places = new Map<PageNode, Place>();

  private readonly source: string;
  private readonly schema: Schema;

  constructor(source: string, schema: Schema) {
    this.source = source;
    this.schema = schema;
  }

  /** An empty paragraph where the file has nothing, so that there is somewhere to type. */
  empty(): PageNode {
    return this.schema.nodes.paragraph!.create();
  }

  protect(from: number, to: number, prefix: string): PageNode {
    const node = this.schema.nodes.sourceBlock!.create({
      source: dedent(this.source.slice(from, to), prefix),
    });
    this.places.set(node, { from, to, prefix });
    return node;
  }

  /** Reads one block. It becomes several only for components written on consecutive lines. */
  block(node: RootContent, prefix: string): PageNode[] {
    try {
      const nodes = this.understand(node, prefix);
      if (nodes) {
        for (const made of nodes) made.check();
        return nodes;
      }
    } catch (error) {
      if (!(error instanceof Unmappable) && !(error instanceof RangeError)) throw error;
    }
    const { from, to } = range(node);
    return [this.protect(from, to, prefix)];
  }

  private understand(node: RootContent, prefix: string): PageNode[] | null {
    const { nodes } = this.schema;
    const { from, to } = range(node);
    const place = { from, to, prefix };
    switch (node.type) {
      case 'paragraph':
        return (
          this.componentsIn(node, prefix) ?? [this.textBlock('paragraph', {}, node, node.children, place)]
        );
      case 'heading':
        return [this.heading(node.depth, node, node.children, place)];
      case 'thematicBreak':
        return [this.remember(nodes.horizontalRule!.create(), place)];
      case 'code':
        return [this.code(node.value, place)];
      case 'blockquote':
        return [this.quote(node.children, place)];
      case 'list': {
        const items = node.children.map((item) => this.item(item, prefix));
        this.checkBetween(items, place, /^[\s>]*$/, /^$/, /^$/);
        const attrs = node.ordered
          ? { start: node.start ?? 1, spread: Boolean(node.spread) }
          : { spread: Boolean(node.spread) };
        const type = node.ordered ? nodes.orderedList! : nodes.bulletList!;
        return [this.remember(type.create(attrs, items), place)];
      }
      case 'table':
        return [this.table(node, place)];
      case 'mdxJsxFlowElement': {
        const made = this.component(node, prefix);
        return made && [made];
      }
      default:
        return null;
    }
  }

  private remember(node: PageNode, place: Place): PageNode {
    this.places.set(node, place);
    return node;
  }

  /**
   * Checks what lies around and between the parts of a container. Only spacing (and the
   * marks that nest a quote) may be there; anything else means something was missed.
   */
  private checkBetween(parts: PageNode[], place: Place, gap: RegExp, before: RegExp, after: RegExp): void {
    let at = place.from;
    parts.forEach((part, index) => {
      const next = this.places.get(part);
      if (!next) throw new Unmappable('no place');
      if (!(index === 0 ? before : gap).test(this.source.slice(at, next.from)))
        throw new Unmappable('between');
      at = next.to;
    });
    if (!after.test(this.source.slice(at, place.to))) throw new Unmappable('after');
  }

  /** What the lines under the one at `offset` start with, when they line up with it. */
  private prefixAt(offset: number): string {
    const line =
      Math.max(this.source.lastIndexOf('\n', offset - 1), this.source.lastIndexOf('\r', offset - 1)) + 1;
    return this.source.slice(line, offset).replace(/[^>\s]/g, ' ');
  }

  private textBlock(
    type: string,
    attrs: Record<string, unknown>,
    _node: Nodes,
    children: PhrasingContent[],
    place: Place,
  ): PageNode {
    const context = { source: this.source, schema: this.schema, prefix: place.prefix };
    const from = children[0] ? range(children[0]).from : place.to;
    const to = children.length > 0 ? range(children.at(-1)!).to : place.to;
    const units = readUnits(children, context);
    assertCovers(units, this.source, from, to);
    const made = this.schema.nodes[type]!.create(attrs, toContent(units, this.schema));
    // The units are worked out again when needed rather than kept: a long page has many.
    return this.remember(made, {
      ...place,
      ...(children.length > 0 && { text: { from, to, units: () => readUnits(children, context) } }),
    });
  }

  private heading(level: number, node: Nodes, children: PhrasingContent[], place: Place): PageNode {
    const made = this.textBlock('heading', { level }, node, children, place);
    const text = this.places.get(made)!.text;
    const last = children.at(-1);
    const id = last?.type === 'text' ? /\{#[\p{L}\p{N}_.-]+\}\s*$/u.exec(unmask(last.value)) : null;
    if (!text || !id) return made;
    // The id a heading was given is one protected piece, so typing cannot break it in half.
    const read = text.units;
    const count = id[0].trimEnd().length;
    const withId = () => {
      const units = read();
      const end = units.length - (id[0].length - count);
      const [first, final] = [units[end - count]!, units[end - 1]!];
      const atom = this.schema.nodes.inlineSource!.create({ source: id[0].trimEnd() });
      units.splice(end - count, count, {
        char: '',
        atom,
        wraps: first.wraps,
        from: first.from,
        to: final.to,
      });
      return units;
    };
    this.places.delete(made);
    const content = toContent(withId(), this.schema);
    return this.remember(this.schema.nodes.heading!.create({ level }, content), {
      ...place,
      text: { ...text, units: withId },
    });
  }

  private code(value: string, place: Place): PageNode {
    const lines = dedent(this.source.slice(place.from, place.to), place.prefix).split('\n');
    const open = /^(`{3,}|~{3,})[ \t]*(.*?)[ \t]*$/.exec(lines[0]!);
    const flat = unmask(value).replace(/\r\n|\r/g, '\n');
    const content = flat ? [this.schema.text(flat)] : [];
    // Code marked by indentation alone has no first line to hold a language.
    const info = open ? open[2]! : '';
    return this.remember(this.schema.nodes.codeBlock!.create({ info }, content), place);
  }

  private quote(children: RootContent[], place: Place): PageNode {
    const { nodes } = this.schema;
    const first = children[0];
    if (!first) throw new Unmappable('empty quote');
    const prefix = this.prefixAt(range(first).from);
    const alert =
      first.type === 'paragraph' ? ALERT.exec(this.source.slice(range(first).from, range(first).to)) : null;
    if (!alert) {
      const parts = children.flatMap((child) => this.block(child, prefix));
      this.checkBetween(parts, place, /^[\s>]*$/, /^>[\s>]*$/, /^[\s>]*$/);
      return this.remember(nodes.blockquote!.create(null, parts), place);
    }
    const parts = this.alertBody(first as Paragraph, alert[0], prefix);
    parts.push(...children.slice(1).flatMap((child) => this.block(child, prefix)));
    if (parts.length === 0) parts.push(this.empty());
    else this.checkBetween(parts, place, /^[\s>]*$/, /^>[ \t]*\[!\w+\][\s>]*$/, /^[\s>]*$/);
    return this.remember(nodes.alert!.create({ kind: alert[1] }, parts), place);
  }

  /** The words under `[!NOTE]`, which Markdown sees as one paragraph with the marker. */
  private alertBody(paragraph: Paragraph, marker: string, prefix: string): PageNode[] {
    const context = { source: this.source, schema: this.schema, prefix };
    const { from, to } = range(paragraph);
    const read = () =>
      readUnits(paragraph.children, context).filter((unit) => unit.from >= from + marker.length);
    const all = readUnits(paragraph.children, context);
    assertCovers(all, this.source, from, to);
    const units = read();
    if (units.length === 0) return [];
    // The line break after the marker belongs to the marker, along with the next line's `> `.
    const start = all[all.length - units.length - 1]!.to;
    if (units[0]!.wraps.length > 0 && units[0]!.from !== start) {
      // The text opens with formatting, so it begins at the formatting's own mark.
      const opened = units[0]!.wraps.map((wrap) => wrap.open).join('');
      if (this.source.slice(start, units[0]!.from) !== opened) throw new Unmappable('alert opening');
    } else if (units[0]!.from !== start) throw new Unmappable('alert start');
    const made = this.schema.nodes.paragraph!.create(null, toContent(units, this.schema));
    return [this.remember(made, { from: start, to, prefix, text: { from: start, to, units: read } })];
  }

  private item(node: Extract<Nodes, { type: 'listItem' }>, outer: string): PageNode {
    const { from, to } = range(node);
    const marker = ITEM.exec(this.source.slice(from, to))?.[0];
    if (marker === undefined) throw new Unmappable('item');
    const bullet = /^(?:[-*+]|\d{1,9}[.)])[ \t]*/.exec(marker)![0];
    const column = this.prefixAt(from);
    // More than four spaces after the marker is code, which counts from one space.
    const width =
      /[ \t]{5,}$/.test(bullet) || !/\s$/.test(bullet) ? bullet.trimEnd().length + 1 : bullet.length;
    const prefix = column + (bullet.includes('\t') ? '    ' : ' '.repeat(width));
    const parts = node.children.flatMap((child) => {
      const start = range(child).from;
      const own = this.source.slice(from, start).includes('\n') ? this.prefixAt(start) : prefix;
      return this.block(child, own);
    });
    const place = { from, to, prefix: outer };
    if (parts.length === 0) parts.push(this.empty());
    else this.checkBetween(parts, place, /^[\s>]*$/, new RegExp(`${ITEM.source}[\\s>]*$`), /^[\s>]*$/);
    return this.remember(this.schema.nodes.listItem!.create({ checked: node.checked ?? null }, parts), place);
  }

  private table(node: Table, place: Place): PageNode {
    const { nodes } = this.schema;
    const width = node.children[0]!.children.length;
    const rows = node.children.map((row, index) => {
      // Cells past the last column are dropped from the page, so they must not be hidden here.
      if (row.children.length > width) throw new Unmappable('extra cells');
      const type = index === 0 ? 'tableHeader' : 'tableCell';
      const align = (column: number) => ({ align: node.align?.[column] ?? null });
      const cells = row.children.map((cell, column) => {
        const at = { ...range(cell), prefix: '' };
        const made = this.textBlock(type, align(column), cell, cell.children, at);
        if (cell.children.length === 0) this.emptyCell(made, at);
        return made;
      });
      while (cells.length < width) cells.push(nodes[type]!.create(align(cells.length)));
      return this.remember(nodes.tableRow!.create(null, cells), { ...range(row), prefix: place.prefix });
    });
    return this.remember(nodes.table!.create(null, rows), place);
  }

  /** An empty cell still has a place to type: after its bar and one space. */
  private emptyCell(cell: PageNode, place: Place): void {
    const raw = this.source.slice(place.from, place.to);
    const inside = /^\|?[ \t]?/.exec(raw)![0].length;
    const at = place.from + Math.min(inside, raw.length);
    this.places.set(cell, { ...place, text: { from: at, to: at, units: () => [] } });
  }

  /** Components written inside a line of their own arrive as a paragraph; take them out of it. */
  private componentsIn(node: Paragraph, prefix: string): PageNode[] | null {
    const parts = node.children.filter((child) => !(child.type === 'text' && child.value.trim() === ''));
    const known = parts.every(
      (part) => part.type === 'mdxJsxTextElement' && editableComponent(part.name ?? ''),
    );
    if (parts.length > 0 && !known && parts.every(isUnknownComponent))
      throw new Unmappable('unknown component');
    if (parts.length === 0 || !known) return null;
    const made = parts.map((part) => this.component(part as Jsx, prefix));
    return made.every((part) => part !== null) ? made : null;
  }

  private component(node: Jsx, prefix: string): PageNode | null {
    if (!editableComponent(node.name ?? '')) return null;
    const { from, to } = range(node);
    const raw = this.source.slice(from, to);
    const tag = readOpeningTag(raw);
    if (!tag || tag.name !== node.name) return null;
    const place = { from, to, prefix };
    const attrs = { name: node.name, open: dedent(raw.slice(0, tag.end), prefix) };
    const create = (parts: PageNode[]) =>
      this.remember(this.schema.nodes.component!.create(attrs, parts), place);
    if (tag.selfClosing) return raw.length === tag.end ? create([this.empty()]) : null;

    const parts =
      node.type === 'mdxJsxFlowElement'
        ? node.children.flatMap((child) => {
            const start = range(child).from;
            const ownLine = /[\r\n][ \t>]*$/.test(this.source.slice(from, start));
            return this.block(child, ownLine ? this.prefixAt(start) : prefix);
          })
        : this.inlineBody(node.children as PhrasingContent[], prefix);
    const closing = new RegExp(`^[\\s>]*</\\s*${node.name}\\s*>$`);
    if (parts.length === 0) {
      return closing.test(raw.slice(tag.end)) ? create([this.empty()]) : null;
    }
    this.checkBetween(parts, { ...place, from: from + tag.end }, /^[\s>]*$/, /^[\s>]*$/, closing);
    return create(parts);
  }

  /** Text written on the same line as its component: `<Callout>Slow down.</Callout>`. */
  private inlineBody(children: PhrasingContent[], prefix: string): PageNode[] {
    if (children.length === 0) return [];
    const from = range(children[0]!).from;
    const to = range(children.at(-1)!).to;
    const paragraph = { type: 'paragraph', children } as Paragraph;
    const nested = this.componentsIn(paragraph, prefix);
    if (nested) return nested;
    if (this.source.slice(from, to).trim() === '') return [];
    return [this.textBlock('paragraph', {}, paragraph, children, { from, to, prefix })];
  }
}

/**
 * Reads a piece of source typed by the writer into blocks, as it would be read inside the
 * page it belongs to. Throws a PageSyntaxError when it has a mistake.
 */
export function readSnippet(
  text: string,
  page: Pick<Opened, 'format' | 'names'>,
  schema: Schema,
): PageNode[] {
  const own = text.trimEnd();
  const known = [
    ...page.names.links.map((name) => `[${name}]: x`),
    ...page.names.notes.map((name) => `[^${name}]: x`),
  ].join('\n\n');
  const opened = openPage(known ? `${own}\n\n${known}` : own, page.format, schema);
  const blocks: PageNode[] = [];
  opened.doc.forEach((node) => {
    const place = opened.places.get(node);
    if (!place || place.from < own.length) blocks.push(node);
  });
  if (blocks.length === 0) throw new PageSyntaxError('There is nothing here.', null);
  return blocks;
}
