/**
 * Cuts a page into sections: the text under one heading. Search results (and later the
 * assistant and agent tools) point at a section, not just at a page.
 */
import { type Node, plainText, type Root } from '@mdxnew/content-model';
import type { Requirement } from './format.ts';

export interface Section {
  anchor: string;
  heading: string;
  /** Extra audiences needed, from <Audience> blocks around this text. */
  requires: Requirement;
  text: string;
  code: string;
}

/** Component settings that a reader sees as text. */
const VISIBLE_PROPS = ['title', 'name', 'path', 'query', 'body', 'header', 'label', 'method'];

/** Blocks whose words are read as one piece. */
const WHOLE = new Set(
  'paragraph table image text inlineCode math inlineMath link strong emphasis'.split(' '),
);

/** A diagram's source is not something to read: only the words shown in it are kept. */
const diagramLabels = (source: string) =>
  [
    ...source.matchAll(
      /\[\(?([^\][()]+)\)?\]|\(\(?([^()]+)\)?\)|\{([^{}]+)\}|\|([^|\n]+)\||:[ \t]*([^\n]+)$/gm,
    ),
  ]
    .map((match) => match.slice(1).find(Boolean)!.replaceAll('"', '').trim())
    .join(' · ');

export function sectionsOf(tree: Root): Section[] {
  const found = new Map<string, Section>();

  interface Context {
    requires: Requirement;
    anchor: string;
    heading: string;
  }

  const section = ({ requires, anchor, heading }: Context): Section => {
    const key = JSON.stringify([requires, anchor]);
    let value = found.get(key);
    if (!value) {
      value = { anchor, heading, requires, text: '', code: '' };
      found.set(key, value);
    }
    return value;
  };
  const add = (context: Context, text: string) => {
    if (!text.trim()) return;
    const target = section(context);
    target.text += target.text ? ` ${text.trim()}` : text.trim();
  };

  const visit = (node: Node, context: Context): void => {
    if (node.type === 'heading') {
      context.anchor = node.id;
      context.heading = plainText(node);
      section(context);
      return;
    }
    if (node.type === 'html') {
      // Raw HTML is shown to the reader, so its words should be found too. Tags and
      // attributes are dropped, and scripts are skipped: they are not text anyone reads.
      const shown = node.value
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&[a-z]+;/gi, ' ');
      add(context, shown);
      return;
    }
    if (node.type === 'code') {
      const target = section(context);
      target.code += `${node.lang === 'mermaid' ? diagramLabels(node.value) : node.value}\n`;
      return;
    }
    if (node.type === 'component' && node.name === 'Audience') {
      // Headings inside the block must not carry over to the text after it, which
      // people outside the audience also read.
      const only = [...new Set((node.props.only as string[] | undefined) ?? [])].sort();
      const inner: Context = { ...context, requires: [...context.requires, only] };
      for (const child of node.children) visit(child, inner);
      return;
    }
    if (node.type === 'component') {
      for (const prop of VISIBLE_PROPS) {
        const value = node.props[prop];
        if (typeof value === 'string') add(context, value);
      }
    }
    if (WHOLE.has(node.type)) add(context, plainText(node));
    else if ('children' in node) {
      for (const child of node.children) visit(child, context);
    }
  };

  const top: Context = { requires: [], anchor: '', heading: '' };
  // The page itself is always findable by its title, even with nothing above the first heading.
  section(top);
  for (const child of tree.children) visit(child, top);
  return [...found.values()];
}
