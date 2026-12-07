/** Colour arithmetic: how readable one colour is on another, and OKLCH conversion. */

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** WCAG contrast between two #rrggbb colours: 4.5 or more is readable body text. */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = channels(hex).map(linear);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

/**
 * OKLCH describes a colour the way people see it: how light it is (0 to 1), how strong
 * (chroma) and which hue. Changing only the lightness keeps it recognisably the same colour.
 */
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

export function toOklch(hex: string): Oklch {
  const [r, g, b] = channels(hex).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: lightness, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

function toRgb({ l, c, h }: Oklch): number[] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
}

/** The nearest screen colour: strength is reduced until the screen can show it. */
export function toHex(colour: Oklch): string {
  const l = Math.min(Math.max(colour.l, 0), 1);
  let c = colour.c;
  let rgb = toRgb({ ...colour, l, c });
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) {
    c = Math.max(c - 0.004, 0);
    rgb = toRgb({ ...colour, l, c });
  }
  return `#${rgb
    .map((v) =>
      Math.round(gamma(Math.min(Math.max(v, 0), 1)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/**
 * Starting from a colour, moves its lightness (darker or lighter) until it reaches the
 * wanted contrast against every background it will sit on.
 */
export function readable(start: Oklch, backgrounds: string[], ratio: number, towards: 'darker' | 'lighter') {
  const step = towards === 'darker' ? -0.005 : 0.005;
  let l = start.l;
  let hex = toHex(start);
  while (l >= 0 && l <= 1 && backgrounds.some((background) => contrast(hex, background) < ratio)) {
    l += step;
    hex = toHex({ ...start, l });
  }
  return hex;
}
