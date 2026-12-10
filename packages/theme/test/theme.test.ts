import { readFileSync } from 'node:fs';
import { themeSchema } from '@mdxnew/content-model';
import { describe, expect, it } from 'vitest';
import {
  accentProblems,
  brandPalette,
  contrast,
  fixThemeContrast,
  fontFiles,
  PRESETS,
  preloadFonts,
  sanitizeCustomCss,
  siteCss,
} from '../src/index.ts';

describe('presets', () => {
  it.each(['minimal', 'graphite', 'meadow', 'editorial'] as const)(
    '%s keeps text readable in light and dark',
    (name) => {
      for (const mode of ['light', 'dark'] as const) {
        const palette = PRESETS[name][mode] as Record<string, string>;
        for (const foreground of ['text', 'text-2', 'text-3', 'accent']) {
          for (const background of ['bg', 'surface']) {
            expect(
              contrast(palette[foreground]!, palette[background]!),
              `${name} ${mode}: ${foreground} on ${background}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
        expect(contrast(palette['on-accent']!, palette.accent!)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe('theme.json', () => {
  it('applies a custom accent to light and dark', () => {
    const css = siteCss(themeSchema.parse({ accent: { light: '#7a1fa2' }, radius: 'round' }));
    expect(css).toContain('--accent: #7a1fa2;');
    expect(css).toContain('--r-lg: 18px;');
    expect(css).toContain('--highlight: var(--accent);');
    expect(css).toMatch(/prefers-color-scheme: dark[^}]*--accent: color-mix/);
  });
});

describe('custom settings', () => {
  it('warns about an accent that is hard to read, and not about a good one', () => {
    expect(accentProblems(themeSchema.parse({ accent: { light: '#ffd54a' } }))).toEqual([
      expect.stringContaining('Pick a darker shade'),
    ]);
    expect(accentProblems(themeSchema.parse({ accent: { light: '#7a1fa2', dark: '#d7a6ff' } }))).toEqual([]);
    expect(accentProblems(themeSchema.parse({}))).toEqual([]);
  });

  it('uses font files for the parts they are given for', () => {
    const css = siteCss(themeSchema.parse({ preset: 'meadow' }), { heading: 'fonts/heading.abc.woff2' });
    expect(css).toContain('@font-face { font-family: "Docs heading"; src: url("fonts/heading.abc.woff2")');
    expect(css).toContain('--font-heading: "Docs heading"');
    expect(css).not.toContain('--font-sans: "Docs body"');
  });

  it('keeps the phone menu when the sidebar is turned off', () => {
    const css = siteCss(themeSchema.parse({ sidebar: false }));
    expect(css).toContain('@media (min-width: 1024px) { .dx-side { display: none; }');
    expect(css).not.toMatch(/^\.dx-side \{ display: none/m);
  });

  it('supports unlimited typography, layout, granular light/dark colours, and sanitized custom CSS', () => {
    const css = siteCss(
      themeSchema.parse({
        preset: 'minimal',
        colors: {
          light: { bg: '#FFFDF7', text: '#1A1815', accent: '#1D4ED8', codeBg: '#F3F1EA' },
          dark: { bg: '#0B0C10', surface: '#14161D', accent: '#93C5FD' },
        },
        fontFamily: { body: 'Inter', heading: 'Instrument Serif, Georgia, serif', mono: 'JetBrains Mono' },
        fontSize: 18,
        lineHeight: 1.75,
        codeFontSize: 15,
        headingWeight: 700,
        radiusPx: 14,
        sidebarWidth: 280,
        fullWidth: true,
        callouts: 'outline',
        density: 'airy',
        customCss:
          '.dx-article h1 { letter-spacing: -0.02em; } @import url("https://evil.example/x.css"); <script>alert(1)</script>',
      }),
    );
    expect(css).toContain('--bg: #FFFDF7;');
    expect(css).toContain('--code-bg: #F3F1EA;');
    expect(css).toContain('--font-sans: "Inter"');
    expect(css).toContain('--font-heading: Instrument Serif, Georgia, serif');
    expect(css).toContain('--font-mono: "JetBrains Mono"');
    expect(css).toContain('--lh-prose: 1.75;');
    expect(css).toContain('--sidebar-w: 280px;');
    expect(css).toContain('--reading-max: 100%;');
    expect(css).toContain('--r-md: 14px;');
    expect(css).toContain('.dx-article h1 { letter-spacing: -0.02em; }');
    expect(css).not.toContain('@import');
    expect(css).not.toContain('<script>');
  });

  it('detects low-contrast custom colours and auto-fixes them to WCAG AA', () => {
    const broken = themeSchema.parse({
      preset: 'minimal',
      accent: { light: '#FFEE55' },
      colors: {
        light: { bg: '#FFFFFF', text: '#CCCCCC', textMuted: '#DDDDDD' },
        dark: { bg: '#09090B', accent: '#1E293B' },
      },
    });
    const problems = accentProblems(broken);
    expect(problems.length).toBeGreaterThanOrEqual(4);

    const fixed = fixThemeContrast(broken);
    expect(accentProblems(fixed)).toEqual([]);
    expect(fixed.accent?.light).not.toBe('#FFEE55');
    expect(fixed.colors?.light?.text).not.toBe('#CCCCCC');
    expect(fixed.colors?.dark?.accent).not.toBe('#1E293B');
  });

  it('sanitizes dangerous CSS constructs', () => {
    const dirty =
      '@import "x"; body { background: url(javascript:alert(1)); width: expression(1); } </style>';
    const clean = sanitizeCustomCss(dirty);
    expect(clean).not.toContain('@import');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('expression(');
    expect(clean).not.toContain('<');
  });
});

describe('brand colours', () => {
  const tokens = JSON.parse(
    readFileSync(new URL('../../../design/tokens/tokens.json', import.meta.url), 'utf8'),
  ) as {
    primitive: Record<string, Record<string, string>>;
    semantic: Record<string, Record<string, string>>;
  };
  const value = (mode: string, name: string) => {
    const raw = tokens.semantic[mode]![name]!;
    const found = /^\{(\w+)\.(\w+)\}$/.exec(raw);
    return found ? tokens.primitive[found[1]!]![found[2]!]! : raw;
  };
  // The hardest cases: very light, very dark, grey and fully saturated colours.
  const brands = [
    '#FFFF00',
    '#00FF99',
    '#FF0000',
    '#0000FF',
    '#FF00FF',
    '#000000',
    '#FFFFFF',
    '#888888',
    '#2F6FED',
  ];

  it.each(brands)('%s always gives readable text', (brand) => {
    for (const temperature of ['warm', 'neutral', 'cool'] as const) {
      for (const surface of ['paper', 'flat', 'tinted'] as const) {
        const scheme = brandPalette({ brand, temperature, surface });
        for (const mode of ['light', 'dark'] as const) {
          const palette = scheme[mode] as Record<string, string>;
          const on = (foreground: string, background: string, least: number) =>
            expect(
              contrast(foreground, palette[background]!),
              `${brand} ${temperature} ${surface} ${mode}: ${foreground} on ${background}`,
            ).toBeGreaterThanOrEqual(least);
          for (const background of ['bg', 'surface', 'code-bg', 'surface-active']) {
            // Prose is held to the stricter AAA level; everything else to AA.
            on(palette.text!, background, 7);
            on(palette['text-2']!, background, 4.5);
            on(palette['text-3']!, background, 4.5);
          }
          for (const background of ['bg', 'surface', 'accent-subtle']) on(palette.accent!, background, 4.5);
          on(palette['on-accent']!, 'accent', 4.5);
          on(palette['control-border']!, 'bg', 3);
          // A highlighted line of code has its own background behind the same colours.
          for (const colour of [
            palette['syn-keyword']!,
            value(mode, 'syn-string'),
            value(mode, 'syn-number'),
          ])
            expect(
              contrast(colour, value(mode, 'mark-soft')),
              `${brand} ${mode} marked line`,
            ).toBeGreaterThanOrEqual(4.5);
          // Colours the scheme does not generate must still read on the surfaces it does.
          for (const name of ['syn-string', 'syn-number', 'syn-comment', 'syn-prop'])
            on(value(mode, name), 'code-bg', 4.5);
          for (const name of ['success', 'warning', 'danger', 'info', 'method-patch'])
            on(value(mode, name), 'bg', 4.5);
        }
      }
    }
  });

  it('replaces the preset colours when a theme names a brand', () => {
    const css = siteCss(themeSchema.parse({ brand: '#2F6FED', temperature: 'cool' }));
    const scheme = brandPalette({ brand: '#2F6FED', temperature: 'cool', surface: 'paper' });
    expect(css).toContain(`--accent: ${scheme.light.accent};`);
  });
});

describe('type voices', () => {
  it('ships only the fonts the chosen voice uses', () => {
    const names = (settings: object) => fontFiles(themeSchema.parse(settings)).map((f) => f.name);
    expect(names({})).toContain('GeistSerif-Latin.woff2');
    expect(names({})).not.toContain('AtkinsonHyperlegibleNext.woff2');
    expect(names({})).not.toContain('SourceSerif4.woff2');
    expect(names({ font: 'clear' })).toContain('AtkinsonHyperlegibleNext.woff2');
    expect(names({ font: 'editorial' })).toContain('SourceSerif4.woff2');
    // The serif is for reading only; buttons and navigation are still set in Geist.
    expect(names({ font: 'editorial' })).toContain('Geist-Latin.woff2');
    expect(names({ font: 'system' })).toEqual([]);
    expect(preloadFonts(themeSchema.parse({}))).toEqual(['Geist-Latin.woff2', 'GeistSerif-Latin.woff2']);
    expect(preloadFonts(themeSchema.parse({ fonts: { body: 'a.woff2' } }))).toEqual([]);
  });
});
