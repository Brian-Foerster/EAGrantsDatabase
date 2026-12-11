// Tag colours: solid fills in the grantmaker or category colour, with white text.
// A colour too light for white text is darkened just enough to reach 3.5:1 contrast
// (tags are bold), by lowering its OKLab lightness so hue and saturation are kept;
// scaling toward black instead turned oranges and golds into near-identical browns.
// The secondary fund tag is a pale tint with text in the darkened colour.
import type { CSSProperties } from 'react';
import { readableInk } from '@/lib/grant-row';

const THRESHOLD = 3.5;
const WHITE = [255, 255, 255];
const rgbOf = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function lum(c: number[]) {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tint = (hex: string, a: number) => hexOf(rgbOf(hex).map(v => 255 - (255 - v) * a));

// OKLab conversions
const s2l = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const l2s = (x: number) => { x = Math.min(1, Math.max(0, x)); return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055); };
function toOklab(c: number[]) {
  const [r, g, b] = c.map(s2l);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function fromOklabLinear(L: number, a: number, b: number) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076949722 * s];
}
function oklabToRgb(L: number, a: number, b: number) {
  for (let k = 0; k <= 100; k++) { // pull chroma in until the colour fits sRGB
    const lin = fromOklabLinear(L, a * (1 - k / 100), b * (1 - k / 100));
    if (lin.every(v => v >= -1e-4 && v <= 1 + 1e-4)) return lin.map(l2s);
  }
  return fromOklabLinear(L, 0, 0).map(l2s);
}

const fillCache = new Map<string, string>();
/** The colour darkened (if needed) until white text on it reaches the threshold. */
export function tagFill(hex: string): string {
  const hit = fillCache.get(hex); if (hit) return hit;
  let c = rgbOf(hex);
  if (contrast(c, WHITE) < THRESHOLD) {
    let [L] = toOklab(c);
    const [, a, b] = toOklab(c);
    while (L > 0 && contrast(c, WHITE) < THRESHOLD) { L -= 0.005; c = oklabToRgb(L, a, b).map(Math.round); }
  }
  const out = hexOf(c);
  fillCache.set(hex, out);
  return out;
}

/** Inline colours for a tag: 'main' for grantmaker and category tags, 'sub' for the fund tag. */
export function tagColors(hex: string, kind: 'main' | 'sub' = 'main'): CSSProperties {
  if (kind === 'sub') {
    const bg = tint(hex, 0.16);
    return { backgroundColor: bg, borderColor: bg, color: readableInk(hex) };
  }
  const fill = tagFill(hex);
  return { backgroundColor: fill, borderColor: fill, color: '#fff' };
}
