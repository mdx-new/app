/**
 * The look of published sites and of the dashboard. Styles and fonts live in assets/
 * (copied from the design system in design/); this file assembles them and applies a
 * project's theme.json on top.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Theme } from '@mdxnew/content-model';
import { contrast } from './color.ts';
import { brandPalette } from './palette.ts';
import { type Palette, PRESETS } from './presets.ts';

export { contrast } from './color.ts';
export { ICONS } from './icons.ts';
export { type BrandInput, brandPalette } from './palette.ts';
export { PRESETS } from './presets.ts';

const assetsDir = fileURLToPath(new URL('../assets/', import.meta.url));
const read = (name: string) => readFileSync(`${assetsDir}${name}`, 'utf8');

/** Every font that ships with the theme. */
export const FONTS_DIR = `${assetsDir}fonts`;

const FAMILIES = {
  atkinson: [
    'AtkinsonHyperlegibleNext.woff2',
    'AtkinsonHyperlegibleNext-Ext.woff2',
    'AtkinsonHyperlegibleNext-Italic.woff2',
    'LICENSE-AtkinsonHyperlegibleNext-OFL.txt',
  ],
  commitMono: ['CommitMono-Regular.woff2', 'LICENSE-CommitMono-OFL.txt'],
  sourceSerif: ['SourceSerif4.woff2', 'SourceSerif4-Italic.woff2', 'LICENSE-SourceSerif4-OFL.txt'],
  // The default: Geist for text, Geist Serif for headings, Geist Mono for code.
  geist: [
    'Geist-Latin.woff2',
    'Geist-Ext.woff2',
    'GeistSerif-Latin.woff2',
    'GeistMono-Latin.woff2',
    'GeistMono-Ext.woff2',
    'LICENSE-Geist-OFL.txt',
  ],
};

const usesSourceSerif = (theme: Theme) =>
  theme.font === 'editorial' || (!theme.font && PRESETS[theme.preset].headingFont !== undefined);

/**
 * The brand typefaces are used unless the theme picks another voice. "editorial" counts
 * too: its serif is for reading, while buttons and navigation stay in Geist.
 */
const usesGeist = (theme: Theme) => !theme.font || theme.font === 'geist' || theme.font === 'editorial';

/**
 * The font files a site publishes. A browser downloads only the ones a page really uses;
 * leaving the others out keeps the published folder small.
 */
export function fontFiles(theme: Theme): { name: string; path: string }[] {
  const names = [
    ...(usesGeist(theme) ? FAMILIES.geist : []),
    ...(theme.font === 'clear' ? [...FAMILIES.atkinson, ...FAMILIES.commitMono] : []),
    ...(usesSourceSerif(theme) ? FAMILIES.sourceSerif : []),
  ];
  return names.map((name) => ({ name, path: `${assetsDir}fonts/${name}` }));
}

/**
 * The fonts worth fetching before the stylesheet asks for them: the ones the first screen
 * is set in. A project that brings its own fonts decides this for itself.
 */
export function preloadFonts(theme: Theme): string[] {
  if (theme.fonts?.body) return [];
  if (theme.font === 'editorial') return ['SourceSerif4.woff2'];
  if (theme.font === 'clear') return ['AtkinsonHyperlegibleNext.woff2'];
  if (!usesGeist(theme)) return [];
  const heading = theme.fonts?.heading || usesSourceSerif(theme) ? [] : ['GeistSerif-Latin.woff2'];
  return ['Geist-Latin.woff2', ...heading];
}

/** Fonts are served next to the stylesheet. */
const tokens = () => read('tokens.css').replaceAll('url("../fonts/', 'url("fonts/');

/** Everything the dashboard needs. */
export function appCss(): string {
  return [tokens(), read('base.css'), read('components.css'), read('layouts.css')].join('\n');
}

/**
 * The stylesheet of a published site. It sits in a cascade layer so that utility
 * classes (and the project's own CSS) always win over it without !important.
 */
export function siteCss(theme: Theme, fonts: FontUrls = {}): string {
  const styles = [
    tokens(),
    read('base.css'),
    read('components.css'),
    read('site.css'),
    themeCss(theme, fonts),
  ];
  return `@layer theme, ds, utilities;\n@layer ds {\n${styles.join('\n')}\n}\n`;
}

export type FontRole = 'body' | 'heading' | 'mono';
/** Where each of the project's own font files can be fetched, relative to the stylesheet. */
export type FontUrls = Partial<Record<FontRole, string>>;

/** The page background each look uses when it does not set its own. */
const DEFAULT_BACKGROUND = { light: '#F6F7F8', dark: '#0D0D0F' };

/** The preset's colours, or a scheme generated from the project's own brand choices. */
function colours(theme: Theme): { light: Partial<Palette>; dark: Partial<Palette> } {
  const preset = PRESETS[theme.preset];
  if (!theme.brand && !theme.temperature && !theme.surface) return preset;
  return brandPalette({
    brand: theme.brand ?? preset.light.accent ?? '#0896D4',
    temperature: theme.temperature ?? (theme.preset === 'meadow' ? 'warm' : 'cool'),
    surface: theme.surface ?? (theme.preset === 'graphite' ? 'flat' : 'paper'),
  });
}

/**
 * Warnings about a custom accent colour. It is used for links and small labels, so it
 * must stand out from the page enough to be read (WCAG asks for a ratio of 4.5).
 */
export function accentProblems(theme: Theme): string[] {
  if (!theme.accent) return [];
  return (['light', 'dark'] as const).flatMap((mode) => {
    const accent = theme.accent![mode];
    if (!accent) return [];
    const ratio = contrast(accent, colours(theme)[mode].bg ?? DEFAULT_BACKGROUND[mode]);
    if (ratio >= 4.5) return [];
    const direction = mode === 'light' ? 'darker' : 'lighter';
    return [
      `The ${mode} accent ${accent} is hard to read on the page (contrast ${ratio.toFixed(1)}, 4.5 is needed). Pick a ${direction} shade.`,
    ];
  });
}

/** Corner sizes: four steps for boxes, and the shape of buttons and chips. */
const RADII = {
  square: { steps: [2, 3, 4, 5, 6], control: '4px' },
  soft: { steps: [4, 6, 8, 12, 16], control: '8px' },
  round: { steps: [8, 10, 14, 18, 24], control: '999px' },
} as const;

const SYSTEM_SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SYSTEM_SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
const SYSTEM_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Faces other than Geist Serif have real bold weights, which suit their headings better. */
const STURDY_HEADINGS = '--fw-heading: 650;';

/** What each `font` choice changes. "geist" is the default and changes nothing. */
const VOICES: Record<NonNullable<Theme['font']>, string> = {
  // Atkinson Hyperlegible, drawn so that similar letters are easy to tell apart.
  clear: `--font-sans: "Atkinson Hyperlegible Next", "Atkinson Fallback", ${SYSTEM_SANS}; --font-heading: var(--font-sans); --font-mono: "Commit Mono", ${SYSTEM_MONO}; --type-body: 1.0625rem; ${STURDY_HEADINGS}`,
  // A serif for reading and headings; code uses the computer's own font to stay light.
  editorial: `--font-prose: "Source Serif 4", ${SYSTEM_SERIF}; --font-heading: var(--font-prose); --font-mono: ${SYSTEM_MONO}; --type-body: 1.15625rem; ${STURDY_HEADINGS}`,
  geist: '',
  system: `--font-sans: ${SYSTEM_SANS}; --font-heading: var(--font-sans); --font-mono: ${SYSTEM_MONO}; ${STURDY_HEADINGS}`,
  serif: `--font-sans: ${SYSTEM_SERIF}; --font-heading: var(--font-sans); --font-mono: ${SYSTEM_MONO}; ${STURDY_HEADINGS}`,
};

const COMPACT = '--gap-block: 0.7em; --gap-h2: 40px; --gap-h3: 28px; --nav-row: 28px; --lh-prose: 1.5;';

/** The settings of theme.json, written as CSS. */
export function themeCss(theme: Theme, fonts: FontUrls = {}): string {
  const preset = PRESETS[theme.preset];
  const rules: string[] = [];
  for (const [role, url] of Object.entries(fonts)) {
    rules.push(`@font-face { font-family: "Docs ${role}"; src: url("${url}"); font-display: swap; }`);
  }

  const scheme = colours(theme);
  const light: Partial<Palette> = { ...scheme.light };
  const dark: Partial<Palette> = { ...scheme.dark };
  if (theme.accent) {
    Object.assign(light, accentVariables(theme.accent.light, 'light'));
    Object.assign(
      dark,
      accentVariables(theme.accent.dark ?? `color-mix(in srgb, ${theme.accent.light} 62%, white)`, 'dark'),
    );
  }
  // Focus rings and markers follow whatever accent the theme ends up with.
  const declarations = (palette: Partial<Palette>) =>
    Object.entries(palette.accent ? { ...palette, highlight: 'var(--accent)' } : palette)
      .map(([name, value]) => `--${name}: ${value};`)
      .join(' ');
  if (Object.keys(light).length) rules.push(`:root, [data-theme="light"] { ${declarations(light)} }`);
  if (Object.keys(dark).length) {
    rules.push(`[data-theme="dark"] { ${declarations(dark)} }`);
    rules.push(
      `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${declarations(dark)} } }`,
    );
  }

  const root: string[] = [];
  const radius = theme.radius ?? preset.radius;
  if (radius) {
    const { steps, control } = RADII[radius];
    const [xs, sm, md, lg, xl] = steps;
    root.push(
      `--r-xs: ${xs}px; --r-sm: ${sm}px; --r-md: ${md}px; --r-lg: ${lg}px; --r-xl: ${xl}px; --r-control: ${control};`,
    );
  }
  if (theme.font) root.push(VOICES[theme.font]);
  // A font the project chose beats the one that comes with the preset.
  else if (!fonts.body && preset.headingFont)
    root.push(`--font-heading: ${preset.headingFont}; ${STURDY_HEADINGS}`);
  if (fonts.body) root.push(`--font-sans: "Docs body", ${SYSTEM_SANS}; --font-prose: var(--font-sans);`);
  // A project's own body font also sets its headings, unless it names a heading font too.
  if (fonts.body && !fonts.heading) root.push(`--font-heading: var(--font-sans); ${STURDY_HEADINGS}`);
  if (fonts.heading) root.push(`--font-heading: "Docs heading", ${SYSTEM_SANS}; ${STURDY_HEADINGS}`);
  if (fonts.mono) root.push(`--font-mono: "Docs mono", ${SYSTEM_MONO};`);
  if (theme.fontSize) root.push(`--type-body: ${theme.fontSize / 16}rem;`);
  if (theme.headingWeight)
    root.push(`--fw-heading: ${theme.headingWeight}; --fw-bold: ${theme.headingWeight};`);
  if (theme.readingWidth) root.push(`--reading-max: ${theme.readingWidth / 16}rem;`);
  if (theme.density === 'compact') root.push(COMPACT);
  const declared = root.filter(Boolean);
  if (declared.length) rules.push(`:root { ${declared.join(' ')} }`);

  if ((theme.callouts ?? preset.callouts) === 'bar')
    rules.push(
      '.ds-callout { border-width: 0 0 0 3px; border-radius: 0 var(--r-sm) var(--r-sm) 0; background: transparent; }',
    );
  if (theme.numbering)
    rules.push(
      '.dx-article .ds-prose { counter-reset: section; }',
      '.dx-article .ds-prose > h2 { counter-increment: section; counter-reset: subsection; }',
      '.dx-article .ds-prose > h2::before { content: counter(section) ". "; color: var(--text-3); }',
      '.dx-article .ds-prose > h3 { counter-increment: subsection; }',
      '.dx-article .ds-prose > h3::before { content: counter(section) "." counter(subsection) " "; color: var(--text-3); }',
      '.dx-toc-links { counter-reset: section; }',
      '.dx-toc-links a:not(.sub) { counter-increment: section; counter-reset: subsection; }',
      '.dx-toc-links a:not(.sub)::before { content: counter(section) ". "; }',
      '.dx-toc-links a.sub { counter-increment: subsection; }',
      '.dx-toc-links a.sub::before { content: counter(section) "." counter(subsection) " "; }',
    );
  // Only on wide screens: on a phone the same element is the menu, which must keep working.
  if (theme.sidebar === false) {
    rules.push(
      '@media (min-width: 1024px) { .dx-side { display: none; } .dx-grid, .dx-grid--api, .dx-grid--wide { grid-template-columns: minmax(0, 1fr); } }',
      // Without the sidebar the text column sits in the middle of the space that is left.
      '@media (min-width: 1024px) { .dx-grid:not(.dx-grid--wide, .dx-grid--api) > .dx-main { width: 100%; max-width: var(--reading-max); justify-self: center; } }',
      '@media (min-width: 1280px) { .dx-grid:not(.dx-grid--wide, .dx-grid--plain, .dx-grid--api) { grid-template-columns: minmax(0, 1fr) var(--toc-w); } }',
    );
  }
  if (theme.toc === false) rules.push('.dx-toc, .dx-toc-inline { display: none !important; }');
  return rules.join('\n');
}

function accentVariables(accent: string, mode: 'light' | 'dark'): Partial<Palette> {
  const towards = mode === 'light' ? 'black' : 'white';
  // Text on a filled accent: whichever of dark or white reads better. A mixed colour
  // (the default dark accent) is always light.
  const hex = /^#[0-9a-f]{6}$/i.test(accent);
  const text = !hex || contrast(accent, '#16150F') > contrast(accent, '#FFFFFF') ? '#16150F' : '#FFFFFF';
  return {
    accent,
    'accent-hover': `color-mix(in srgb, ${accent} 85%, ${towards})`,
    'accent-subtle': `color-mix(in srgb, ${accent} ${mode === 'light' ? 8 : 14}%, transparent)`,
    'accent-border': `color-mix(in srgb, ${accent} 36%, transparent)`,
    'on-accent': text,
  };
}
