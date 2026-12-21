// WCAG 2.x contrast: relative luminance, the contrast ratio, and the AA/AAA thresholds.
// Sources: WCAG 2.2 definitions of "relative luminance" and "contrast ratio",
// SC 1.4.3 Contrast (Minimum), 1.4.6 Contrast (Enhanced) and 1.4.11 Non-text Contrast.

import { parseColor, type Rgba, toHex } from "./color.ts";

/** text: normal text. large: at least 18pt (24px), or 14pt (about 18.67px) bold. ui: UI components and graphics. */
export type Kind = "text" | "large" | "ui";

export const KINDS: readonly Kind[] = ["text", "large", "ui"];

/** Minimum ratios. Non-text contrast has no AAA level. */
const THRESHOLDS: Readonly<Record<Kind, { readonly aa: number; readonly aaa: number | null }>> = {
  text: { aa: 4.5, aaa: 7 },
  large: { aa: 3, aaa: 4.5 },
  ui: { aa: 3, aaa: null },
};

export interface Result {
  readonly kind: Kind;
  /** Exact ratio; verdicts use this, never a rounded value. */
  readonly ratio: number;
  /** Truncated to two decimals, as axe-core reports it, so a missed threshold never displays as met. */
  readonly display: string;
  readonly aa: { readonly min: number; readonly pass: boolean };
  readonly aaa: { readonly min: number; readonly pass: boolean } | null;
  /** The opaque colours actually compared, after alpha compositing. */
  readonly fg: string;
  readonly bg: string;
  readonly notes: readonly string[];
}

export type Evaluated = { readonly ok: true; readonly result: Result } | { readonly ok: false; readonly error: string };

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

/** Source-over compositing of `top` onto an opaque `under`. */
function over(top: Rgba, under: Rgba): Rgba {
  const mix = (t: number, u: number): number => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

function luminance(c: Rgba): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

function display(ratio: number): string {
  return (Math.floor(ratio * 100) / 100).toFixed(2);
}

export function evaluate(fgInput: string, bgInput: string, kind: Kind): Evaluated {
  const fgParsed = parseColor(fgInput);
  if (!fgParsed.ok) return { ok: false, error: `foreground ${fgParsed.error}` };
  const bgParsed = parseColor(bgInput);
  if (!bgParsed.ok) return { ok: false, error: `background ${bgParsed.error}` };

  const notes: string[] = [];
  let bg = bgParsed.color;
  if (bg.a < 1) {
    notes.push(
      `background is translucent (alpha ${round3(bg.a)}): composited over white; the real backdrop may differ, so check against it`,
    );
    bg = over(bg, WHITE);
  }
  let fg = fgParsed.color;
  if (fg.a < 1) {
    notes.push(`foreground alpha ${round3(fg.a)} composited over the background`);
    fg = over(fg, bg);
  }

  const t = THRESHOLDS[kind];
  const ratio = contrastRatio(fg, bg);
  return {
    ok: true,
    result: {
      kind,
      ratio,
      display: display(ratio),
      aa: { min: t.aa, pass: ratio >= t.aa },
      aaa: t.aaa === null ? null : { min: t.aaa, pass: ratio >= t.aaa },
      fg: toHex(fg),
      bg: toHex(bg),
      notes,
    },
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
