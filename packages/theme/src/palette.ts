/**
 * Makes a whole light and dark colour scheme from three choices: a brand colour, how warm
 * the neutrals are, and how the page surface feels. Every text colour is worked out from
 * the background it sits on, so a theme made this way cannot be hard to read.
 */
import { contrast, type Oklch, readable, toHex, toOklch } from './color.ts';
import type { Palette } from './presets.ts';

export interface BrandInput {
  brand: string;
  temperature: 'warm' | 'neutral' | 'cool';
  surface: 'paper' | 'flat' | 'tinted';
}

/** How each surface style sets the page: lightness and how much colour the neutrals carry. */
const SURFACES = {
  paper: { light: 0.982, dark: 0.19, lightChroma: 0.008, darkChroma: 0.014 },
  flat: { light: 0.994, dark: 0.175, lightChroma: 0.002, darkChroma: 0.006 },
  tinted: { light: 0.97, dark: 0.215, lightChroma: 0.017, darkChroma: 0.026 },
} as const;

const HUES = { warm: { light: 85, dark: 70 }, neutral: null, cool: { light: 255, dark: 265 } } as const;

/** The highlighter behind a marked line of code (--mark-soft), which keywords sit on too. */
export const MARKED_LINE = { light: '#DEF2FD', dark: '#182A4B' } as const;

export function brandPalette(input: BrandInput): { light: Partial<Palette>; dark: Partial<Palette> } {
  return { light: scheme(input, 'light'), dark: scheme(input, 'dark') };
}

function scheme(input: BrandInput, mode: 'light' | 'dark'): Partial<Palette> {
  const brand = toOklch(input.brand);
  const style = SURFACES[input.surface];
  const warmth = HUES[input.temperature];
  // A tinted page takes its tint from the brand; otherwise from the chosen temperature.
  const hue = input.surface === 'tinted' ? brand.h : (warmth?.[mode] ?? 0);
  const strength =
    input.surface === 'tinted' || warmth
      ? Math.min(
          mode === 'light' ? style.lightChroma : style.darkChroma,
          input.surface === 'tinted' ? brand.c : 1,
        )
      : 0;
  const base = mode === 'light' ? style.light : style.dark;
  // "Raised" goes toward the light in both modes; "sunk" goes away from it.
  const neutral = (offset: number) => toHex({ l: base + offset, c: strength, h: hue });
  const down = mode === 'light' ? -1 : 1;
  const towards = mode === 'light' ? 'darker' : 'lighter';

  const bg = neutral(0);
  const surface = neutral(mode === 'light' ? 0.012 : 0.03);
  const codeBg = mode === 'light' ? neutral(-0.022) : surface;
  const active = neutral(down * (mode === 'light' ? 0.055 : 0.085));
  const backgrounds = [bg, surface, codeBg, active];
  const textStart: Oklch = { l: mode === 'light' ? 0.5 : 0.6, c: Math.min(strength * 1.4, 0.02), h: hue };
  const text = readable(textStart, backgrounds, mode === 'light' ? 12 : 10.5, towards);

  // The brand keeps its hue; only its lightness moves, and only as far as reading needs.
  const accentStart: Oklch = { ...brand, c: Math.min(brand.c, 0.19) * (mode === 'light' ? 1 : 0.85) };
  const accentSubtle = toHex({
    l: base + down * (mode === 'light' ? 0.03 : 0.055),
    c: Math.min(brand.c * 0.22, 0.05),
    h: brand.h,
  });
  const accent = readable(
    mode === 'light' ? accentStart : { ...accentStart, l: Math.max(accentStart.l, 0.68) },
    [bg, surface, codeBg, accentSubtle],
    4.6,
    towards,
  );
  const onAccent = ['#FFFFFF', '#17130D', '#000000'].find((c) => contrast(c, accent) >= 4.5) ?? '#000000';
  const accentTone = toOklch(accent);
  const accentHover = toHex({ ...accentTone, l: accentTone.l + (mode === 'light' ? -0.06 : 0.06) });

  return {
    bg,
    'bg-inset': neutral(mode === 'light' ? -0.022 : -0.025),
    surface,
    'surface-hover': neutral(down * (mode === 'light' ? 0.028 : 0.045)),
    'surface-active': active,
    'surface-sunken': neutral(mode === 'light' ? -0.022 : -0.025),
    'code-bg': codeBg,
    border: neutral(down * (mode === 'light' ? 0.075 : 0.085)),
    'border-strong': neutral(down * (mode === 'light' ? 0.14 : 0.17)),
    'control-border': readable(
      { ...textStart, l: mode === 'light' ? 0.7 : 0.45 },
      [bg, surface],
      3.2,
      towards,
    ),
    text,
    'text-2': readable(textStart, backgrounds, mode === 'light' ? 7.2 : 6.8, towards),
    'text-3': readable(textStart, backgrounds, 4.8, towards),
    ink: text,
    'ink-hover': readable(textStart, backgrounds, mode === 'light' ? 9 : 12.5, towards),
    'on-ink': bg,
    accent,
    'accent-hover': accentHover,
    'accent-subtle': accentSubtle,
    'accent-border': toHex({
      l: mode === 'light' ? 0.84 : 0.45,
      c: Math.min(brand.c * 0.45, 0.09),
      h: brand.h,
    }),
    'on-accent': onAccent,
    'syn-keyword': readable(toOklch(accent), [codeBg, MARKED_LINE[mode]], 4.6, towards),
  };
}
