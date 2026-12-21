#!/usr/bin/env node
// contrast: WCAG 2.x contrast ratio and AA/AAA verdicts for colour pairs. No browser.

import { readFileSync } from "node:fs";
import { type Evaluated, evaluate, KINDS, type Kind, type Result } from "./wcag.ts";

const USAGE = `Usage: contrast <fg> <bg> [--large | --ui] [--format text|json]
       contrast --pairs <file.json> [--format text|json]

Prints the WCAG 2.x contrast ratio of a foreground on a background colour, and
whether it passes AA and AAA. Colours: hex (#rgb, #rgba, #rrggbb, #rrggbbaa; the
# is optional), rgb()/rgba(), hsl()/hsla(). A translucent foreground is
composited over the background; a translucent background over white.

  --large         large text (at least 24px, or about 18.67px bold): AA 3:1, AAA 4.5:1
  --ui            UI component or graphic (non-text contrast): AA 3:1, no AAA
                  default: normal text, AA 4.5:1, AAA 7:1
  --pairs <file>  a JSON array of {"fg", "bg", "kind"?: "text"|"large"|"ui", "label"?}
  --format json   machine-readable output (default: text)

Exit 0 if every pair passes AA, 1 if any fails AA, 2 on bad input.
`;

interface Pair {
  readonly fg: string;
  readonly bg: string;
  readonly kind: Kind;
  readonly label: string | undefined;
}

type Options =
  | { readonly mode: "help" }
  | { readonly mode: "one"; readonly pair: Pair; readonly format: "text" | "json" }
  | { readonly mode: "pairs"; readonly file: string; readonly format: "text" | "json" };

class InputError extends Error {}

const isKind = (v: unknown): v is Kind => KINDS.some((k) => k === v);

function parseArgs(argv: readonly string[]): Options {
  const colours: string[] = [];
  let kind: Kind | undefined;
  let file: string | undefined;
  let format: "text" | "json" = "text";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--help" || arg === "-h") return { mode: "help" };
    if (arg === "--large" || arg === "--ui") {
      const next: Kind = arg === "--large" ? "large" : "ui";
      if (kind !== undefined && kind !== next) throw new InputError("--large and --ui cannot be combined");
      kind = next;
    } else if (arg === "--pairs") {
      file = argv[++i];
      if (file === undefined) throw new InputError("--pairs needs a file");
    } else if (arg === "--format") {
      const f = argv[++i];
      if (f !== "text" && f !== "json") throw new InputError(`--format must be text or json, got "${f ?? ""}"`);
      format = f;
    } else if (arg.startsWith("--")) {
      throw new InputError(`unknown option ${arg}`);
    } else {
      colours.push(arg);
    }
  }
  if (file !== undefined) {
    if (colours.length > 0 || kind !== undefined) {
      throw new InputError("--pairs takes no colours or --large/--ui: set kind per pair in the file");
    }
    return { mode: "pairs", file, format };
  }
  const [fg, bg, ...extra] = colours;
  if (fg === undefined || bg === undefined || extra.length > 0) {
    throw new InputError(`expected a foreground and a background colour, got ${colours.length} argument(s)`);
  }
  return { mode: "one", pair: { fg, bg, kind: kind ?? "text", label: undefined }, format };
}

function readPairs(file: string): Pair[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new InputError(`cannot read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(raw) || raw.length === 0)
    throw new InputError(`${file}: expected a non-empty JSON array of pairs`);
  return raw.map((entry: unknown, i): Pair => {
    const where = `${file}: pair ${i}`;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry))
      throw new InputError(`${where} is not an object`);
    const fields = new Map<string, unknown>(Object.entries(entry));
    for (const key of fields.keys()) {
      if (!["fg", "bg", "kind", "label"].includes(key)) {
        throw new InputError(`${where}: unknown key "${key}" (allowed: fg, bg, kind, label)`);
      }
    }
    const fg = fields.get("fg");
    const bg = fields.get("bg");
    const kind = fields.get("kind") ?? "text";
    const label = fields.get("label");
    if (typeof fg !== "string" || typeof bg !== "string") throw new InputError(`${where}: fg and bg must be strings`);
    if (!isKind(kind)) throw new InputError(`${where}: kind must be one of ${KINDS.join(", ")}`);
    if (label !== undefined && typeof label !== "string") throw new InputError(`${where}: label must be a string`);
    return { fg, bg, kind, label };
  });
}

function check(pair: Pair): Result {
  const evaluated: Evaluated = evaluate(pair.fg, pair.bg, pair.kind);
  if (!evaluated.ok)
    throw new InputError(pair.label === undefined ? evaluated.error : `${pair.label}: ${evaluated.error}`);
  return evaluated.result;
}

const KIND_NAMES: Readonly<Record<Kind, string>> = { text: "normal text", large: "large text", ui: "UI component" };
const verdict = (pass: boolean): string => (pass ? "pass" : "FAIL");

function describe(pair: Pair, r: Result): string {
  const lines = [
    `${pair.label === undefined ? "" : `${pair.label}: `}${pair.fg} on ${pair.bg}: ${r.display}:1 (${KIND_NAMES[r.kind]})`,
    `  AA  ${verdict(r.aa.pass)} (needs ${r.aa.min}:1)`,
    r.aaa === null
      ? "  AAA n/a (no AAA level for non-text contrast)"
      : `  AAA ${verdict(r.aaa.pass)} (needs ${r.aaa.min}:1)`,
  ];
  if (r.notes.length > 0) lines.push(...r.notes.map((n) => `  note: ${n} (compared ${r.fg} on ${r.bg})`));
  return lines.join("\n");
}

function toJson(pair: Pair, r: Result): Record<string, unknown> {
  return {
    ...(pair.label === undefined ? {} : { label: pair.label }),
    input: { fg: pair.fg, bg: pair.bg },
    compared: { fg: r.fg, bg: r.bg },
    kind: r.kind,
    ratio: Number(r.display),
    exactRatio: r.ratio,
    aa: r.aa,
    aaa: r.aaa,
    notes: r.notes,
  };
}

function main(argv: readonly string[]): number {
  const options = parseArgs(argv);
  if (options.mode === "help") {
    process.stdout.write(USAGE);
    return 0;
  }
  const pairs = options.mode === "one" ? [options.pair] : readPairs(options.file);
  const results = pairs.map((p) => ({ pair: p, result: check(p) }));
  const failed = results.filter((x) => !x.result.aa.pass).length;
  if (options.format === "json") {
    const items = results.map((x) => toJson(x.pair, x.result));
    const out = options.mode === "one" ? items[0] : { pairs: items, total: items.length, failedAA: failed };
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    process.stdout.write(`${results.map((x) => describe(x.pair, x.result)).join("\n")}\n`);
    if (options.mode === "pairs") process.stdout.write(`\n${failed} of ${results.length} pair(s) fail AA\n`);
  }
  return failed > 0 ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  if (!(e instanceof InputError)) throw e;
  process.stderr.write(`contrast: ${e.message}\nRun contrast --help for usage.\n`);
  process.exitCode = 2;
}
