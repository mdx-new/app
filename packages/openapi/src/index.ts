/**
 * Turns an OpenAPI description into ordinary documentation pages: one per operation,
 * grouped by tag. Because they are made of the same components as hand-written pages,
 * they get the theme, search, Markdown copies and agent access for free.
 */
import { createSlugger, parsePage, slugify } from '@mdxnew/compiler';
import type { Meta, Node, Root } from '@mdxnew/content-model';
import { type Json, type LoadSpecOptions, loadSpec, type Spec } from './load.ts';
import { example, flatten, typeName } from './schema.ts';
import { type Call, SNIPPETS } from './snippets.ts';

export interface ApiPage {
  key: string;
  title: string;
  sidebarTitle?: string;
  description: string;
  tags: string[];
  /** The HTTP method of an operation page, shown beside it in the sidebar. */
  method?: string;
  tree: Root;
}

export interface ApiReference {
  pages: ApiPage[];
  /** Folder titles and ordering, keyed by folder address. */
  metas: Map<string, Meta>;
}

export interface ApiOptions extends LoadSpecOptions {
  spec: string;
  /** Where in the site the reference lives, such as "api". */
  path: string;
  title?: string;
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];

/** The same colour for a method here and in the sidebar. */
const METHOD_TONES: Record<string, string> = {
  get: 'info',
  post: 'success',
  put: 'warning',
  patch: 'warning',
  delete: 'danger',
};

export async function apiReference(options: ApiOptions): Promise<ApiReference> {
  const spec = await loadSpec(options.spec, options);
  const { document } = spec;
  const base = options.path.replace(/^\/+|\/+$/g, '').toLowerCase();
  const info = (document.info as Json) ?? {};
  const server = String(((document.servers as Json[]) ?? [])[0]?.url ?? 'https://api.example.com');
  const title = options.title ?? String(info.title ?? 'API reference');

  const pages: ApiPage[] = [];
  const metas = new Map<string, Meta>();
  const folders = new Map<string, { name: string; description: string; pages: ApiPage[] }>();
  const declared = ((document.tags as Json[]) ?? []).map((t) => String(t.name));
  const slugs = createSlugger();

  for (const [route, item] of Object.entries((document.paths as Json) ?? {})) {
    const pathItem = spec.deref(item);
    for (const method of METHODS) {
      const operation = pathItem[method] as Json | undefined;
      if (!operation) continue;
      const tag = String(((operation.tags as string[]) ?? [])[0] ?? 'General');
      const folder = slugify(tag) || 'general';
      const name = String(operation.summary ?? operation.operationId ?? `${method.toUpperCase()} ${route}`);
      const slug = slugs(`${folder}/${operation.operationId ?? `${method} ${route}`}`, undefined);
      const page: ApiPage = {
        key: `${base}/${folder}/${slug.startsWith(folder) ? slug.slice(folder.length) || method : slug}`,
        title: name,
        // The summary is already the title, so only a real description is shown under it.
        description: firstSentence(String(operation.description ?? '')),
        tags: [tag],
        method,
        tree: operationTree(spec, { server, route, method, operation, shared: pathItem.parameters }),
      };
      pages.push(page);
      const group = folders.get(folder) ?? { name: tag, description: '', pages: [] };
      group.pages.push(page);
      folders.set(folder, group);
    }
  }

  const ordered = [...folders].sort(
    ([, a], [, b]) =>
      (declared.indexOf(a.name) + 1 || Number.MAX_SAFE_INTEGER) -
      (declared.indexOf(b.name) + 1 || Number.MAX_SAFE_INTEGER),
  );
  metas.set(base, { title, order: ordered.map(([folder]) => folder) });
  for (const [folder, group] of ordered) {
    // Keep operations in the order the description lists them.
    metas.set(`${base}/${folder}`, {
      title: group.name,
      order: group.pages.map((p) => p.key.split('/').at(-1)!),
    });
  }

  pages.unshift(
    overviewTree(
      base,
      title,
      info,
      server,
      ordered.map(([, group]) => group),
    ),
  );
  return { pages, metas };
}

function overviewTree(
  base: string,
  title: string,
  info: Json,
  server: string,
  groups: { name: string; pages: ApiPage[] }[],
): ApiPage {
  const children: Node[] = [
    ...beyondSummary(String(info.description ?? '')),
    paragraph(text('Base URL: '), code(server)),
  ];
  const slug = createSlugger();
  for (const group of groups) {
    children.push(heading(2, group.name, slug(group.name)), {
      type: 'list',
      ordered: false,
      start: null,
      spread: false,
      children: group.pages.map((page) => ({
        type: 'listItem',
        checked: null,
        spread: false,
        children: [
          paragraph({ type: 'link', url: `/${page.key}`, title: null, children: [text(page.title)] }),
        ],
      })),
    });
  }
  return {
    key: base,
    title,
    description: firstSentence(String(info.description ?? '')),
    tags: [],
    tree: { type: 'root', children },
  };
}

interface Operation {
  server: string;
  route: string;
  method: string;
  operation: Json;
  shared: unknown;
}

function operationTree(spec: Spec, { server, route, method, operation, shared }: Operation): Root {
  const slug = createSlugger();
  const section = (name: string) => heading(2, name, slug(name));
  const children: Node[] = [
    paragraph(
      component('Badge', { variant: METHOD_TONES[method] ?? 'neutral' }, [text(method.toUpperCase())], true),
      text(' '),
      code(route),
    ),
  ];
  if (operation.deprecated)
    children.push(
      component('Callout', { type: 'warning' }, [paragraph(text('This operation is deprecated.'))]),
    );
  children.push(...beyondSummary(String(operation.description ?? '')));

  const parameters = new Map<string, Json>();
  for (const raw of [...((shared as unknown[]) ?? []), ...((operation.parameters as unknown[]) ?? [])]) {
    const parameter = spec.deref(raw);
    parameters.set(`${parameter.in}:${parameter.name}`, parameter);
  }
  for (const [place, label] of [
    ['path', 'Path parameters'],
    ['query', 'Query parameters'],
    ['header', 'Headers'],
    ['cookie', 'Cookies'],
  ] as const) {
    const group = [...parameters.values()].filter((p) => p.in === place);
    if (group.length === 0) continue;
    children.push(section(label));
    for (const parameter of group) {
      const schema = parameter.schema ? flatten(spec, parameter.schema) : {};
      children.push(
        component(
          'ParamField',
          {
            name: String(parameter.name),
            type: typeName(spec, parameter.schema),
            required: Boolean(parameter.required),
            deprecated: Boolean(parameter.deprecated),
            ...(schema.default !== undefined && { default: JSON.stringify(schema.default) }),
          },
          [...markdown(String(parameter.description ?? schema.description ?? '')), ...allowed(schema)],
        ),
      );
    }
  }

  const body = operation.requestBody ? spec.deref(operation.requestBody) : null;
  const bodyContent = mediaType(body?.content);
  if (bodyContent) {
    children.push(section('Request body'));
    children.push(...markdown(String(body?.description ?? '')));
    children.push(paragraph(code(bodyContent.type)));
    children.push(...fields(spec, bodyContent.media.schema, 'ParamField', 'request'));
  }

  const responses = Object.entries((operation.responses as Json) ?? {});
  if (responses.length) children.push(section('Responses'));
  const examples: Node[] = [];
  for (const [status, raw] of responses) {
    const response = spec.deref(raw);
    children.push(heading(3, status, slug(`response-${status}`)));
    children.push(...markdown(String(response.description ?? '')));
    const content = mediaType(response.content);
    if (!content) continue;
    children.push(...fields(spec, content.media.schema, 'ResponseField', 'response'));
    if (content.type.includes('json')) {
      const value = content.media.example ?? example(spec, content.media.schema);
      examples.push(codeBlock('json', JSON.stringify(value, null, 2), `title="${status}"`));
    }
  }

  // The examples come last in the text copy; the web page shows them beside the parameters.
  const call: Call = {
    method: method.toUpperCase(),
    url: server.replace(/\/$/, '') + route,
    query: required(spec, parameters, 'query'),
    headers: required(spec, parameters, 'header'),
    signedIn: Boolean(
      operation.security !== undefined
        ? (operation.security as unknown[]).length > 0
        : spec.document.security,
    ),
    ...(bodyContent?.type.includes('json') && {
      body: bodyContent.media.example ?? example(spec, bodyContent.media.schema),
    }),
  };
  children.push(
    component(
      'RequestExample',
      {
        method: call.method,
        url: call.url,
        ...(call.signedIn ? { auth: true } : {}),
        ...(call.body !== undefined ? { body: JSON.stringify(call.body, null, 2) } : {}),
      },
      SNIPPETS.map(({ label, lang, write }) => codeBlock(lang, write(call), `title="${label}"`)),
    ),
  );
  if (examples.length) children.push(component('ResponseExample', {}, examples));
  return { type: 'root', children };
}

/** Parameters a call cannot do without, each with an example value. */
function required(spec: Spec, parameters: Map<string, Json>, place: string): [string, string][] {
  return [...parameters.values()]
    .filter((p) => p.in === place && p.required)
    .map((p) => {
      const value = p.example ?? (p.schema ? example(spec, p.schema) : undefined);
      return [String(p.name), String(typeof value === 'object' ? p.name : (value ?? p.name))];
    });
}

function mediaType(content: unknown): { type: string; media: Json } | null {
  const entries = Object.entries((content as Json) ?? {});
  const [type, media] = entries.find(([t]) => t.includes('json')) ?? entries[0] ?? [];
  return type ? { type, media: media as Json } : null;
}

/** One field component per property; nested objects fold away inside it. */
function fields(
  spec: Spec,
  schema: unknown,
  kind: 'ParamField' | 'ResponseField',
  direction: 'request' | 'response',
  seen = new Set<unknown>(),
): Node[] {
  if (!schema || seen.size > 4) return [];
  const resolved = spec.deref(schema);
  if (seen.has(resolved)) return [];
  const shape = flatten(spec, resolved);
  const within = new Set([...seen, resolved]);
  if (shape.type === 'array') return fields(spec, shape.items, kind, direction, within);
  const required = new Set((shape.required as string[]) ?? []);

  return Object.entries((shape.properties as Json) ?? {}).flatMap(([name, value]) => {
    const property = flatten(spec, value);
    if (direction === 'request' ? property.readOnly : property.writeOnly) return [];
    const nested = fields(spec, value, kind, direction, within);
    const details: Node[] = [...markdown(String(property.description ?? '')), ...allowed(property)];
    if (nested.length) details.push(component('Accordion', { title: `Fields of ${name}` }, nested));
    return component(
      kind,
      {
        name,
        type: typeName(spec, value),
        required: required.has(name),
        deprecated: Boolean(property.deprecated),
      },
      details,
    );
  });
}

function allowed(schema: Json): Node[] {
  const values = schema.enum as unknown[] | undefined;
  if (!values?.length) return [];
  const list = values.flatMap((v, i) => [...(i ? [text(', ')] : []), code(String(v))]);
  return [paragraph(text('Allowed values: '), ...list)];
}

/** Descriptions are Markdown. They are parsed as data, never as MDX. */
function markdown(source: string): Node[] {
  return source.trim() ? parsePage(source, { file: 'openapi', format: 'md' }).tree.children : [];
}

/** The first sentence already sits under the title, so a one-sentence text is not repeated. */
function beyondSummary(description: string): Node[] {
  return description.trim() === firstSentence(description) ? [] : markdown(description);
}

function firstSentence(value: string): string {
  const line =
    value
      .replace(/[#*`_>]/g, '')
      .trim()
      .split(/\n/)[0] ?? '';
  return (/^.*?[.!?](?=\s|$)/.exec(line)?.[0] ?? line).slice(0, 200);
}

const text = (value: string): Node => ({ type: 'text', value });
const code = (value: string): Node => ({ type: 'inlineCode', value });
const paragraph = (...children: Node[]): Node => ({ type: 'paragraph', children });
const heading = (depth: number, name: string, id: string): Node => ({
  type: 'heading',
  depth,
  id,
  children: [text(name)],
});
const codeBlock = (lang: string, value: string, meta: string): Node => ({ type: 'code', lang, meta, value });
const component = (
  name: string,
  props: Record<string, string | boolean>,
  children: Node[],
  inline = false,
): Node => ({
  type: 'component',
  name,
  props,
  children,
  inline,
});
