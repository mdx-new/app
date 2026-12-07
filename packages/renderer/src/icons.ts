/**
 * Icons by name: the design system's own set first, then the full Lucide set (ISC
 * licence). Write `lucide:name` to ask for Lucide's version specifically.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ICONS } from '@mdxnew/theme';
import { attributes } from './escape.ts';

const lucide = path.join(
  path.dirname(createRequire(import.meta.url).resolve('lucide-static/package.json')),
  'icons',
);
const cache = new Map<string, { viewBox: string; body: string; stroke: number } | null>();

function find(name: string) {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  let found: { viewBox: string; body: string; stroke: number } | null = null;
  const own = ICONS[name];
  const bare = name.replace(/^lucide:/, '');
  if (own && !name.startsWith('lucide:')) found = { viewBox: '0 0 16 16', body: own, stroke: 1.5 };
  else if (/^[a-z0-9-]+$/.test(bare)) {
    const file = path.join(lucide, `${bare}.svg`);
    const body = existsSync(file)
      ? /<svg[^>]*>([\s\S]*)<\/svg>/.exec(readFileSync(file, 'utf8'))?.[1]
      : undefined;
    if (body) found = { viewBox: '0 0 24 24', body: body.replace(/\s*\n\s*/g, ''), stroke: 2 };
  }
  cache.set(name, found);
  return found;
}

/** A project's own icon, already turned into a picture by the build. */
const isPicture = (name: string) => name.startsWith('data:image/svg+xml,');

export const hasIcon = (name: string) => isPicture(name) || find(name) !== null;

/** SVG markup for an icon, or an empty string when there is no such icon. */
export function iconSvg(
  name: string,
  options: { class?: string; label?: string; size?: number } = {},
): string {
  if (isPicture(name))
    return `<img${attributes({
      class: ['ds-icon', options.class].filter(Boolean).join(' '),
      src: name,
      alt: options.label ?? '',
      width: options.size,
      height: options.size,
    })}>`;
  const icon = find(name);
  if (!icon) return '';
  const accessibility = options.label
    ? { role: 'img', 'aria-label': options.label }
    : { 'aria-hidden': 'true' };
  return `<svg${attributes({
    class: ['ds-icon', options.class].filter(Boolean).join(' '),
    viewBox: icon.viewBox,
    width: options.size,
    height: options.size,
    'stroke-width': icon.stroke,
    ...accessibility,
  })}>${icon.body}</svg>`;
}
