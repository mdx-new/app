/**
 * The look of published sites and of the dashboard. Styles and fonts live in assets/
 * (copied from the design system); this file assembles them and applies a project's
 * theme.json on top, with live WCAG contrast verification and auto-fix helpers.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Theme, ThemePaletteOverrides } from '@mdxnew/content-model';
import { contrast, readable, toOklch } from './color.ts';
import { brandPalette } from './palette.ts';
import { type Palette, PRESETS } from './presets.ts';

export { contrast } from './color.ts';
export { ICONS } from './icons.ts';
export { type BrandInput, brandPalette } from './palette.ts';
export { PRESETS, type PresetName } from './presets.ts';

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
  theme.font === 'editorial' ||
  (!theme.font &&
    (PRESETS[theme.preset].headingFont?.includes('Source Serif 4') ||
      PRESETS[theme.preset].bodyFont?.includes('Source Serif 4')));

const usesGeist = (theme: Theme) =>
  !theme.font || theme.font === 'geist' || theme.font === 'editorial' || theme.font === 'mono';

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
  if (theme.fonts?.body || theme.fontFamily?.body) return [];
  if (
    theme.font === 'editorial' ||
    (!theme.font && PRESETS[theme.preset].bodyFont?.includes('Source Serif 4'))
  )
    return ['SourceSerif4.woff2'];
  if (theme.font === 'clear') return ['AtkinsonHyperlegibleNext.woff2'];
  if (theme.font === 'mono') return ['GeistMono-Latin.woff2'];
  if (!usesGeist(theme)) return [];
  const heading =
    theme.fonts?.heading || theme.fontFamily?.heading || PRESETS[theme.preset].headingFont
      ? []
      : ['GeistSerif-Latin.woff2'];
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

/** Default light & dark base values from the signature Proof palette. */
const PROOF_DEFAULTS = {
  light: {
    bg: '#F6F7F8',
    surface: '#FFFFFF',
    text: '#181C25',
    'text-2': '#4A5161',
    accent: '#06688F',
  },
  dark: {
    bg: '#0D0D0F',
    surface: '#141418',
    text: '#F2F3F7',
    'text-2': '#A4A9B6',
    accent: '#7CA3F2',
  },
} as const;

/** The preset's colours, or a scheme generated from the project's own brand choices. */
function colours(theme: Theme): { light: Partial<Palette>; dark: Partial<Palette> } {
  const preset = PRESETS[theme.preset];
  if (!theme.brand && !theme.temperature && !theme.surface) return preset;
  return brandPalette({
    brand: theme.brand ?? preset.light.accent ?? '#0896D4',
    temperature:
      theme.temperature ?? (theme.preset === 'meadow' || theme.preset === 'editorial' ? 'warm' : 'cool'),
    surface: theme.surface ?? (theme.preset === 'graphite' || theme.preset === 'minimal' ? 'flat' : 'paper'),
  });
}

function bestOnColor(fill: string): string {
  return contrast(fill, '#111111') > contrast(fill, '#FFFFFF') ? '#111111' : '#FFFFFF';
}

function applyPaletteOverrides(
  base: Partial<Palette>,
  overrides: ThemePaletteOverrides | undefined,
  mode: 'light' | 'dark',
): Partial<Palette> {
  if (!overrides) return base;
  const out: Partial<Palette> = { ...base };
  const towards = mode === 'light' ? 'black' : 'white';
  if (overrides.bg) out.bg = overrides.bg;
  if (overrides.bgInset) out['bg-inset'] = overrides.bgInset;
  if (overrides.surface) {
    out.surface = overrides.surface;
    out['surface-hover'] = `color-mix(in srgb, ${overrides.surface} 94%, ${towards})`;
    out['surface-active'] = `color-mix(in srgb, ${overrides.surface} 88%, ${towards})`;
  }
  if (overrides.text) out.text = overrides.text;
  if (overrides.textMuted) {
    out['text-2'] = overrides.textMuted;
    out['text-3'] = overrides.textMuted;
  }
  if (overrides.border) {
    out.border = overrides.border;
    out['border-strong'] = `color-mix(in srgb, ${overrides.border} 82%, ${towards})`;
    out['control-border'] = `color-mix(in srgb, ${overrides.border} 72%, ${towards})`;
  }
  if (overrides.codeBg) out['code-bg'] = overrides.codeBg;
  if (overrides.ink) {
    out.ink = overrides.ink;
    out['ink-hover'] = `color-mix(in srgb, ${overrides.ink} 86%, ${towards})`;
    out['on-ink'] = bestOnColor(overrides.ink);
  }
  if (overrides.accent) {
    Object.assign(out, accentVariables(overrides.accent, mode));
  }
  return out;
}

/** Effective light and dark palettes including preset, brand, accent, and granular overrides. */
function effectivePalettes(theme: Theme): { light: Partial<Palette>; dark: Partial<Palette> } {
  const scheme = colours(theme);
  let light: Partial<Palette> = { ...scheme.light };
  let dark: Partial<Palette> = { ...scheme.dark };

  if (theme.accent) {
    Object.assign(light, accentVariables(theme.accent.light, 'light'));
    Object.assign(
      dark,
      accentVariables(theme.accent.dark ?? `color-mix(in srgb, ${theme.accent.light} 62%, white)`, 'dark'),
    );
  }

  light = applyPaletteOverrides(light, theme.colors?.light, 'light');
  dark = applyPaletteOverrides(dark, theme.colors?.dark, 'dark');
  return { light, dark };
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Warnings about custom colours that fall below WCAG AA (4.5:1) against their page or
 * card background. Checks accent, body text, and muted text in both light and dark modes.
 */
export function accentProblems(theme: Theme): string[] {
  const palettes = effectivePalettes(theme);
  const warnings: string[] = [];

  for (const mode of ['light', 'dark'] as const) {
    const p = palettes[mode];
    const defaults = PROOF_DEFAULTS[mode];
    const bg = p.bg && HEX.test(p.bg) ? p.bg : defaults.bg;
    const surface = p.surface && HEX.test(p.surface) ? p.surface : defaults.surface;
    const direction = mode === 'light' ? 'darker' : 'lighter';

    const accentHex = theme.colors?.[mode]?.accent ?? theme.accent?.[mode];
    if (accentHex && HEX.test(accentHex)) {
      const ratio = Math.min(contrast(accentHex, bg), contrast(accentHex, surface));
      if (ratio < 4.5) {
        warnings.push(
          `The ${mode} accent ${accentHex} is hard to read on the page (contrast ${ratio.toFixed(1)}, 4.5 is needed). Pick a ${direction} shade.`,
        );
      }
    }

    const customText = theme.colors?.[mode]?.text;
    const effectiveText = customText ?? (p.text && HEX.test(p.text) ? p.text : defaults.text);
    if (
      (customText || theme.colors?.[mode]?.bg || theme.colors?.[mode]?.surface) &&
      HEX.test(effectiveText)
    ) {
      const ratio = Math.min(contrast(effectiveText, bg), contrast(effectiveText, surface));
      if (ratio < 4.5) {
        warnings.push(
          `The ${mode} body text ${effectiveText} is hard to read on the page (contrast ${ratio.toFixed(1)}, 4.5 is needed). Pick a ${direction} text colour.`,
        );
      }
    }

    const customMuted = theme.colors?.[mode]?.textMuted;
    if (customMuted && HEX.test(customMuted)) {
      const ratio = Math.min(contrast(customMuted, bg), contrast(customMuted, surface));
      if (ratio < 4.5) {
        warnings.push(
          `The ${mode} muted text ${customMuted} is hard to read on the page (contrast ${ratio.toFixed(1)}, 4.5 is needed). Pick a ${direction} shade.`,
        );
      }
    }
  }

  return warnings;
}

/**
 * Returns a copy of `theme` with any failing custom accent, text, or muted text colours
 * nudged along OKLCH lightness until every pair reaches WCAG AA (>= 4.6:1), preserving hue.
 */
export function fixThemeContrast(theme: Theme): Theme {
  const palettes = effectivePalettes(theme);
  const next: Theme = structuredClone(theme);

  for (const mode of ['light', 'dark'] as const) {
    const p = palettes[mode];
    const defaults = PROOF_DEFAULTS[mode];
    const bg = p.bg && HEX.test(p.bg) ? p.bg : defaults.bg;
    const surface = p.surface && HEX.test(p.surface) ? p.surface : defaults.surface;
    const backgrounds = [bg, surface];
    const towards: 'darker' | 'lighter' = mode === 'light' ? 'darker' : 'lighter';

    const fixColor = (hex: string, target = 4.6): string => {
      if (backgrounds.every((b) => contrast(hex, b) >= 4.5)) return hex;
      const adjusted = readable(toOklch(hex), backgrounds, target, towards);
      if (backgrounds.every((b) => contrast(adjusted, b) >= 4.5)) return adjusted;
      // Fallback to the opposite direction if a user set a dark background in light mode (or vice versa).
      const opposite = towards === 'darker' ? 'lighter' : 'darker';
      return readable(toOklch(hex), backgrounds, target, opposite);
    };

    if (next.accent?.[mode] && HEX.test(next.accent[mode]!)) {
      const fixed = fixColor(next.accent[mode]!);
      if (mode === 'light') next.accent.light = fixed;
      else next.accent.dark = fixed;
    }

    const overrides = next.colors?.[mode];
    if (overrides?.accent && HEX.test(overrides.accent)) {
      overrides.accent = fixColor(overrides.accent);
    }
    if (overrides?.text && HEX.test(overrides.text)) {
      overrides.text = fixColor(overrides.text, 7.0);
    } else if (overrides && (overrides.bg || overrides.surface)) {
      const effectiveText = p.text && HEX.test(p.text) ? p.text : defaults.text;
      if (backgrounds.some((b) => contrast(effectiveText, b) < 4.5)) {
        overrides.text = fixColor(effectiveText, 7.0);
      }
    }
    if (overrides?.textMuted && HEX.test(overrides.textMuted)) {
      overrides.textMuted = fixColor(overrides.textMuted, 4.6);
    }
  }

  return next;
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

const STURDY_HEADINGS = '--fw-heading: 650;';

/** What each `font` choice changes. "geist" is the default and changes nothing. */
const VOICES: Record<NonNullable<Theme['font']>, string> = {
  clear: `--font-sans: "Atkinson Hyperlegible Next", "Atkinson Fallback", ${SYSTEM_SANS}; --font-heading: var(--font-sans); --font-mono: "Commit Mono", ${SYSTEM_MONO}; --type-body: 1.0625rem; ${STURDY_HEADINGS}`,
  editorial: `--font-prose: "Source Serif 4", ${SYSTEM_SERIF}; --font-heading: var(--font-prose); --font-mono: ${SYSTEM_MONO}; --type-body: 1.15625rem; ${STURDY_HEADINGS}`,
  geist: '',
  system: `--font-sans: ${SYSTEM_SANS}; --font-heading: var(--font-sans); --font-mono: ${SYSTEM_MONO}; ${STURDY_HEADINGS}`,
  serif: `--font-sans: ${SYSTEM_SERIF}; --font-heading: var(--font-sans); --font-mono: ${SYSTEM_MONO}; ${STURDY_HEADINGS}`,
  mono: `--font-sans: "Geist Mono", ${SYSTEM_MONO}; --font-prose: var(--font-sans); --font-heading: var(--font-sans); --font-mono: "Geist Mono", ${SYSTEM_MONO}; ${STURDY_HEADINGS}`,
};

const COMPACT = '--gap-block: 0.7em; --gap-h2: 40px; --gap-h3: 28px; --nav-row: 28px; --lh-prose: 1.5;';
const AIRY = '--gap-block: 1.35em; --gap-h2: 64px; --gap-h3: 44px; --nav-row: 36px; --lh-prose: 1.8;';

/** Strips dangerous CSS constructs (external @import, script urls, tags) from customCss. */
export function sanitizeCustomCss(css: string): string {
  return css
    .replace(/[<>]/g, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*(['"]?)\s*(?:javascript|vbscript|data):[^)]*\)/gi, '')
    .replace(/(?:behavior|-moz-binding)\s*:[^;{}]*;?/gi, '')
    .trim();
}

/** Formats a validated custom font family string safely for CSS declarations. */
function cssFontValue(name: string, fallback: string): string {
  const cleaned = name.trim();
  if (!cleaned) return fallback;
  return cleaned.includes(',') ? cleaned : `"${cleaned.replace(/["\\]/g, '')}", ${fallback}`;
}

/** The settings of theme.json, written as CSS. */
export function themeCss(theme: Theme, fonts: FontUrls = {}): string {
  const preset = PRESETS[theme.preset];
  const rules: string[] = [];
  for (const [role, url] of Object.entries(fonts)) {
    rules.push(`@font-face { font-family: "Docs ${role}"; src: url("${url}"); font-display: swap; }`);
  }

  const { light, dark } = effectivePalettes(theme);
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
  if (theme.radiusPx !== undefined) {
    const r = theme.radiusPx;
    const xs = Math.max(0, Math.round(r * 0.35));
    const sm = Math.max(0, Math.round(r * 0.6));
    const md = r;
    const lg = Math.round(r * 1.35);
    const xl = Math.round(r * 1.75);
    root.push(
      `--r-xs: ${xs}px; --r-sm: ${sm}px; --r-md: ${md}px; --r-lg: ${lg}px; --r-xl: ${xl}px; --r-control: ${r >= 18 ? '999px' : `${r}px`};`,
    );
  } else {
    const radius = theme.radius ?? preset.radius;
    if (radius) {
      const { steps, control } = RADII[radius];
      const [xs, sm, md, lg, xl] = steps;
      root.push(
        `--r-xs: ${xs}px; --r-sm: ${sm}px; --r-md: ${md}px; --r-lg: ${lg}px; --r-xl: ${xl}px; --r-control: ${control};`,
      );
    }
  }

  if (theme.font) root.push(VOICES[theme.font]);
  else {
    if (!fonts.body && preset.bodyFont) root.push(`--font-prose: ${preset.bodyFont};`);
    if (!fonts.body && preset.headingFont)
      root.push(`--font-heading: ${preset.headingFont}; ${STURDY_HEADINGS}`);
  }

  if (theme.fontFamily?.body) {
    const v = cssFontValue(theme.fontFamily.body, SYSTEM_SANS);
    root.push(`--font-sans: ${v}; --font-prose: ${v};`);
    if (!theme.fontFamily.heading && !fonts.heading) root.push(`--font-heading: ${v}; ${STURDY_HEADINGS}`);
  }
  if (theme.fontFamily?.heading) {
    root.push(`--font-heading: ${cssFontValue(theme.fontFamily.heading, SYSTEM_SANS)}; ${STURDY_HEADINGS}`);
  }
  if (theme.fontFamily?.mono) {
    root.push(`--font-mono: ${cssFontValue(theme.fontFamily.mono, SYSTEM_MONO)};`);
  }

  if (fonts.body) root.push(`--font-sans: "Docs body", ${SYSTEM_SANS}; --font-prose: var(--font-sans);`);
  if (fonts.body && !fonts.heading) root.push(`--font-heading: var(--font-sans); ${STURDY_HEADINGS}`);
  if (fonts.heading) root.push(`--font-heading: "Docs heading", ${SYSTEM_SANS}; ${STURDY_HEADINGS}`);
  if (fonts.mono) root.push(`--font-mono: "Docs mono", ${SYSTEM_MONO};`);

  if (theme.fontSize) root.push(`--type-body: ${theme.fontSize / 16}rem;`);
  if (theme.lineHeight) root.push(`--lh-prose: ${theme.lineHeight};`);
  if (theme.codeFontSize) root.push(`--type-code: ${theme.codeFontSize / 16}rem;`);
  if (theme.headingWeight)
    root.push(`--fw-heading: ${theme.headingWeight}; --fw-bold: ${theme.headingWeight};`);
  if (theme.fullWidth) root.push('--reading-max: 100%;');
  else if (theme.readingWidth) root.push(`--reading-max: ${theme.readingWidth / 16}rem;`);
  if (theme.sidebarWidth) root.push(`--sidebar-w: ${theme.sidebarWidth}px;`);
  if (theme.density === 'compact') root.push(COMPACT);
  if (theme.density === 'airy') root.push(AIRY);

  const declared = root.filter(Boolean);
  if (declared.length) rules.push(`:root { ${declared.join(' ')} }`);

  const calloutStyle = theme.callouts ?? preset.callouts;
  if (calloutStyle === 'bar') {
    rules.push(
      '.ds-callout { border-width: 0 0 0 3px; border-radius: 0 var(--r-sm) var(--r-sm) 0; background: transparent; }',
    );
  } else if (calloutStyle === 'outline') {
    rules.push('.ds-callout { border-width: 1px; background: var(--surface); }');
  }

  if (theme.codeFontSize) {
    rules.push(`.ds-prose pre, .ds-prose code { font-size: var(--type-code); }`);
  }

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
      '@media (min-width: 1024px) { .dx-grid:not(.dx-grid--wide, .dx-grid--api) > .dx-main { width: 100%; max-width: var(--reading-max); justify-self: center; } }',
      '@media (min-width: 1280px) { .dx-grid:not(.dx-grid--wide, .dx-grid--plain, .dx-grid--api) { grid-template-columns: minmax(0, 1fr) var(--toc-w); } }',
    );
  }
  if (theme.toc === false) rules.push('.dx-toc, .dx-toc-inline { display: none !important; }');

  if (theme.customCss) {
    const clean = sanitizeCustomCss(theme.customCss);
    if (clean) rules.push(clean);
  }

  return rules.join('\n');
}

function accentVariables(accent: string, mode: 'light' | 'dark'): Partial<Palette> {
  const towards = mode === 'light' ? 'black' : 'white';
  const hex = HEX.test(accent);
  const text = !hex || contrast(accent, '#16150F') > contrast(accent, '#FFFFFF') ? '#16150F' : '#FFFFFF';
  return {
    accent,
    'accent-hover': `color-mix(in srgb, ${accent} 85%, ${towards})`,
    'accent-subtle': `color-mix(in srgb, ${accent} ${mode === 'light' ? 8 : 14}%, transparent)`,
    'accent-border': `color-mix(in srgb, ${accent} 36%, transparent)`,
    'on-accent': text,
  };
}
