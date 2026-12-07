/**
 * Reads an OpenAPI description (YAML or JSON, a local file or a web address) and
 * follows its $ref pointers, including pointers into other files.
 */
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

export type Json = Record<string, unknown>;

export interface Spec {
  document: Json;
  /** Follows a $ref. `from` is the file the pointer was written in. */
  deref(node: unknown): Json;
}

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 200;
/** Marks which file an object came from, so relative pointers inside it still work. */
const ORIGIN = Symbol('origin');

export interface LoadSpecOptions {
  /** Local files are only read from inside this folder. */
  root: string;
  fetch?: typeof fetch;
}

export async function loadSpec(location: string, options: LoadSpecOptions): Promise<Spec> {
  const documents = new Map<string, Json>();
  const isUrl = (value: string) => /^https?:\/\//i.test(value);
  const first = isUrl(location) ? location : path.resolve(options.root, location);

  const read = async (where: string): Promise<string> => {
    if (isUrl(where)) {
      const response = await (options.fetch ?? fetch)(where, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`${where} answered ${response.status}.`);
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error(`${where} is larger than 10 MB.`);
      return text;
    }
    const real = await realpath(where).catch(() => {
      throw new Error(`The file ${path.relative(options.root, where)} does not exist.`);
    });
    const relative = path.relative(await realpath(options.root), real);
    if (relative.startsWith('..') || path.isAbsolute(relative))
      throw new Error(`${where} is outside the project folder.`);
    return readFile(real, 'utf8');
  };

  const locate = (base: string, target: string): string => {
    if (isUrl(target)) return target;
    if (isUrl(base)) return new URL(target, base).href;
    return path.resolve(path.dirname(base), target);
  };

  const load = async (where: string): Promise<void> => {
    if (documents.has(where)) return;
    if (documents.size >= MAX_FILES) throw new Error('This description refers to too many files.');
    const parsed = parseYaml(await read(where), { maxAliasCount: 100 }) as unknown;
    if (!parsed || typeof parsed !== 'object') throw new Error(`${where} is not an object.`);
    documents.set(where, parsed as Json);

    const targets = new Set<string>();
    const mark = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      Object.defineProperty(node, ORIGIN, { value: where, enumerable: false, configurable: true });
      const ref = (node as Json).$ref;
      if (typeof ref === 'string' && !ref.startsWith('#')) targets.add(locate(where, ref.split('#')[0]!));
      Object.values(node).forEach(mark);
    };
    mark(parsed);
    for (const target of targets) await load(target);
  };

  await load(first);

  const deref = (node: unknown): Json => {
    let current = node as Json;
    const seen = new Set<unknown>();
    while (current && typeof current.$ref === 'string' && !seen.has(current)) {
      seen.add(current);
      const [file = '', pointer = ''] = current.$ref.split('#');
      const origin = (current as { [ORIGIN]?: string })[ORIGIN] ?? first;
      let target: unknown = documents.get(file ? locate(origin, file) : origin);
      for (const part of pointer.split('/').filter(Boolean)) {
        target = (target as Json | undefined)?.[part.replace(/~1/g, '/').replace(/~0/g, '~')];
      }
      if (!target || typeof target !== 'object') throw new Error(`Cannot find ${current.$ref}.`);
      current = target as Json;
    }
    return current ?? {};
  };

  const document = documents.get(first)!;
  const version = String(document.openapi ?? '');
  if (!/^3\.[01]/.test(version))
    throw new Error(
      document.swagger
        ? 'This is a Swagger 2.0 file. Only OpenAPI 3.0 and 3.1 are supported; convert it first.'
        : 'This is not an OpenAPI 3.0 or 3.1 description (the "openapi" field is missing).',
    );
  return { document, deref };
}
