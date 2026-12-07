/**
 * Reads a value written in braces, such as count={3} or items={["a", "b"]}, WITHOUT
 * running it. Only plain data is understood; anything that would need to execute
 * (a variable, a function call, a calculation) is refused.
 */
import type { Json } from '@mdxnew/content-model';
import { parseExpressionAt } from 'acorn';

export type Literal = { ok: true; value: Json } | { ok: false };

const NOT_LITERAL = Symbol('not a literal');

export function readLiteral(source: string): Literal {
  try {
    const node = parseExpressionAt(source, 0, { ecmaVersion: 'latest' });
    if (!isBlank(source.slice(node.end))) return { ok: false };
    return { ok: true, value: readValue(node as unknown as AstNode) };
  } catch {
    return { ok: false };
  }
}

/** True when the braces hold nothing but spaces and comments, which is how MDX comments are written. */
export function isBlank(source: string): boolean {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').trim() === '';
}

interface AstNode {
  type: string;
  value?: unknown;
  regex?: unknown;
  operator?: string;
  argument?: AstNode;
  elements?: (AstNode | null)[];
  properties?: { type: string; computed: boolean; key: AstNode & { name?: string }; value: AstNode }[];
  quasis?: { value: { cooked: string } }[];
  expressions?: AstNode[];
}

function readValue(node: AstNode): Json {
  switch (node.type) {
    case 'Literal': {
      const { value } = node;
      if (
        node.regex === undefined &&
        (value === null || ['string', 'number', 'boolean'].includes(typeof value))
      )
        return value as Json;
      break;
    }
    case 'TemplateLiteral':
      if (node.expressions?.length === 0) return node.quasis?.[0]?.value.cooked ?? '';
      break;
    case 'UnaryExpression': {
      const value = node.operator === '-' && node.argument ? readValue(node.argument) : null;
      if (typeof value === 'number') return -value;
      break;
    }
    case 'ArrayExpression':
      return (node.elements ?? []).map((element) => {
        if (!element || element.type === 'SpreadElement') throw NOT_LITERAL;
        return readValue(element);
      });
    case 'ObjectExpression': {
      const entries = (node.properties ?? []).map((property): [string, Json] => {
        if (property.type !== 'Property' || property.computed) throw NOT_LITERAL;
        const key = String(property.key.name ?? property.key.value);
        if (key === '__proto__') throw NOT_LITERAL;
        return [key, readValue(property.value)];
      });
      return Object.fromEntries(entries);
    }
  }
  throw NOT_LITERAL;
}
