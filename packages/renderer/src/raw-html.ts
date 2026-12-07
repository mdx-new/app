/**
 * Raw HTML written inside a Markdown page. It is not filtered: it is taken apart and
 * rebuilt from an allow-list, so nothing outside the list can survive. Open and close
 * tags may arrive in separate pieces, so a running stack keeps them balanced.
 */
import { SAFE_HTML_ATTRIBUTES, SAFE_HTML_TAGS } from '@mdxnew/content-model';
import { attributes, safeUrl } from './escape.ts';

export const VOID_TAGS = new Set(['br', 'hr', 'img', 'source', 'wbr', 'col']);

const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/gi;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** Final attributes for a tag, whether it came from raw HTML or from MDX. */
export function tagAttributes(tag: string, values: Record<string, string | number | boolean>): string {
  const out: Record<string, string | number | boolean> = {};
  for (const [name, value] of Object.entries(values)) {
    if (!SAFE_HTML_ATTRIBUTES.has(name) && !/^(data|aria)-[\w-]+$/.test(name)) continue;
    out[name] = ['href', 'src', 'poster', 'cite'].includes(name) ? safeUrl(String(value)) : value;
  }
  if (tag === 'a' && out.target) out.rel = 'noopener noreferrer';
  if (tag === 'iframe') {
    // Embeds (videos, demos) must be secure web pages, and run boxed in.
    if (!/^https:\/\//i.test(String(out.src ?? ''))) delete out.src;
    out.sandbox = 'allow-scripts allow-same-origin allow-popups allow-presentation';
    out.loading = 'lazy';
  }
  return attributes(out);
}

export class RawHtml {
  private readonly open: string[] = [];
  private floor = 0;

  clean(html: string): string {
    let out = '';
    let last = 0;
    for (const match of html.matchAll(TOKEN)) {
      out += text(html.slice(last, match.index));
      last = match.index + match[0].length;
      const [, , closing, rawName, rawAttributes = '', selfClosed] = match;
      const name = rawName?.toLowerCase();
      if (!name || !SAFE_HTML_TAGS.has(name)) continue;
      if (closing) out += this.close(name);
      else {
        const values: Record<string, string | boolean> = {};
        for (const [, key, double, single, bare] of rawAttributes.matchAll(ATTRIBUTE)) {
          const value = double ?? single ?? bare;
          values[key!.toLowerCase()] = value === undefined ? true : decodeEntities(value);
        }
        out += `<${name}${tagAttributes(name, values)}>`;
        if (VOID_TAGS.has(name)) continue;
        if (selfClosed) out += `</${name}>`;
        else this.open.push(name);
      }
    }
    return out + text(html.slice(last));
  }

  /** Renders a section whose tags must all be closed before it ends, such as a tab panel. */
  scope(render: () => string): string {
    const previous = this.floor;
    this.floor = this.open.length;
    let out = render();
    while (this.open.length > this.floor) out += `</${this.open.pop()}>`;
    this.floor = previous;
    return out;
  }

  private close(name: string): string {
    const at = this.open.lastIndexOf(name);
    if (at < this.floor) return ''; // never opened here, so ignore it
    let out = '';
    while (this.open.length > at) out += `</${this.open.pop()}>`;
    return out;
  }
}

function text(value: string): string {
  return value
    .replace(/&(?!(#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':' };
  return value.replace(/&(#x?[\da-f]+|[a-z]+);?/gi, (whole, entity: string) => {
    if (!entity.startsWith('#')) return named[entity.toLowerCase()] ?? whole;
    const code = Number.parseInt(entity.slice(entity[1] === 'x' ? 2 : 1), entity[1] === 'x' ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}
