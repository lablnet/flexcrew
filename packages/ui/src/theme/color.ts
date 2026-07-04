/** Pure color helpers used by the theme engine. No DOM access. */

export interface Rgb { r: number; g: number; b: number }

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Returns true when `value` is a 3- or 6-digit hex color (with or without `#`). */
export function isHexColor(value: string): boolean {
  return HEX.test(value.trim());
}

/** Parses a hex color; falls back to `fallback` for invalid input (fail soft for user-typed values). */
export function parseHex(value: string, fallback: Rgb = { r: 0, g: 0, b: 0 }): Rgb {
  const match = HEX.exec(value.trim());
  if (!match) return fallback;
  let hex = match[1]!;
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const n = parseInt(hex, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function toHex({ r, g, b }: Rgb): string {
  const part = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** Linear blend: t=0 → a, t=1 → b. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

/** "r g b" triplet consumed by Tailwind's `rgb(var(--x) / <alpha-value>)`. */
export function channels({ r, g, b }: Rgb): string {
  return `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}`;
}

/** "h s% l%" triplet consumed by the shared UI library's `hsl(var(--x))` tokens. */
export function hslChannels({ r, g, b }: Rgb): string {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return `${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
}

/** WCAG relative luminance, 0 (black) – 1 (white). */
export function luminance({ r, g, b }: Rgb): number {
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Picks black or white text for a given solid background. */
export function readableOn(background: Rgb): Rgb {
  return contrastRatio(background, { r: 255, g: 255, b: 255 }) >= contrastRatio(background, { r: 0, g: 0, b: 0 })
    ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
}
