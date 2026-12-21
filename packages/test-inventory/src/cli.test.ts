// Black-box tests through the CLI, the interface the test-audit and tdd skills call.
// Fixture files are written as arrays of lines so this file's own inventory stays honest.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { FileReport, Inventory } from "./inventory.ts";

const CLI = join(import.meta.dirname, "cli.ts");

function repoWith(files: Record<string, readonly string[]>): string {
  const dir = mkdtempSync(join(tmpdir(), "test-inventory-"));
  for (const [path, lines] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), lines.join("\n"));
  }
  return dir;
}

function run(args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

function inventory(dir: string): Inventory {
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Inventory;
}

function file(inv: Inventory, path: string): FileReport {
  const f = inv.files.find((x) => x.path === path);
  assert.ok(f, `${path} not in inventory`);
  return f;
}

const CART_TEST = [
  'import { describe, expect, it, test, vi } from "vitest";',
  'import { checkout } from "../src/cart.ts";',
  'import * as db from "../src/db.ts";',
  'vi.mock("../src/db.ts");',
  "",
  'describe("cart", () => {',
  "  // Why: a paid cart is the one outcome users pay for.",
  '  it("confirms a valid cart", () => {',
  '    expect(checkout({ items: 1 }).status).toBe("confirmed");',
  "  });",
  "",
  "  // Why:",
  '  test.each([[1], [2]])("counts %i items", (n: number) => {',
  "    expect(n).toBeGreaterThan(0);",
  "  });",
  "",
  '  it.skip("saves the order", () => {',
  '    const save = vi.spyOn(db, "save");',
  "    checkout({ items: 1 });",
  "    expect(save).toHaveBeenCalledTimes(1);",
  "  });",
  "});",
];

// Why: the main case. Each test, its justification status and the coupling signals are what the audit reads.
test("vitest suite: tests with justification status, config environment and coupling signals", () => {
  const dir = repoWith({
    "vitest.config.ts": ["export default {", "  test: {", '    environment: "jsdom",', "  },", "};"],
    "test/cart.test.ts": CART_TEST,
  });
  const inv = inventory(dir);
  const f = file(inv, "test/cart.test.ts");
  assert.deepEqual(f.runner, { value: "vitest", source: "test/cart.test.ts:1" });
  assert.deepEqual(f.environment, { value: "jsdom", source: "vitest.config.ts:3" });
  assert.deepEqual(
    f.tests.map((t) => [t.line, t.name, t.justification.status]),
    [
      [8, "confirms a valid cart", "present"],
      [13, "counts %i items", "empty"],
      [17, "saves the order", "missing"],
    ],
  );
  assert.equal(f.tests[0]?.justification.text, "Why: a paid cart is the one outcome users pay for.");
  assert.deepEqual(f.domSignals, []);
  assert.deepEqual(f.internalMocks, [{ line: 4, text: "../src/db.ts" }]);
  assert.deepEqual(f.spies, [{ line: 18, text: "db" }]);
  assert.deepEqual(f.callAssertions, [{ line: 20, text: ".toHaveBeenCalledTimes" }]);
  assert.deepEqual(
    f.relativeImports.map((x) => x.text),
    ["../src/cart.ts", "../src/db.ts"],
  );
  assert.deepEqual(inv.summary, { files: 1, tests: 3, justification: { present: 1, empty: 1, missing: 1 } });
});

// Why: a mis-tuned environment is only visible if the tool says which setting applies and where it came from.
test("environment comes from a pragma, else the nearest config, else the runner default; per-glob setups are unresolved", () => {
  const dir = repoWith({
    "jest.config.js": ["module.exports = {", '  testEnvironment: "jsdom",', "};"],
    "a/pragma.test.ts": ["/** @jest-environment node */", 'it("x", () => {});'],
    "a/config.test.ts": ['it("x", () => {});', 'const fixture = "/** @vitest-environment node */";'],
    "b/package.json": ['{ "jest": { "testEnvironment": "node" } }'],
    "b/pkg.test.js": ['it("x", () => {});'],
    "c/vitest.config.mts": ["export default { test: { projects: ['x'] } };"],
    "c/glob.test.ts": ['import { it } from "vitest";', 'it("x", () => {});'],
    "d/plain.test.ts": ['import { test } from "node:test";', 'test("x", () => {});'],
  });
  const inv = inventory(dir);
  const env = (path: string) => file(inv, path).environment;
  assert.deepEqual(env("a/pragma.test.ts"), { value: "node", source: "a/pragma.test.ts:1" });
  assert.deepEqual(env("a/config.test.ts"), { value: "jsdom", source: "jest.config.js:2" });
  assert.deepEqual(env("b/pkg.test.js"), { value: "node", source: "b/package.json:1" });
  assert.equal(env("c/glob.test.ts").value, "unresolved");
  assert.deepEqual(env("d/plain.test.ts"), { value: "node", source: "node:test default" });
});

// Why: this flag is how a repo enforces justifications in CI; it must fail on exactly the unjustified tests.
test("--require-justification exits 1 naming each unjustified test, and 0 when all are justified", () => {
  const bad = run([repoWith({ "test/cart.test.ts": CART_TEST }), "--require-justification"]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /2 test\(s\) without a justification/);
  assert.match(bad.stderr, /test\/cart\.test\.ts:13 counts %i items: justification empty/);
  assert.match(bad.stderr, /test\/cart\.test\.ts:17 saves the order: justification missing/);
  const good = repoWith({ "x.test.ts": ["/* Why: guards x. */", 'test("x", () => {});'] });
  assert.equal(run([good, "--require-justification"]).status, 0);
});

// Why: a repo is untrusted input; the scan stays inside the root and out of dependencies and build output.
test("symlinks, node_modules, dist and dot folders are not scanned; Python tests are listed as skipped", () => {
  const outside = repoWith({ "evil.test.ts": ['test("outside", () => {});'] });
  const dir = repoWith({
    "node_modules/x/a.test.js": ['test("dep", () => {});'],
    "dist/a.test.js": ['test("built", () => {});'],
    ".cache/a.test.ts": ['test("cached", () => {});'],
    "tests/test_cart.py": ["def test_cart():", "    pass"],
    "src/__tests__/real.ts": ['test("real", () => {});'],
  });
  symlinkSync(outside, join(dir, "linked"));
  const inv = inventory(dir);
  assert.deepEqual(
    inv.files.map((f) => f.path),
    ["src/__tests__/real.ts"],
  );
  assert.deepEqual(
    inv.skipped.map((s) => s.path),
    ["tests/test_cart.py"],
  );
  assert.ok(!JSON.stringify(inv).includes(outside));
});

// Why: the inventory is evidence in a review; the same files must give identical output, and md must render it.
test("output is deterministic, and --format md renders tests, signals and the summary", () => {
  const dir = repoWith({ "test/cart.test.ts": CART_TEST });
  assert.equal(run([dir]).stdout, run([dir]).stdout);
  const md = run([dir, "--format", "md"]);
  assert.equal(md.status, 0);
  assert.match(md.stdout, /\*\*3 tests in 1 files\.\*\* Justification: 1 present, 1 empty, 1 missing\./);
  assert.match(md.stdout, /\| 17 \| saves the order \| \*\*missing\*\* \|/);
  assert.match(md.stdout, /- Mocks of relative modules: 4 `\.\.\/src\/db\.ts`/);
});

// Why: callers need a clear failure, not an inventory of the wrong folder.
test("a missing folder or bad option fails with exit 2", () => {
  assert.equal(run(["/nonexistent/test-inventory-test"]).status, 2);
  assert.equal(run([".", "--format", "yaml"]).status, 2);
  assert.match(run(["--help"]).stdout, /Usage: test-inventory/);
});
