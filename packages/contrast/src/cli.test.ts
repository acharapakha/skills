// Black-box tests through the CLI, the interface the ux-review skill calls.
// Each test states why it exists.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

interface Verdict {
  readonly min: number;
  readonly pass: boolean;
}
interface Item {
  readonly label?: string;
  readonly compared: { readonly fg: string; readonly bg: string };
  readonly kind: string;
  readonly ratio: number;
  readonly exactRatio: number;
  readonly aa: Verdict;
  readonly aaa: Verdict | null;
  readonly notes: readonly string[];
}
interface PairsOut {
  readonly pairs: readonly Item[];
  readonly total: number;
  readonly failedAA: number;
}

function run(args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

function json(args: readonly string[], status: number): Item {
  const r = run([...args, "--format", "json"]);
  assert.equal(r.status, status, r.stderr);
  return JSON.parse(r.stdout) as Item;
}

function pairsFile(content: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), "contrast-")), "pairs.json");
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}

// Why: the formula must match published reference values, including the classic AA boundary greys.
test("reference values: 21:1, 1:1, #777 fails AA at 4.47, #767676 passes at 4.54", () => {
  assert.equal(json(["#000", "#fff"], 0).ratio, 21);
  assert.equal(json(["#fff", "#fff"], 1).ratio, 1);
  const grey = json(["#777", "#fff"], 1);
  assert.equal(grey.ratio, 4.47);
  assert.ok(grey.exactRatio > 4.478 && grey.exactRatio < 4.479);
  assert.deepEqual([grey.aa.pass, grey.aaa?.pass], [false, false]);
  const boundary = json(["#767676", "#ffffff"], 0);
  assert.equal(boundary.ratio, 4.54);
  assert.equal(boundary.aa.pass, true);
});

// Why: the text output is what a reviewer reads; it must state the ratio and both verdicts.
test("text output names the ratio, the kind and AA/AAA verdicts; exit 1 when AA fails", () => {
  const r = run(["#777", "#fff"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /#777 on #fff: 4\.47:1 \(normal text\)/);
  assert.match(r.stdout, /AA {2}FAIL \(needs 4\.5:1\)/);
  assert.match(r.stdout, /AAA FAIL \(needs 7:1\)/);
});

// Why: large text and UI components have lower thresholds (3:1), and non-text contrast has no AAA level.
test("--large and --ui apply their own thresholds", () => {
  const large = json(["#777", "#fff", "--large"], 0);
  assert.deepEqual(
    [large.aa, large.aaa],
    [
      { min: 3, pass: true },
      { min: 4.5, pass: false },
    ],
  );
  const ui = json(["#959595", "#fff", "--ui"], 1);
  assert.equal(ui.aa.min, 3);
  assert.equal(ui.aa.pass, false);
  assert.equal(ui.aaa, null);
});

// Why: colours come from CSS in every syntax; each must parse to the same colour.
test("hex, rgb() and hsl() in comma and space syntax give the same result", () => {
  const forms = [
    "#1e90ff",
    "1E90FF",
    "#1e90ffff",
    "rgb(30, 144, 255)",
    "rgba(30,144,255,1)",
    "rgb(30 144 255 / 100%)",
    "hsl(209.6, 100%, 55.88%)",
    "hsla(209.6deg 100% 55.88% / 1)",
  ];
  const ratios = forms.map((f) => json([f, "#002b36"], 0).ratio);
  assert.deepEqual(new Set(ratios).size, 1, `ratios differ: ${ratios.join(", ")}`);
  assert.equal(json(["#fff", "#000f"], 0).ratio, json(["#ffffff", "rgb(0 0 0)"], 0).ratio);
});

// Why: translucent colours are common; the ratio must use what is actually painted, and say what was assumed.
test("alpha: foreground composited over background, translucent background over white with a note", () => {
  const fg = json(["rgba(0,0,0,0.5)", "#fff"], 1);
  assert.equal(fg.compared.fg, "#808080");
  assert.equal(fg.ratio, 3.97);
  assert.match(fg.notes.join(), /foreground alpha 0\.5/);
  const bg = json(["#000", "#00000000"], 0);
  assert.equal(bg.compared.bg, "#ffffff");
  assert.equal(bg.ratio, 21);
  assert.match(bg.notes.join(), /background is translucent.*over white/);
});

// Why: a ratio rounded up to 4.50 next to a FAIL would mislead, and axe-core truncates; the display must agree with both.
test("a ratio just under a threshold is truncated, never displayed as meeting it", () => {
  const near = json(["#1b8577", "#fff"], 1);
  assert.ok(near.exactRatio < 4.5 && near.exactRatio > 4.495);
  assert.equal(near.ratio, 4.49);
});

// Why: --pairs is the batch gate; it must report every pair and fail if any fails AA.
test("--pairs reports each pair and exits 1 when any fails AA, 0 when all pass", () => {
  const mixed = pairsFile([
    { fg: "#000", bg: "#fff", label: "body" },
    { fg: "#777", bg: "#fff", label: "muted" },
    { fg: "#777", bg: "#fff", kind: "large", label: "heading" },
  ]);
  const r = run(["--pairs", mixed, "--format", "json"]);
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout) as PairsOut;
  assert.equal(out.total, 3);
  assert.equal(out.failedAA, 1);
  assert.deepEqual(
    out.pairs.map((p) => [p.label, p.aa.pass]),
    [
      ["body", true],
      ["muted", false],
      ["heading", true],
    ],
  );
  const text = run(["--pairs", mixed]);
  assert.match(text.stdout, /muted: #777 on #fff: 4\.47:1/);
  assert.match(text.stdout, /1 of 3 pair\(s\) fail AA/);
  assert.equal(run(["--pairs", pairsFile([{ fg: "#000", bg: "#fff" }])]).status, 0);
});

// Why: bad input must fail clearly (exit 2, a reason), never yield a ratio from a guessed colour.
test("bad colours, arguments and pairs files exit 2 with a reason", () => {
  const cases: [readonly string[], RegExp][] = [
    [["red", "#fff"], /foreground "red" is not a colour/],
    [["#12345", "#fff"], /3, 4, 6 or 8 digits, not 5/],
    [["rgb(300, 0, 0)", "#fff"], /channel "300" must be 0–255/],
    [["rgb(0, 0 0)", "#fff"], /all commas or all spaces/],
    [["hsl(1turn 50% 50%)", "#fff"], /hue "1turn"/],
    [["#000", "rgba(0,0,0,2)"], /background .*alpha "2"/],
    [["#000"], /expected a foreground and a background/],
    [["#000", "#fff", "--large", "--ui"], /cannot be combined/],
    [["--pairs", pairsFile([{ foreground: "#000", bg: "#fff" }])], /unknown key "foreground"/],
    [["--pairs", pairsFile([{ fg: "#000", bg: "#fff", kind: "huge" }])], /kind must be one of text, large, ui/],
    [["--pairs", pairsFile("[{")], /cannot read .* as JSON/],
    [["--pairs", pairsFile([{ fg: "nope", bg: "#fff", label: "x" }])], /x: foreground "nope"/],
  ];
  for (const [args, message] of cases) {
    const r = run(args);
    assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}`);
    assert.match(r.stderr, message);
  }
});
