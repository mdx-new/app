/** Describes data shapes ("schemas") in words, and makes example values for them. */
import type { Json, Spec } from './load.ts';

const MAX_DEPTH = 6;

/** Merges "allOf" parts into one shape. */
export function flatten(spec: Spec, schema: unknown, depth = 0): Json {
  const resolved = spec.deref(schema);
  const parts = resolved.allOf as unknown[] | undefined;
  if (!parts || depth > MAX_DEPTH) return resolved;
  const merged: Json = { ...resolved };
  delete merged.allOf;
  for (const part of parts) {
    const next = flatten(spec, part, depth + 1);
    merged.properties = { ...(merged.properties as Json), ...(next.properties as Json) };
    merged.required = [...((merged.required as string[]) ?? []), ...((next.required as string[]) ?? [])];
    merged.type ??= next.type;
    merged.description ??= next.description;
  }
  return merged;
}

/** A short label such as "string", "integer[]" or "Delivery or Error". */
export function typeName(spec: Spec, schema: unknown, depth = 0): string {
  if (!schema || depth > 3) return 'any';
  const named = refName(schema);
  const shape = flatten(spec, schema);
  const choices = (shape.oneOf ?? shape.anyOf) as unknown[] | undefined;
  if (choices) return choices.map((c) => typeName(spec, c, depth + 1)).join(' or ');
  const types = ([] as unknown[]).concat(shape.type ?? []).filter((t) => t !== 'null') as string[];
  const nullable = shape.nullable === true || ([] as unknown[]).concat(shape.type ?? []).includes('null');
  let name = types[0] ?? (shape.properties ? 'object' : 'any');
  if (name === 'array') name = `${typeName(spec, shape.items, depth + 1)}[]`;
  else if (name === 'object' && named) name = named;
  else if (shape.format) name = `${name} (${String(shape.format)})`;
  return nullable ? `${name} or null` : name;
}

function refName(schema: unknown): string | null {
  const ref = (schema as Json | undefined)?.$ref;
  return typeof ref === 'string' ? (ref.split('/').at(-1) ?? null) : null;
}

/** An example value, preferring what the description itself provides. */
export function example(spec: Spec, schema: unknown, seen = new Set<unknown>()): unknown {
  if (!schema) return null;
  const resolved = spec.deref(schema);
  if (seen.has(resolved) || seen.size > MAX_DEPTH) return {};
  const shape = flatten(spec, resolved);
  if (shape.example !== undefined) return shape.example;
  if (Array.isArray(shape.examples)) return shape.examples[0];
  if (shape.const !== undefined) return shape.const;
  if (shape.default !== undefined) return shape.default;
  if (Array.isArray(shape.enum)) return shape.enum[0];
  const choice = ((shape.oneOf ?? shape.anyOf) as unknown[] | undefined)?.[0];
  const within = new Set([...seen, resolved]);
  if (choice) return example(spec, choice, within);

  const type = ([] as unknown[]).concat(shape.type ?? []).find((t) => t !== 'null');
  if (shape.properties || type === 'object') {
    return Object.fromEntries(
      Object.entries((shape.properties as Json) ?? {})
        .filter(([, value]) => !spec.deref(value).writeOnly)
        .map(([key, value]) => [key, example(spec, value, within)]),
    );
  }
  switch (type) {
    case 'array':
      return [example(spec, shape.items, within)];
    case 'integer':
    case 'number':
      return (shape.minimum as number | undefined) ?? 1;
    case 'boolean':
      return true;
    case 'string':
      return (
        {
          'date-time': '2026-01-15T09:30:00Z',
          date: '2026-01-15',
          uuid: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
          email: 'dev@example.com',
          uri: 'https://example.com',
        }[String(shape.format)] ?? 'string'
      );
    default:
      return null;
  }
}
