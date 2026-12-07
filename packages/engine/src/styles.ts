/**
 * Tailwind utility classes, made only for the class names the project actually uses,
 * and coloured by the same theme tokens as the rest of the site.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

const COLORS = [
  'bg',
  'surface',
  'surface-hover',
  'border',
  'border-strong',
  'text',
  'text-2',
  'text-3',
  'ink',
  'on-ink',
  'accent',
  'accent-subtle',
  'success',
  'warning',
  'danger',
  'info',
];

const INPUT = `
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/utilities.css" layer(utilities);
@custom-variant dark {
  &:where([data-theme="dark"] *) { @slot; }
  @media (prefers-color-scheme: dark) { &:where(:root:not([data-theme="light"]) *) { @slot; } }
}
@theme inline reference {
  ${COLORS.map((name) => `--color-${name}: var(--${name});`).join('\n  ')}
  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
}
`;

export async function utilityCss(candidates: Iterable<string>): Promise<string> {
  const list = [...new Set(candidates)].filter(Boolean);
  if (!list.length) return '';
  const { compile } = await import('tailwindcss');
  const compiler = await compile(INPUT, {
    loadStylesheet: async (id, base) => {
      const file = require.resolve(id);
      return { path: file, base: path.dirname(file) || base, content: readFileSync(file, 'utf8') };
    },
  });
  const css = compiler.build(list);
  // Nothing matched: do not ship an empty theme.
  return /@layer utilities\s*\{[\s\S]*\{/.test(css) ? css : '';
}
