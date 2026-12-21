// Colour parsing: CSS colour strings to sRGB channels plus alpha.
// Accepts hex (3, 4, 6 or 8 digits, `#` optional), rgb()/rgba() and hsl()/hsla(),
// in both the comma and the space-separated syntax. Anything else fails with a reason.

/** Channels are 0–255 (not rounded), alpha is 0–1. */
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export type Parsed = { readonly ok: true; readonly color: Rgba } | { readonly ok: false; readonly error: string };

const ok = (color: Rgba): Parsed => ({ ok: true, color });
const err = (error: string): Parsed => ({ ok: false, error });

export function parseColor(input: string): Parsed {
  const text = input.trim().toLowerCase();
  const hex = /^#?([0-9a-f]+)$/.exec(text);
  if (hex?.[1] !== undefined) return parseHex(hex[1], input);
  const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(text);
  if (fn?.[1] !== undefined && fn[2] !== undefined) {
    const args = splitArgs(fn[2]);
    if (args === undefined)
      return err(`"${input}": arguments must be all commas or all spaces with an optional "/ alpha"`);
    return fn[1].startsWith("rgb") ? parseRgb(args, input) : parseHsl(args, input);
  }
  return err(`"${input}" is not a colour this tool reads: use hex (#rgb, #rgba, #rrggbb, #rrggbbaa), rgb() or hsl()`);
}

function parseHex(digits: string, input: string): Parsed {
  const full =
    digits.length === 3 || digits.length === 4
      ? [...digits].map((d) => d + d).join("")
      : digits.length === 6 || digits.length === 8
        ? digits
        : undefined;
  if (full === undefined) return err(`"${input}": hex colours have 3, 4, 6 or 8 digits, not ${digits.length}`);
  const byte = (i: number): number => Number.parseInt(full.slice(i, i + 2), 16);
  return ok({ r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) / 255 : 1 });
}

/** Legacy `a, b, c[, d]` or modern `a b c[ / d]`. Returns undefined for a mix. */
function splitArgs(body: string): string[] | undefined {
  if (body.includes(",")) {
    if (body.includes("/")) return undefined;
    const parts = body.split(",").map((s) => s.trim());
    return parts.some((p) => /\s/.test(p)) ? undefined : parts;
  }
  const [main = "", alpha, ...extra] = body.split("/");
  if (extra.length > 0) return undefined;
  const parts = main.trim().split(/\s+/);
  return alpha === undefined ? parts : [...parts, alpha.trim()];
}

/** A number, or a percentage scaled so that 100% is `full`. */
function numberOrPercent(token: string, full: number): number | undefined {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%?)$/.exec(token);
  if (m?.[1] === undefined) return undefined;
  const n = Number(m[1]);
  return m[2] === "%" ? (n / 100) * full : n;
}

function parseAlpha(token: string | undefined, input: string): number | string {
  if (token === undefined) return 1;
  const a = numberOrPercent(token, 1);
  if (a === undefined || a < 0 || a > 1) return `"${input}": alpha "${token}" must be 0–1 or 0%–100%`;
  return a;
}

function parseRgb(args: readonly string[], input: string): Parsed {
  if (args.length !== 3 && args.length !== 4) return err(`"${input}": rgb() takes 3 channels and an optional alpha`);
  const channels: number[] = [];
  for (const token of args.slice(0, 3)) {
    const v = numberOrPercent(token, 255);
    if (v === undefined || v < 0 || v > 255) return err(`"${input}": channel "${token}" must be 0–255 or 0%–100%`);
    channels.push(v);
  }
  const a = parseAlpha(args[3], input);
  if (typeof a === "string") return err(a);
  const [r = 0, g = 0, b = 0] = channels;
  return ok({ r, g, b, a });
}

function parseHsl(args: readonly string[], input: string): Parsed {
  if (args.length !== 3 && args.length !== 4)
    return err(`"${input}": hsl() takes hue, saturation, lightness and an optional alpha`);
  const [hueToken = "", satToken = "", lightToken = ""] = args;
  const hue = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg)?$/.exec(hueToken);
  if (hue?.[1] === undefined)
    return err(`"${input}": hue "${hueToken}" must be a number of degrees (e.g. 210 or 210deg)`);
  const s = numberOrPercent(satToken, 100);
  const l = numberOrPercent(lightToken, 100);
  if (s === undefined || s < 0 || s > 100) return err(`"${input}": saturation "${satToken}" must be 0%–100%`);
  if (l === undefined || l < 0 || l > 100) return err(`"${input}": lightness "${lightToken}" must be 0%–100%`);
  const a = parseAlpha(args[3], input);
  if (typeof a === "string") return err(a);
  return ok({ ...hslToRgb(Number(hue[1]), s / 100, l / 100), a });
}

/** CSS Color 4 hsl-to-rgb. */
function hslToRgb(hueDeg: number, s: number, l: number): { r: number; g: number; b: number } {
  const h = (((hueDeg % 360) + 360) % 360) / 30;
  const k = (n: number): number => (n + h) % 12;
  const chroma = s * Math.min(l, 1 - l);
  const f = (n: number): number => 255 * (l - chroma * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return { r: f(0), g: f(8), b: f(4) };
}

export function toHex(c: Rgba): string {
  const byte = (v: number): string => Math.round(v).toString(16).padStart(2, "0");
  return `#${byte(c.r)}${byte(c.g)}${byte(c.b)}${c.a < 1 ? byte(c.a * 255) : ""}`;
}
