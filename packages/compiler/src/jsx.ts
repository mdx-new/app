/** Turns a tag written in a page into a component, checking its name and settings. */
import {
  BUILT_IN_COMPONENTS,
  COMPONENT_ALIASES,
  type ComponentSpec,
  closest,
  type Diagnostic,
  type Json,
  type Node,
  SAFE_HTML_ATTRIBUTES,
  SAFE_HTML_TAGS,
} from '@mdxnew/content-model';
import { readLiteral } from './literal.ts';

export interface JsxAttribute {
  type: string;
  name?: string;
  value?: string | { value: string } | null;
}

export interface JsxElement {
  name: string | null;
  attributes: JsxAttribute[];
  line: number | undefined;
  inline: boolean;
}

export interface Reporter {
  file: string;
  customComponents: ReadonlySet<string>;
  report(diagnostic: Omit<Diagnostic, 'file'>): void;
}

const INLINE_COMPONENTS = new Set(['Badge', 'Tooltip', 'Icon']);

export function convertElement(element: JsxElement, children: Node[], context: Reporter): Node[] {
  const { name, line } = element;
  if (name === null) return children; // a bare <>…</> wrapper

  if (/^[a-z]/.test(name)) return convertHtml(element, children, context);

  const alias = COMPONENT_ALIASES[name];
  const canonical = alias?.name ?? name;
  const spec = BUILT_IN_COMPONENTS[canonical];
  const isCustom = !spec && context.customComponents.has(name);

  if (!spec && !isCustom) {
    const suggestion = closest(name, [...Object.keys(BUILT_IN_COMPONENTS), ...context.customComponents]);
    context.report({
      severity: 'error',
      code: 'unknown-component',
      line,
      message: `<${name}> is not a component this site knows.`,
      hint: suggestion
        ? `Did you mean <${suggestion}>?`
        : `Add it to the components/ folder, or use a built-in one.`,
    });
    return children;
  }

  const written = readAttributes(element, context);
  const props = spec ? checkProps(canonical, spec, { ...alias?.props, ...written }, line, context) : written;

  // A short component on its own line gets its text wrapped in a paragraph; undo that.
  const [only] = children;
  const content =
    INLINE_COMPONENTS.has(canonical) && children.length === 1 && only?.type === 'paragraph'
      ? only.children
      : children;

  return [{ type: 'component', name: canonical, props, children: content, inline: element.inline, line }];
}

function convertHtml(element: JsxElement, children: Node[], context: Reporter): Node[] {
  const name = element.name!;
  if (!SAFE_HTML_TAGS.has(name)) {
    context.report({
      severity: 'error',
      code: 'unsafe-html',
      line: element.line,
      message: `<${name}> is not allowed in a page.`,
      hint: 'Scripts, styles and forms are left out for safety. Use a component instead.',
    });
    return children;
  }
  const props: Record<string, Json> = {};
  for (const [key, value] of Object.entries(readAttributes(element, context))) {
    const attribute = key === 'className' ? 'class' : key.toLowerCase();
    if (SAFE_HTML_ATTRIBUTES.has(attribute) || /^(data|aria)-[\w-]+$/.test(attribute)) {
      props[attribute] = value;
    } else {
      context.report({
        severity: 'warning',
        code: 'ignored-attribute',
        line: element.line,
        message: `The "${key}" attribute on <${name}> was left out.`,
        hint: attribute === 'style' ? 'Use class names instead of inline styles.' : undefined,
      });
    }
  }
  return [{ type: 'component', name, props, children, inline: element.inline, line: element.line }];
}

function readAttributes(element: JsxElement, context: Reporter): Record<string, Json> {
  const props: Record<string, Json> = {};
  for (const attribute of element.attributes) {
    if (attribute.type !== 'mdxJsxAttribute' || !attribute.name) {
      context.report({
        severity: 'error',
        code: 'code-in-page',
        line: element.line,
        message: `<${element.name}> uses {...spread}, which would need to run code.`,
        hint: 'Write each setting out by name.',
      });
      continue;
    }
    const { name, value } = attribute;
    if (value === null || value === undefined) props[name] = true;
    else if (typeof value === 'string') props[name] = value;
    else {
      const literal = readLiteral(value.value);
      if (literal.ok) props[name] = literal.value;
      else
        context.report({
          severity: 'error',
          code: 'code-in-page',
          line: element.line,
          message: `${name}={${value.value.slice(0, 40)}} would need to run code.`,
          hint: 'Only plain values are allowed: text, numbers, true/false, lists and objects.',
        });
    }
  }
  return props;
}

function checkProps(
  component: string,
  spec: ComponentSpec,
  written: Record<string, Json>,
  line: number | undefined,
  context: Reporter,
): Record<string, Json> {
  const props: Record<string, Json> = {};
  for (const [key, value] of Object.entries(written)) {
    const kind = spec.props[key];
    if (!kind) {
      const suggestion = closest(key, Object.keys(spec.props));
      context.report({
        severity: 'warning',
        code: 'unknown-prop',
        line,
        message: `<${component}> has no "${key}" setting; it was ignored.`,
        hint: suggestion ? `Did you mean "${suggestion}"?` : undefined,
      });
      continue;
    }
    const converted = convertValue(value, kind);
    if (converted === undefined) {
      context.report({
        severity: 'error',
        code: 'invalid-prop',
        line,
        message: `<${component} ${key}> expects ${Array.isArray(kind) ? `one of: ${kind.join(', ')}` : `a ${kind}`}.`,
      });
      continue;
    }
    props[key] = converted;
  }
  for (const required of spec.required ?? []) {
    if (props[required] === undefined)
      context.report({
        severity: 'error',
        code: 'missing-prop',
        line,
        message: `<${component}> needs a "${required}" setting.`,
      });
  }
  return props;
}

function convertValue(value: Json, kind: ComponentSpec['props'][string]): Json | undefined {
  if (Array.isArray(kind)) return typeof value === 'string' && kind.includes(value) ? value : undefined;
  switch (kind) {
    case 'string':
      return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
    case 'number':
      return Number.isFinite(Number(value)) && value !== true ? Number(value) : undefined;
    case 'boolean':
      return value === true || value === 'true'
        ? true
        : value === false || value === 'false'
          ? false
          : undefined;
    case 'strings': {
      const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\s,]+/) : [];
      const strings = list.filter((item): item is string => typeof item === 'string' && item !== '');
      return strings.length === list.length && strings.length > 0 ? strings : undefined;
    }
    default:
      return undefined;
  }
}
