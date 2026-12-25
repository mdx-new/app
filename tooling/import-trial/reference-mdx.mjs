/**
 * Draws a Mintlify, Docusaurus, Nextra or GitBook project as simple HTML, as the "original"
 * side of the import trial. It shares no code with our importers or our compiler: pages are
 * read with remark, the parser those tools are built on, installed outside this repository.
 *
 * Nothing from the project is run. JavaScript in a page is only read as text, and only plain
 * values are understood. Whatever a page's own component would draw is unknown here, so it is
 * written down in `needs`, and the page fails check 15.
 *
 *   node reference-mdx.mjs <tool> <project folder> <repository folder> <output.json> <node folder>
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [tool, rootArg, repoArg, outFile, nodeFolder] = process.argv.slice(2);
const root = realpathSync(rootArg);
const repo = realpathSync(repoArg);
const load = async (name) =>
  import(pathToFileURL(createRequire(path.join(nodeFolder, 'x.js')).resolve(name)));
const { unified } = await load('unified');
const { default: remarkParse } = await load('remark-parse');
const { default: remarkGfm } = await load('remark-gfm');
const { default: remarkMdx } = await load('remark-mdx');
const { default: remarkMath } = await load('remark-math');
const { default: remarkDirective } = await load('remark-directive');
const yaml = await load('yaml');
// A tag such as !ENV is only text here, and needs no warning.
const YAML = { parse: (text) => yaml.parse(text, { logLevel: 'error' }) };
const acorn = await load('acorn');
const { default: acornJsx } = await load('acorn-jsx');
const jsxParser = acorn.Parser.extend(acornJsx());

const PAGE = /\.(md|mdx)$/i;
const posix = path.posix;
const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- files ------------------------------------------------------------------------------

function files(folder) {
  const found = [];
  const visit = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) found.push(path.relative(folder, full).split(path.sep).join('/'));
    }
  };
  visit(folder);
  return found.sort();
}

function readInside(file) {
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  const real = realpathSync(file);
  return real.startsWith(repo + path.sep) ? readFileSync(real, 'utf8') : null;
}

function splitFront(text) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { data: {}, body: text };
  let data = {};
  try {
    data = YAML.parse(match[1]) ?? {};
  } catch {
    data = {};
  }
  return { data: typeof data === 'object' ? data : {}, body: text.slice(match[0].length) };
}

// ---- plain values written in JavaScript --------------------------------------------------

const UNKNOWN = Symbol('unknown');

/** The value of an expression when it is only plain data, read from its syntax tree. */
function plainValue(node, scope = {}) {
  switch (node?.type) {
    case 'Literal':
      return node.value;
    case 'TemplateLiteral': {
      let text = '';
      for (const [at, quasi] of node.quasis.entries()) {
        text += quasi.value.cooked;
        if (at < node.expressions.length) {
          const inner = plainValue(node.expressions[at], scope);
          if (typeof inner !== 'string' && typeof inner !== 'number') return UNKNOWN;
          text += inner;
        }
      }
      return text;
    }
    case 'Identifier':
      return node.name in scope ? scope[node.name] : node.name === 'undefined' ? undefined : UNKNOWN;
    case 'MemberExpression': {
      const from = plainValue(node.object, scope);
      const key = node.computed ? plainValue(node.property, scope) : node.property.name;
      return from && typeof from === 'object' && from !== UNKNOWN && key in from ? from[key] : UNKNOWN;
    }
    case 'UnaryExpression': {
      const value = plainValue(node.argument, scope);
      return value === UNKNOWN
        ? UNKNOWN
        : node.operator === '-'
          ? -value
          : node.operator === '!'
            ? !value
            : UNKNOWN;
    }
    case 'ArrayExpression': {
      const list = node.elements.map((one) => plainValue(one, scope));
      return list.includes(UNKNOWN) ? UNKNOWN : list;
    }
    case 'ObjectExpression': {
      const found = {};
      for (const one of node.properties) {
        if (one.type !== 'Property' || one.computed) return UNKNOWN;
        const value = plainValue(one.value, scope);
        found[one.key.name ?? one.key.value] = value;
      }
      return found;
    }
    case 'LogicalExpression': {
      const left = plainValue(node.left, scope);
      if (left === UNKNOWN) return UNKNOWN;
      if (node.operator === '&&') return left ? plainValue(node.right, scope) : left;
      if (node.operator === '||') return left || plainValue(node.right, scope);
      return left ?? plainValue(node.right, scope);
    }
    case 'ConditionalExpression': {
      const test = plainValue(node.test, scope);
      return test === UNKNOWN ? UNKNOWN : plainValue(test ? node.consequent : node.alternate, scope);
    }
    case 'JSXElement':
    case 'JSXFragment':
      return scope[PAGE_KEY] ? { html: scope[PAGE_KEY].one(asMdx(node)) } : UNKNOWN;
    case 'ArrowFunctionExpression':
    case 'FunctionDeclaration':
    case 'FunctionExpression':
      return { component: node };
    default:
      return UNKNOWN;
  }
}

/** Where a scope keeps the page being drawn, for markup written inside an expression. */
const PAGE_KEY = Symbol('page');

/** Markup inside JavaScript, in the shape remark gives markup inside a page. */
function asMdx(node) {
  const expression = (value) => ({
    data: { estree: { body: value ? [{ expression: value }] : [] } },
    value: '',
  });
  if (node.type === 'JSXText') {
    const value = node.value.replace(/\s*\n\s*/g, node.value.trim() ? ' ' : '');
    return { type: 'text', value };
  }
  if (node.type === 'JSXExpressionContainer')
    return {
      type: 'mdxTextExpression',
      ...expression(node.expression.type === 'JSXEmptyExpression' ? null : node.expression),
    };
  if (node.type !== 'JSXElement')
    return {
      type: 'mdxJsxTextElement',
      name: null,
      attributes: [],
      children: (node.children ?? []).map(asMdx),
    };
  const nameOf = (one) =>
    one.type === 'JSXMemberExpression' ? `${nameOf(one.object)}.${one.property.name}` : one.name;
  return {
    type: 'mdxJsxTextElement',
    name: nameOf(node.openingElement.name),
    attributes: node.openingElement.attributes.map((one) =>
      one.type !== 'JSXAttribute'
        ? { type: 'mdxJsxExpressionAttribute' }
        : {
            type: 'mdxJsxAttribute',
            name: one.name.name,
            value: !one.value
              ? null
              : one.value.type === 'JSXExpressionContainer'
                ? expression(one.value.expression)
                : one.value.value,
          },
    ),
    children: node.children.map(asMdx),
  };
}

/**
 * The parts a file exports that only arrange markup around their settings, such as a
 * version badge. One that keeps state or calls anything is left out, and stays unknown.
 */
function simpleComponents(text) {
  let tree;
  try {
    tree = jsxParser.parse(splitFront(text).body, { ecmaVersion: 'latest', sourceType: 'module' });
  } catch {
    return {};
  }
  const found = {};
  const keep = (name, node) => {
    if (!node || !/Function/.test(node.type)) return;
    const statements = node.body.type === 'BlockStatement' ? node.body.body : null;
    if (statements && (statements.length !== 1 || statements[0].type !== 'ReturnStatement')) return;
    const params = node.params[0];
    if (params && params.type !== 'ObjectPattern' && params.type !== 'Identifier') return;
    found[name] = { params, result: statements ? statements[0].argument : node.body };
  };
  for (const node of tree.body) {
    const one =
      node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration'
        ? node.declaration
        : node;
    if (one?.type === 'FunctionDeclaration')
      keep(node.type === 'ExportDefaultDeclaration' ? 'default' : one.id.name, one);
    else if (one?.type === 'VariableDeclaration')
      for (const each of one.declarations) keep(each.id.name, each.init);
    else if (node.type === 'ExportDefaultDeclaration') {
      if (one.type === 'Identifier' && found[one.name]) found.default = found[one.name];
      else keep('default', one);
    }
  }
  return found;
}

function program(text) {
  return acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module' });
}

/** What a settings file exports, when that is plain data (`module.exports = …`, `export default`). */
function exported(text) {
  const plain = text
    .replace(/\bsatisfies\s+\w+|\bas\s+const\b|:\s*SidebarsConfig\b/g, '')
    .replace(/^import type .*$/gm, '');
  let tree;
  try {
    tree = program(plain);
  } catch {
    return undefined;
  }
  const scope = {};
  let result;
  for (const node of tree.body) {
    if (node.type === 'VariableDeclaration')
      for (const one of node.declarations) if (one.init) scope[one.id.name] = plainValue(one.init, scope);
    if (node.type === 'ExportDefaultDeclaration') result = plainValue(node.declaration, scope);
    if (
      node.type === 'ExpressionStatement' &&
      node.expression.type === 'AssignmentExpression' &&
      node.expression.left.object?.name === 'module'
    )
      result = plainValue(node.expression.right, scope);
  }
  return result;
}

// ---- from Markdown to HTML ---------------------------------------------------------------

const CALLOUT_TAGS = { Note: 1, Info: 1, Tip: 1, Warning: 1, Check: 1, Danger: 1, Callout: 1 };

function parser(mdx) {
  const processor = unified().use(remarkParse).use(remarkGfm);
  if (mdx) processor.use(remarkMdx);
  if (tool === 'mintlify' || tool === 'gitbook' || (tool === 'nextra' && nextraMath))
    processor.use(remarkMath, { singleDollarTextMath: tool !== 'gitbook' });
  if (tool === 'docusaurus') processor.use(remarkDirective);
  return processor;
}
let nextraMath = false;

/** `:::note Title` is Docusaurus's own spelling of `:::note[Title]`; comments are allowed too. */
function prepare(text, mdx) {
  let out = text;
  let fence = null;
  const lines = out.split('\n').map((line) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = null;
      return line;
    }
    if (mark) {
      fence = mark;
      return line;
    }
    if (tool === 'docusaurus') {
      const open = /^(\s*:{3,})\s*([\w-]+)[ \t]+(?![[{])(.+?)\s*$/.exec(line);
      if (open) return `${open[1]}${open[2]}[${open[3].replace(/([[\]])/g, '\\$1')}]`;
      const plain = /^(\s*:{3,})\s+([\w-]+.*)$/.exec(line);
      if (plain) return `${plain[1]}${plain[2]}`;
    }
    // A heading's own address is kept as an empty mark inside the heading.
    if (mdx && /^#{1,6}\s/.test(line)) return line.replace(/\s*\\?\{#([^}]+)\}\s*$/, ' <span id="$1" />');
    return line;
  });
  out = lines.join('\n');
  if (mdx && tool === 'docusaurus') out = out.replace(/<!--[\s\S]*?-->/g, '');
  return out;
}

class Page {
  constructor(source, text, mdx, resolveFile) {
    this.source = source;
    this.mdx = mdx;
    this.needs = new Set();
    this.scope = {};
    this.imports = new Map();
    this.definitions = new Map();
    this.resolveFile = resolveFile;
    this.depth = 0;
    this.text = text;
  }

  draw(text = this.text, from = this.source) {
    const prepared = prepare(text, this.mdx);
    let tree;
    try {
      tree = parser(this.mdx).parse(prepared);
    } catch (error) {
      this.needs.add(
        `a page the reference could not read (${String(error.reason ?? error.message).slice(0, 80)})`,
      );
      return '';
    }
    const before = [this.raw, this.from];
    this.raw = prepared;
    this.from = from;
    const collect = (node) => {
      if (node.type === 'definition' && !this.definitions.has(node.identifier))
        this.definitions.set(node.identifier, node);
      node.children?.forEach(collect);
    };
    collect(tree);
    for (const node of tree.children) if (node.type === 'mdxjsEsm') this.module(node, from);
    const html = this.all(tree.children);
    [this.raw, this.from] = before;
    return html;
  }

  /** Remembers what a page imports and the plain values it names. Nothing is run. */
  module(node, from) {
    for (const one of node.data?.estree?.body ?? []) {
      if (one.type === 'ImportDeclaration')
        for (const name of one.specifiers)
          this.imports.set(name.local.name, {
            from: one.source.value,
            at: from,
            name: name.type === 'ImportSpecifier' ? name.imported.name : 'default',
          });
      if (one.type === 'ExportNamedDeclaration' && one.declaration?.type === 'VariableDeclaration')
        for (const each of one.declaration.declarations) {
          const value = plainValue(each.init, this.scope);
          if (value !== UNKNOWN) this.scope[each.id.name] = value;
        }
    }
  }

  all(nodes = []) {
    return nodes.map((node) => this.one(node)).join('');
  }

  attributes(node) {
    const found = {};
    for (const one of node.attributes ?? []) {
      if (one.type !== 'mdxJsxAttribute') {
        this.needs.add('settings spread from code ({...x})');
        continue;
      }
      if (one.value === null || one.value === undefined) found[one.name] = true;
      else if (typeof one.value === 'string') found[one.name] = one.value;
      else found[one.name] = plainValue(one.value.data?.estree?.body?.[0]?.expression, this.scope);
    }
    return found;
  }

  one(node) {
    const inner = () => this.all(node.children);
    switch (node.type) {
      case 'paragraph':
        return `<p>${inner()}</p>`;
      case 'text':
        return escapeHtml(node.value);
      case 'emphasis':
        return `<em>${inner()}</em>`;
      case 'strong':
        return `<strong>${inner()}</strong>`;
      case 'delete':
        return `<del>${inner()}</del>`;
      case 'inlineCode':
        return `<code>${escapeHtml(node.value)}</code>`;
      case 'break':
        return '<br>';
      case 'thematicBreak':
        return '<hr>';
      case 'heading':
        return `<h${node.depth}>${inner()}</h${node.depth}>`;
      case 'blockquote': {
        const start = this.raw.slice(node.position.start.offset, node.position.start.offset + 40);
        const kind = /^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.exec(start)?.[1];
        if (kind && tool !== 'docusaurus') return callout('', inner().replace(/\[!\w+\]\s*/, ''));
        return `<blockquote>${inner()}</blockquote>`;
      }
      case 'list': {
        const tag = node.ordered ? 'ol' : 'ul';
        return `<${tag}>${inner()}</${tag}>`;
      }
      case 'listItem':
        return `<li>${inner()}</li>`;
      case 'table':
        return `<table>${inner()}</table>`;
      case 'tableRow':
        return `<tr>${inner()}</tr>`;
      case 'tableCell':
        return `<td>${inner()}</td>`;
      case 'link':
        return `<a href="${escapeHtml(node.url)}">${inner()}</a>`;
      case 'linkReference': {
        const target = this.definitions.get(node.identifier);
        return target ? `<a href="${escapeHtml(target.url)}">${inner()}</a>` : escapeHtml(this.slice(node));
      }
      case 'image':
        return `<img src="${escapeHtml(node.url)}" alt="${escapeHtml(node.alt ?? '')}">`;
      case 'imageReference': {
        const target = this.definitions.get(node.identifier);
        return target
          ? `<img src="${escapeHtml(target.url)}" alt="${escapeHtml(node.alt ?? '')}">`
          : escapeHtml(this.slice(node));
      }
      case 'definition':
      case 'yaml':
      case 'mdxjsEsm':
        return '';
      case 'html':
        return node.value;
      case 'code':
        return this.code(node);
      case 'math':
      case 'inlineMath':
        return `<span class="arithmatex">${escapeHtml(node.value)}</span>`;
      case 'footnoteReference':
        return `<sup id="fnref:${escapeHtml(node.identifier)}"></sup>`;
      case 'footnoteDefinition':
        return `<div class="footnote"><ol><li>${inner()}</li></ol></div>`;
      case 'containerDirective':
        return this.admonition(node);
      case 'textDirective':
      case 'leafDirective':
        // Docusaurus leaves a word after a colon ("12:30") as it was written.
        return escapeHtml(this.slice(node));
      case 'mdxTextExpression':
      case 'mdxFlowExpression': {
        const body = node.data?.estree?.body ?? [];
        if (!body.length) return ''; // a comment
        const value = plainValue(body[0].expression, this.scope);
        if (value?.html !== undefined) return value.html;
        if (value === UNKNOWN || (value && typeof value === 'object')) {
          this.needs.add(`the result of code in the page ({${node.value.slice(0, 30)}})`);
          return '';
        }
        return value === null || value === undefined || typeof value === 'boolean' ? '' : escapeHtml(value);
      }
      case 'mdxJsxFlowElement':
      case 'mdxJsxTextElement':
        return this.element(node);
      default:
        return inner();
    }
  }

  slice(node) {
    return this.raw.slice(node.position.start.offset, node.position.end.offset);
  }

  code(node, title) {
    const meta = node.meta ?? '';
    let name =
      title ?? /(?:title|filename)=(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(meta)?.slice(1).find(Boolean) ?? '';
    if (!name && tool === 'mintlify') {
      // The words after the language, without the settings that are not a title.
      name = meta
        .replace(
          /\{[^}]*\}|\b(?:lines|wrap|expandable|twoslash|highlight|focus|theme|icon|start|diff)\b(?:=(?:"[^"]*"|\{[^}]*\}|\S+))?/g,
          '',
        )
        .trim();
    }
    if (/\bnpm2yarn\b/.test(meta)) this.needs.add('tabs made by the npm2yarn plugin');
    if (/\blive\b/.test(meta)) this.needs.add('a live code editor');
    const language = (node.lang ?? '').replace(/^\{.*$/, '');
    return (
      `<div class="highlight">${name ? `<span class="filename">${escapeHtml(name)}</span>` : ''}` +
      `<pre><code${language ? ` class="language-${escapeHtml(language)}"` : ''}>${escapeHtml(node.value)}</code></pre></div>`
    );
  }

  admonition(node) {
    const [first, ...rest] = node.children;
    const labeled = first?.data?.directiveLabel;
    const kinds = {
      note: 'note',
      tip: 'tip',
      info: 'info',
      warning: 'warning',
      danger: 'danger',
      caution: 'caution',
      secondary: 'note',
      important: 'info',
      success: 'tip',
    };
    if (!(node.name in kinds)) this.needs.add(`the project's own callout kind (:::${node.name})`);
    const title = labeled ? text(this.all(first.children)) : (kinds[node.name] ?? node.name);
    return callout(title, this.all(labeled ? rest : node.children));
  }

  element(node) {
    const name = node.name;
    if (name === null) return this.all(node.children);
    const inner = () => this.all(node.children);
    if (/^[a-z]/.test(name)) return this.html(node, name, inner);

    const imported = this.imports.get(name);
    if (imported && /\.(mdx?|jsx?)$|^[./@~]/.test(imported.from)) {
      const simple = this.simple(node, imported);
      if (simple !== undefined) return simple;
    }
    if (imported?.name === 'default' && /\.mdx?$/.test(imported.from)) return this.partial(node, imported);
    const drawn = this.component(node, name, imported, inner);
    if (drawn !== undefined) return drawn;
    this.needs.add(`the project's own <${name}> component`);
    return inner();
  }

  html(node, name, inner) {
    if (name === 'script' || name === 'style') return '';
    const values = this.attributes(node);
    const written = Object.entries(values)
      .filter(
        ([key, value]) =>
          ['href', 'src', 'alt', 'id', 'colspan', 'rowspan'].includes(key.toLowerCase()) && value !== UNKNOWN,
      )
      .map(([key, value]) => ` ${key.toLowerCase()}="${escapeHtml(value)}"`)
      .join('');
    // Mintlify and others write a light and a dark image side by side and hide one of them.
    const looks = String(values.className ?? values.class ?? '');
    const mode = /(^|\s)dark:hidden/.test(looks)
      ? 'light'
      : /(^|\s)hidden\s+dark:block|dark:block/.test(looks)
        ? 'dark'
        : '';
    if (Object.entries(values).some(([key, value]) => value === UNKNOWN && ['href', 'src'].includes(key)))
      this.needs.add(`an address made by code (<${name}>)`);
    return `<${name}${written}${mode ? ` data-mode="${mode}"` : ''}>${/^(img|br|hr|source|input|wbr|col)$/.test(name) ? '' : `${inner()}</${name}>`}`;
  }

  /** A component that only arranges markup: its markup, with the settings filled in. */
  simple(node, imported) {
    const file = this.resolveFile(imported.from, imported.at);
    const found = ['', '.jsx', '.js', '/index.jsx', '/index.js']
      .map((end) => file + end)
      .find((one) => /\.(mdx|jsx?)$/.test(one) && existsSync(one));
    const component = found && simpleComponents(readInside(found) ?? '')[imported.name];
    if (!component || this.depth > 6) return undefined;
    const values = { ...this.attributes(node), children: { html: this.all(node.children) } };
    const scope = { [PAGE_KEY]: this };
    if (component.params?.type === 'Identifier') scope[component.params.name] = values;
    else
      for (const one of component.params?.properties ?? []) {
        if (one.type !== 'Property') return undefined;
        const [name, fallback] =
          one.value.type === 'AssignmentPattern'
            ? [one.value.left.name, plainValue(one.value.right)]
            : [one.value.name];
        scope[name] = values[one.key.name] ?? fallback;
      }
    const saved = [this.scope, this.imports];
    this.scope = scope;
    this.imports = new Map();
    this.depth += 1;
    const value = plainValue(component.result, scope);
    this.depth -= 1;
    [this.scope, this.imports] = saved;
    return value?.html ?? undefined;
  }

  /** A page fragment kept in its own file and pasted in where it is used. */
  partial(node, imported) {
    const file = this.resolveFile(imported.from, imported.at);
    const body = file && readInside(file);
    if (body === null || body === undefined || this.depth > 6) {
      this.needs.add(`a missing include (${imported.from})`);
      return '';
    }
    const saved = [this.scope, this.imports];
    const values = this.attributes(node);
    this.scope = { ...this.scope, ...values, props: values };
    this.imports = new Map(this.imports);
    this.depth += 1;
    const html = this.draw(splitFront(body).body, file);
    this.depth -= 1;
    [this.scope, this.imports] = saved;
    return html;
  }

  /** The components each tool ships with. Undefined means "not one of them". */
  component(node, name, imported, inner) {
    const values = this.attributes(node);
    const known = (key) => {
      if (values[key] === UNKNOWN) this.needs.add(`a "${key}" made by code (<${name}>)`);
      return typeof values[key] === 'string' || typeof values[key] === 'number' ? String(values[key]) : '';
    };
    const own = (one) => typeof one === 'string' && /^(?:\.|\/|@\/|~)/.test(one);

    if (tool === 'docusaurus') {
      if (imported && !/^@theme\/|^@docusaurus\//.test(imported.from)) return undefined;
      if (!imported) return name === 'Tabs' || name === 'TabItem' ? inner() : undefined;
      if (name === 'Tabs') {
        const labels = Object.fromEntries(
          (Array.isArray(values.values) ? values.values : []).map((v) => [v.value, v.label]),
        );
        return this.tabs(
          node.children.filter((c) => c.name === 'TabItem'),
          (tab) => {
            const v = this.attributes(tab);
            return v.label ?? labels[v.value] ?? v.value;
          },
        );
      }
      if (imported.from === '@theme/CodeBlock') {
        const body = node.children
          .map((c) =>
            c.type === 'mdxFlowExpression'
              ? plainValue(c.data?.estree?.body?.[0]?.expression, this.scope)
              : text(this.one(c)),
          )
          .join('');
        return this.code({ lang: known('language'), meta: '', value: String(body) }, known('title'));
      }
      if (name === 'Link') return `<a href="${escapeHtml(known('to') || known('href'))}">${inner()}</a>`;
      if (name === 'Head') return '';
      if (imported.from === '@theme/Admonition') return callout(known('title') || known('type'), inner());
      return undefined;
    }

    if (imported && own(imported.from)) {
      return undefined;
    }

    if (tool === 'nextra') {
      const parts = { 'Tabs.Tab': 1, Tab: 1 };
      if (name === 'Tabs') {
        const items = Array.isArray(values.items) ? values.items : [];
        if (values.items === UNKNOWN) this.needs.add('tab names made by code');
        let at = 0;
        return this.tabs(
          node.children.filter((c) => c.name in parts),
          () => {
            const item = items[at++];
            return typeof item === 'object' && item ? item.label : item;
          },
        );
      }
      if (name === 'Callout') return callout('', inner());
      if (name === 'Steps' || name === 'Cards' || name === 'FileTree') return `<div>${inner()}</div>`;
      if (name === 'Cards.Card' || name === 'Card') return card(known('href'), known('title'), inner());
      if (name === 'FileTree.Folder' || name === 'FileTree.File')
        return `<p>${escapeHtml(known('name'))}</p>${inner()}`;
      return undefined;
    }

    // Mintlify
    if (name in CALLOUT_TAGS) return callout(known('title'), inner());
    switch (name) {
      case 'Card':
      case 'Tile':
        return card(
          known('href'),
          known('title'),
          (known('img') ? `<img src="${escapeHtml(known('img'))}" alt="">` : '') +
            inner() +
            (known('cta') ? `<p>${escapeHtml(known('cta'))}</p>` : '') +
            (known('description') ? `<p>${escapeHtml(known('description'))}</p>` : ''),
        );
      case 'CardGroup':
      case 'Columns':
      case 'Column':
      case 'Steps':
      case 'AccordionGroup':
      case 'Panel':
        return `<div>${inner()}</div>`;
      case 'Step':
        return `<p>${escapeHtml(known('title'))}</p>${inner()}`;
      case 'Tabs':
        return this.tabs(
          node.children.filter((c) => c.name === 'Tab'),
          (tab) => this.attributes(tab).title,
        );
      case 'CodeGroup':
      case 'RequestExample':
      case 'ResponseExample':
        return this.tabs(
          node.children.filter((c) => c.type === 'code'),
          (block) => /class="filename">([^<]*)</.exec(this.code(block))?.[1] ?? block.lang ?? '',
          (block) => this.code({ ...block, meta: '' }),
        );
      case 'Accordion':
      case 'Expandable':
        return `<details><summary>${escapeHtml(known('title') || (name === 'Expandable' ? 'properties' : ''))}</summary>${known('description') ? `<p>${escapeHtml(known('description'))}</p>` : ''}${inner()}</details>`;
      case 'ParamField':
      case 'ResponseField': {
        const place = ['query', 'path', 'body', 'header'].find((key) => values[key]);
        const field = {
          name: known('name') || (place ? known(place) : ''),
          type: known('type'),
          required: Boolean(values.required),
          default: known('default'),
        };
        return `<div data-field="${escapeHtml(JSON.stringify(field))}">${inner()}</div>`;
      }
      case 'Frame':
        return `<figure>${inner()}${known('caption') ? `<figcaption>${escapeHtml(known('caption'))}</figcaption>` : ''}</figure>`;
      case 'Icon':
        return '';
      case 'Badge':
        return `<span>${inner()}</span>`;
      case 'Tooltip':
        return `<span data-tip="${escapeHtml(known('tip'))}">${inner()}</span>`;
      case 'Update':
        return `<h2>${escapeHtml(known('label'))}</h2>${known('description') ? `<p>${escapeHtml(known('description'))}</p>` : ''}${inner()}`;
      case 'Latex':
        return `<span class="arithmatex">${text(inner())}</span>`;
      case 'Tree':
        return `<div>${inner()}</div>`;
      case 'Tree.Folder':
      case 'Tree.File':
        return `<p>${escapeHtml(known('name'))}</p>${inner()}`;
      default:
        return undefined;
    }
  }

  tabs(list, label, draw = (tab) => this.all(tab.children)) {
    return `<div data-f="tabs">${list
      .map((tab) => `<div data-f="tab" data-title="${escapeHtml(label(tab) ?? '')}">${draw(tab)}</div>`)
      .join('')}</div>`;
  }
}

const callout = (title, body) => `<div data-f="callout" data-title="${escapeHtml(title)}">${body}</div>`;
const card = (href, title, body) =>
  href
    ? `<a href="${escapeHtml(href)}"><p>${escapeHtml(title)}</p>${body}</a>`
    : `<div><p>${escapeHtml(title)}</p>${body}</div>`;
const text = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

function firstHeading(html) {
  const found = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  return found ? text(found[1]).trim() : null;
}

const titleCase = (name) =>
  name
    .replace(/[-_]+/g, ' ')
    .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())
    .trim();

// ---- each tool's own rules ----------------------------------------------------------------

const pages = new Map();
const nav = [];
const redirects = [];
const notes = {};
let base = '';
let filesRoot = root;
const publicRoots = [];

function add(source, address, front, page, extra = {}) {
  const html = page.draw();
  pages.set(source, {
    source,
    address,
    html,
    fallbackTitle:
      extra.title ?? front.title ?? firstHeading(html) ?? titleCase(posix.basename(source).replace(PAGE, '')),
    titleIsShown: extra.titleIsShown,
    description: extra.description,
    metaDescription: typeof front.description === 'string' ? front.description : undefined,
    needs: [...page.needs, ...(extra.needs ?? [])],
  });
}

function mintlify() {
  const config = JSON.parse(
    readFileSync([path.join(root, 'docs.json'), path.join(root, 'mint.json')].find(existsSync), 'utf8'),
  );
  const variables = config.variables ?? {};
  const all = files(root);
  const old = new Set();
  const listed = new Map();
  const group = '';

  // Only the first version and the first language are read; the others are other sites.
  const walk = (node, trail, current) => {
    if (typeof node === 'string') {
      const key = node.replace(/^\/|\/$/g, '');
      const source = [`${key}.mdx`, `${key}.md`].find((one) => all.includes(one));
      if (!source) return;
      if (!current) old.add(source);
      else {
        listed.set(source, true);
        nav.push({ source, label: '', trail, group });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const one of node) walk(one, trail, current);
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (typeof node.$ref === 'string') {
      const linked = readInside(path.resolve(root, node.$ref));
      const value = linked ? JSON.parse(linked) : null;
      if (value) walk(Array.isArray(value) ? value : { ...node, $ref: undefined, ...value }, trail, current);
      return;
    }
    const name = node.tab ?? node.anchor ?? node.dropdown ?? node.product ?? node.group;
    const next = name ? [...trail, name] : trail;
    if (typeof node.root === 'string') walk(node.root, next, current);
    for (const key of ['languages', 'versions'])
      for (const [at, one] of (node[key] ?? []).entries()) walk(one, next, current && at === 0);
    for (const key of ['products', 'tabs', 'dropdowns', 'anchors', 'groups', 'pages'])
      if (node[key]) walk(node[key], next, current);
  };
  walk(config.navigation, [], true);
  for (const source of listed.keys()) old.delete(source);

  // A folder whose listed pages all belong to an older version is that version.
  const topOld = new Set([...old].map((one) => posix.dirname(one)));
  for (const one of listed.keys()) topOld.delete(posix.dirname(one));
  const languages = new Set((config.navigation?.languages ?? []).slice(1).map((one) => one.language));

  const resolveFile = (from, at) =>
    from.startsWith('/')
      ? path.join(root, from)
      : path.resolve(path.dirname(path.join(root, posix.relative('', at))), from);
  for (const source of all) {
    if (
      !PAGE.test(source) ||
      /(^|\/)(snippets|_snippets|node_modules)\//.test(source) ||
      source.startsWith('.')
    )
      continue;
    if (
      /(^|\/)README\.mdx?$|^(CONTRIBUTING|LICENSE|AGENTS|CLAUDE|CHANGELOG|CODE_OF_CONDUCT|SECURITY)\.mdx?$/i.test(
        source,
      )
    )
      continue;
    if (old.has(source) || topOld.has(posix.dirname(source)) || languages.has(source.split('/')[0])) continue;
    const { data, body } = splitFront(readFileSync(path.join(root, source), 'utf8'));
    const filled = body.replace(/\{\{([\w-]+)\}\}/g, (whole, name) => variables[name] ?? whole);
    const page = new Page(source, filled, true, (from, at) =>
      resolveFile(from, path.isAbsolute(at) ? path.relative(root, at) : at),
    );
    const key = source.replace(PAGE, '');
    add(source, `/${key === 'index' ? '' : key}`, data, page, {
      titleIsShown: true,
      description: data.description,
      needs: [
        ...(data.openapi || data.api || data['openapi-schema']
          ? ['an API page made from a specification']
          : []),
        ...(data.url ? ['a page that is only a link'] : []),
        ...(data.mode === 'custom' || data.mode === 'frame' ? ["the project's own page layout"] : []),
      ],
    });
    pages.get(source).navLabel = data.sidebarTitle ?? data.title;
  }
  for (const one of nav)
    one.label = pages.get(one.source)?.navLabel ?? pages.get(one.source)?.fallbackTitle ?? '';
  for (const one of config.redirects ?? []) {
    const target = [...pages.values()].find(
      (page) => page.address === one.destination.replace(/#.*$/, '').replace(/(.)\/$/, '$1'),
    );
    if (target && !/[:*]/.test(one.source)) redirects.push([one.source, target.source]);
  }
  publicRoots.push(root);
}

function docusaurus() {
  const configFile = ['docusaurus.config.js', 'docusaurus.config.ts', 'docusaurus.config.mjs']
    .map((n) => path.join(root, n))
    .find(existsSync);
  const configText = readFileSync(configFile, 'utf8');
  const docsBlock = /\bdocs\s*:\s*\{([\s\S]*?)\n\s{8,}\}/.exec(configText)?.[1] ?? '';
  const setting = (key, from = docsBlock) =>
    new RegExp(`\\b${key}\\s*:\\s*['"\`]([^'"\`]*)['"\`]`).exec(from)?.[1];
  const docs = realpathSync(path.resolve(root, setting('path') ?? 'docs'));
  const route = (setting('routeBasePath') ?? 'docs').replace(/^\/|\/$/g, '');
  base = (setting('baseUrl', configText) ?? '/').replace(/\/$/, '');
  filesRoot = docs;
  publicRoots.push(path.join(root, 'static'));
  notes.versions = existsSync(path.join(root, 'versions.json'))
    ? JSON.parse(readFileSync(path.join(root, 'versions.json'), 'utf8'))
    : [];
  const strip = (name) =>
    /^\d{1,4}[-.]\d{1,2}/.test(name) ? name : name.replace(/^\d+\s*[-_.]+\s*(?=[^-_.\s])/, '');
  const byId = new Map();
  const info = new Map();
  const resolveFile = (from, at) =>
    from.startsWith('@site/')
      ? path.join(root, from.slice(6))
      : path.resolve(path.dirname(path.isAbsolute(at) ? at : path.join(docs, at)), from);

  for (const source of files(docs)) {
    if (!PAGE.test(source) || source.split('/').some((part) => part.startsWith('_'))) continue;
    if (/(^|\/)node_modules\//.test(source)) continue;
    const { data, body } = splitFront(readFileSync(path.join(docs, source), 'utf8'));
    if (data.draft === true) continue;
    const folders = posix.dirname(source) === '.' ? [] : posix.dirname(source).split('/').map(strip);
    const name = strip(posix.basename(source).replace(PAGE, ''));
    const id = data.id ?? name;
    const isIndex =
      /^(index|readme)$/i.test(name) || name.toLowerCase() === strip(folders.at(-1) ?? '').toLowerCase();
    let slug;
    if (data.slug)
      slug = String(data.slug).startsWith('/') ? data.slug : posix.join('/', ...folders, String(data.slug));
    else slug = posix.join('/', ...folders, isIndex && !data.id ? '' : String(id));
    const address = posix.join('/', route, slug).replace(/(.)\/$/, '$1');
    const page = new Page(source, body, true, resolveFile);
    add(source, address, data, page, {
      title: data.title ?? undefined,
      titleIsShown: Boolean(data.title) && !data.hide_title,
    });
    const title = pages.get(source).fallbackTitle;
    info.set(source, { data, title, folders, isIndex, name });
    byId.set([...folders, id].join('/'), source);
  }

  const label = (source) => String(info.get(source).data.sidebar_label ?? info.get(source).title);
  const category = (folder) => {
    for (const name of ['_category_.json', '_category_.yml', '_category_.yaml']) {
      const file = path.join(docs, folder, name);
      if (existsSync(file)) return YAML.parse(readFileSync(file, 'utf8')) ?? {};
    }
    return {};
  };
  /** A sidebar made from a folder: by position, then by name. */
  const autogenerated = (folder, trail, group) => {
    const here = [];
    const under = folder === '.' ? '' : `${folder}/`;
    const names = new Set();
    for (const source of info.keys()) {
      if (!source.startsWith(under)) continue;
      const rest = source.slice(under.length).split('/');
      if (rest.length > 1) names.add(rest[0]);
      else here.push({ name: rest[0], source, position: info.get(source).data.sidebar_position });
    }
    const number = (name) =>
      /^\d{1,4}[-.]\d{1,2}/.test(name) ? undefined : /^(\d+)\s*[-_.]+/.exec(name)?.[1];
    const items = [
      ...here.map((one) => ({ ...one, position: one.position ?? number(one.name) })),
      ...[...names].map((name) => {
        const settings = category(under + name);
        const index = [...info.keys()].find((s) => posix.dirname(s) === under + name && info.get(s).isIndex);
        return {
          name,
          folder: under + name,
          settings,
          index,
          position: settings.position ?? (index && info.get(index).data.sidebar_position) ?? number(name),
        };
      }),
    ];
    items.sort(
      (a, b) =>
        Number(a.position ?? Infinity) - Number(b.position ?? Infinity) || 0 || (a.name < b.name ? -1 : 1),
    );
    for (const item of items) {
      if (item.source) {
        if (trail.length && info.get(item.source).isIndex && trail.indexed === item.source) continue;
        nav.push({ source: item.source, label: label(item.source), trail: [...trail], group });
      } else {
        const title = item.settings.label ?? (item.index ? label(item.index) : strip(item.name));
        const next = [...trail, title];
        if (item.index && !item.settings.link) {
          next.indexed = item.index;
          nav.push({ source: item.index, label: title, trail: next, group });
        }
        autogenerated(item.folder, next, group);
      }
    }
  };
  const walk = (item, trail, group) => {
    if (typeof item === 'string') {
      const source = byId.get(item);
      if (source) nav.push({ source, label: label(source), trail, group });
    } else if (Array.isArray(item)) for (const one of item) walk(one, trail, group);
    else if (item?.type === 'doc' || item?.type === 'ref') {
      const source = byId.get(item.id);
      if (source) nav.push({ source, label: item.label ?? label(source), trail, group });
    } else if (item?.type === 'autogenerated') autogenerated(item.dirName, trail, group);
    else if (item?.type === 'category') {
      const source = item.link?.type === 'doc' && byId.get(item.link.id);
      if (source) nav.push({ source, label: item.label, trail: [...trail, item.label], group });
      walk(item.items, [...trail, item.label], group);
    } else if (item && typeof item === 'object' && !item.type)
      for (const [name, items] of Object.entries(item)) walk(items, [...trail, name], group);
  };
  const sidebarFile = ['sidebars.js', 'sidebars.ts', 'sidebars.mjs', 'sidebars.json']
    .map((n) => path.join(root, n))
    .find(existsSync);
  const sidebars = sidebarFile ? exported(readFileSync(sidebarFile, 'utf8')) : undefined;
  if (sidebars && sidebars !== UNKNOWN)
    for (const [group, items] of Object.entries(sidebars)) walk(items, [], group);
  else {
    if (sidebarFile) notes.sidebar = 'The sidebar file is code, so the folders were used.';
    autogenerated('.', [], '');
  }
}

function nextra() {
  const pagesRoot = ['content', 'src/content', 'pages', 'src/pages']
    .map((n) => path.join(root, n))
    .find(existsSync);
  filesRoot = pagesRoot;
  publicRoots.push(path.join(root, 'public'));
  nextraMath = /latex\s*:\s*true/.test(
    ['next.config.js', 'next.config.mjs', 'next.config.ts']
      .map((n) => readInside(path.join(root, n)) ?? '')
      .join(''),
  );
  const all = files(pagesRoot).filter((one) => PAGE.test(one));
  const resolveFile = (from, at) =>
    /^[@~]\//.test(from)
      ? path.join(root, from.slice(2))
      : path.resolve(path.dirname(path.isAbsolute(at) ? at : path.join(pagesRoot, at)), from);
  for (const source of all) {
    if (/(^|\/)(_|404\.|500\.)/.test(source) || source.startsWith('api/')) continue;
    const { data, body } = splitFront(readFileSync(path.join(pagesRoot, source), 'utf8'));
    const key = source.replace(PAGE, '').replace(/(^|\/)index$/, '');
    add(source, `/${key}`, data, new Page(source, body, true, resolveFile));
    const page = pages.get(source);
    page.navLabel = data.sidebarTitle ?? data.title ?? undefined;
  }
  const metaOf = (folder) => {
    for (const name of ['_meta.json', '_meta.js', '_meta.ts', '_meta.tsx', '_meta.mjs', '_meta.jsx']) {
      const text = readInside(path.join(pagesRoot, folder, name));
      if (text === null) continue;
      const value = name.endsWith('.json') ? JSON.parse(text) : exported(text);
      if (value === UNKNOWN || value === undefined)
        notes.meta = 'A _meta file is code, so its folder order was used.';
      else return value;
    }
    return {};
  };
  const walk = (folder, trail) => {
    const under = folder ? `${folder}/` : '';
    const names = new Set(
      [...pages.keys()]
        .filter((s) => s.startsWith(under))
        .map((s) => s.slice(under.length).split('/')[0].replace(PAGE, '')),
    );
    const meta = metaOf(folder);
    const order = [
      ...Object.keys(meta).filter((n) => names.has(n)),
      ...[...names]
        .filter((n) => !(n in meta))
        .sort((a, b) => (a === 'index' ? -1 : b === 'index' ? 1 : a.localeCompare(b))),
    ];
    const all = meta['*']?.display;
    for (const name of order) {
      const entry = meta[name];
      const shown = (typeof entry === 'object' ? entry?.display : undefined) ?? all;
      if (shown === 'hidden') continue;
      const title =
        typeof entry === 'string' ? entry : typeof entry?.title === 'string' ? entry.title : undefined;
      const source = [`${under}${name}.mdx`, `${under}${name}.md`].find((s) => pages.has(s));
      const isFolder = [...pages.keys()].some((s) => s.startsWith(`${under}${name}/`));
      const label = title ?? (source && pages.get(source).navLabel) ?? titleCase(name);
      const next = isFolder ? [...trail, label] : trail;
      if (source) nav.push({ source, label, trail: next, group: '' });
      if (isFolder) walk(under + name, next);
    }
  };
  walk('', []);
  const list = readInside(path.join(root, 'redirects.json'));
  if (list) {
    const parsed = JSON.parse(list);
    for (const one of Array.isArray(parsed) ? parsed : []) {
      const target = [...pages.values()].find(
        (page) => page.address === String(one.destination).replace(/#.*$/, ''),
      );
      if (target && !/[:*(]/.test(one.source)) redirects.push([one.source, target.source]);
    }
  }
}

/** GitBook's `{% name … %}` blocks, turned into the neutral HTML the other pages use. */
function gitbookBlocks(body, page, source) {
  const value = (rest, key) => new RegExp(`${key}\\s*=\\s*"([^"]*)"`).exec(rest)?.[1] ?? '';
  const known = new Set(
    'hint endhint tabs endtabs tab endtab code endcode stepper endstepper step endstep columns endcolumns column endcolumn content-ref endcontent-ref file endfile embed endembed include raw endraw updates endupdates update endupdate'.split(
      ' ',
    ),
  );
  let fence = null;
  let title = null;
  const out = [];
  let skipping = null;
  for (const line of body.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = null;
      out.push(line);
      continue;
    }
    if (mark) {
      fence = mark;
      if (title) {
        const [, lead, run, rest] = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
        out.push(`${lead}${run}${rest.trim() ? rest : 'text'} title="${title}"`);
        title = null;
      } else out.push(line);
      continue;
    }
    const tag = /^(\s*)\{%-?\s*([a-z-]+)\s*(.*?)\s*-?%\}\s*$/.exec(line);
    if (!tag) {
      if (skipping) continue;
      if (/\{%/.test(line.replace(/`[^`]*`/g, ''))) page.needs.add('a block tag inside a sentence ({% … %})');
      out.push(line);
      continue;
    }
    const [, lead, name, rest] = tag;
    if (skipping) {
      if (name === skipping) skipping = null;
      continue;
    }
    if (!known.has(name)) {
      page.needs.add(`the "${name}" block`);
      continue;
    }
    const html = (one) => out.push('', lead + one, '');
    if (name === 'code') title = value(rest, 'title') || null;
    else if (name === 'endcode' || name === 'raw' || name === 'endraw') continue;
    else if (name === 'hint') html('<div data-f="callout" data-title="">');
    else if (name === 'tabs') html('<div data-f="tabs">');
    else if (name === 'tab') html(`<div data-f="tab" data-title="${value(rest, 'title')}">`);
    else if (name === 'update') html(`<div><p>${value(rest, 'date')}</p>`);
    else if (name === 'embed') html(`<a data-embed href="${value(rest, 'url')}"></a>`);
    else if (name === 'endembed') continue;
    else if (name === 'content-ref') {
      html(`<a data-embed href="${value(rest, 'url')}"></a>`);
      skipping = 'endcontent-ref';
    } else if (name === 'file') html(`<a data-embed href="${value(rest, 'src')}"></a>`);
    else if (name === 'endfile') continue;
    else if (name === 'include') {
      const target = /"([^"]+)"/.exec(rest)?.[1] ?? '';
      const text =
        readInside(path.resolve(root, posix.dirname(source), target)) ??
        readInside(path.resolve(root, target.replace(/^\//, '')));
      if (text === null) page.needs.add('a missing include');
      else out.push('', gitbookBlocks(splitFront(text).body, page, source), '');
    } else html(name.startsWith('end') ? '</div>' : '<div>');
  }
  return out.join('\n');
}

function gitbook() {
  const setup = readInside(path.join(root, '.gitbook.yaml'));
  const summary = readFileSync(
    path.join(root, (setup && YAML.parse(setup)?.structure?.summary) || 'SUMMARY.md'),
    'utf8',
  );
  // HonKit is the open-source GitBook. It writes one .html file for each page.
  const honkit =
    existsSync(path.join(root, '_layouts')) ||
    existsSync(path.join(root, 'book.json')) ||
    existsSync(path.join(root, 'book.js'));
  notes.flavor = honkit ? 'HonKit' : 'GitBook';
  const seen = new Set();
  const tree = unified().use(remarkParse).use(remarkGfm).parse(summary);
  const walk = (list, trail) => {
    for (const item of list.children) {
      const link = item.children.find((c) => c.type === 'paragraph')?.children.find((c) => c.type === 'link');
      const words = item.children.find((c) => c.type === 'paragraph');
      const nested = item.children.filter((c) => c.type === 'list');
      const label = plain(link ?? words ?? { children: [] });
      const source = link && decodeURI(link.url.replace(/#.*$/, '')).replace(/^\.?\//, '');
      const next = nested.length ? [...trail, label] : trail;
      if (source && PAGE.test(source) && readInside(path.join(root, source)) !== null) {
        nav.push({ source, label, trail: next, group: '' });
        seen.add(source);
      }
      for (const one of nested) walk(one, next);
    }
  };
  const plain = (node) =>
    node.type === 'html' ? '' : (node.value ?? (node.children ?? []).map(plain).join(''));
  let trail = [];
  for (const node of tree.children) {
    if (node.type === 'heading' && node.depth > 1) trail = [plain(node).trim()];
    if (node.type === 'list') walk(node, trail);
  }
  for (const source of seen) {
    const { data, body } = splitFront(readFileSync(path.join(root, source), 'utf8'));
    const page = new Page(source, '', false, () => null);
    page.text = honkit ? body : gitbookBlocks(body, page, source);
    if (
      honkit &&
      /\{%(?!\s*(?:raw|endraw))|\{\{/.test(
        body.replace(/(`{3,})[\s\S]*?\1|`[^`\n]*`/g, '').replace(/\{%\s*raw[\s\S]*?endraw\s*%\}/g, ''),
      )
    )
      page.needs.add('a template ({% … %} or {{ … }})');
    if (honkit) page.text = body.replace(/\{%\s*(?:end)?raw\s*%\}/g, '');
    const key = source.replace(PAGE, '').replace(/(^|\/)README$/i, '');
    const address = honkit
      ? `/${key ? (/README\.md$/i.test(source) ? `${key}/index.html` : `${key}.html`) : ''}`
      : `/${key}`;
    add(source, address, data, page, {
      description: honkit ? undefined : data.description,
      title: undefined,
    });
  }
}

({ mintlify, docusaurus, nextra, gitbook })[tool]();
writeFileSync(
  outFile,
  JSON.stringify({
    tool,
    base,
    files: filesRoot,
    publicRoots,
    pages: [...pages.values()],
    nav: nav.map(({ trail, ...rest }) => ({ ...rest, trail: [...trail] })),
    redirects,
    notes,
  }),
);
