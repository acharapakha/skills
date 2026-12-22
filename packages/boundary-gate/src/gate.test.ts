// Black-box tests of the boundary-enforcement skill's dependency-cruiser config,
// run through the depcruise CLI exactly as a repo's CI runs it. The fixture is the
// allowed shape: a feature composing two domains, a domain using a module, each
// through its entry point. Each violation case adds one file and must trip exactly
// its own rule, so an over-broad or dead rule fails here.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const PACKAGE = join(import.meta.dirname, "..");
const FIXTURE = join(PACKAGE, "fixture");
const CONFIG = join(PACKAGE, "../../skills/boundary-enforcement/dependency-cruiser.config.cjs");
const DEPCRUISE = join(PACKAGE, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs");

interface Result {
  readonly exitCode: number | null;
  readonly cruised: number;
  readonly rules: readonly string[];
}

/** Copies the fixture, adds `files`, and runs the gate on it, with `packageEntries` set in the config. */
function gate(files: Readonly<Record<string, string>>, packageEntries: readonly string[] = []): Result {
  const dir = mkdtempSync(join(tmpdir(), "boundary-gate-"));
  cpSync(FIXTURE, dir, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const template = readFileSync(CONFIG, "utf8");
  const config = template.replace("PACKAGE_ENTRIES = []", `PACKAGE_ENTRIES = ${JSON.stringify(packageEntries)}`);
  if (packageEntries.length > 0 && config === template) throw new Error("PACKAGE_ENTRIES is not in the template");
  writeFileSync(join(dir, ".dependency-cruiser.cjs"), config);
  // The default `err` output, as CI runs it: one "error <rule>: from → to" line per violation.
  const r = spawnSync(process.execPath, [DEPCRUISE, "src", "--config", ".dependency-cruiser.cjs"], {
    cwd: dir,
    encoding: "utf8",
  });
  const counted = /(\d+) modules, \d+ dependencies cruised/.exec(r.stdout);
  if (counted?.[1] === undefined) throw new Error(`depcruise gave no summary (exit ${String(r.status)}): ${r.stderr}`);
  const rules = [...new Set(Array.from(r.stdout.matchAll(/^\s+error ([a-z-]+): /gm), (m) => m[1] ?? ""))].sort();
  return { exitCode: r.status, cruised: Number(counted[1]), rules };
}

// Why: the allowed shape must pass, and the files must really be parsed (0 modules
// cruised means the TypeScript version is unsupported and every rule is silently dead).
test("the allowed shape passes", () => {
  const r = gate({});
  assert.deepEqual(r.rules, []);
  assert.equal(r.exitCode, 0);
  assert.ok(r.cruised >= 9, `only ${r.cruised} modules cruised`);
});

const violations: ReadonlyArray<readonly [rule: string, file: string, text: string]> = [
  // Through the other domain's entry point, so only the isolation rule can catch it.
  [
    "no-domain-to-domain",
    "src/domains/billing/lib/peek.ts",
    'import { placeOrder } from "../../ordering/index.ts";\nexport const peek = placeOrder;\n',
  ],
  [
    "no-domain-to-feature",
    "src/domains/billing/lib/up.ts",
    'import { checkout } from "../../../features/checkout/index.ts";\nexport const up = checkout;\n',
  ],
  [
    "no-module-to-domain-or-feature",
    "src/modules/money/lib/up.ts",
    'import { invoiceLine } from "../../../domains/billing/index.ts";\nexport const up = invoiceLine;\n',
  ],
  [
    "entry-point-only-from-outside",
    "src/deep.ts",
    'import { invoiceLine } from "./domains/billing/lib/invoice.ts";\nexport const deep = invoiceLine;\n',
  ],
  [
    "entry-point-only-across-units",
    "src/features/checkout/deep.ts",
    'import { invoiceLine } from "../../domains/billing/lib/invoice.ts";\nexport const deep = invoiceLine;\n',
  ],
  [
    "tests-through-entry-points",
    "src/domains/ordering/tests/deep.test.ts",
    'import { placeOrder } from "../lib/order.ts";\nexport const deep = placeOrder;\n',
  ],
  [
    "tests-folder-is-private",
    "src/domains/ordering/lib/fixture-user.ts",
    'import { placed } from "../tests/order.test.ts";\nexport const used = placed;\n',
  ],
];

for (const [rule, file, text] of violations) {
  // Why: each forbidden import fails the gate, and only through its own rule.
  test(`${rule} fails the gate`, () => {
    const r = gate({ [file]: text });
    assert.deepEqual(r.rules, [rule]);
    assert.notEqual(r.exitCode, 0);
  });
}

// Why: a runtime cycle fails, a cycle made only of type imports does not.
test("no-circular catches runtime cycles only", () => {
  const cycle = (kind: string) => ({
    "src/modules/money/lib/a.ts": `import ${kind}{ B } from "./b.ts";\nexport class A { b?: B; }\n`,
    "src/modules/money/lib/b.ts": `import ${kind}{ A } from "./a.ts";\nexport class B { a?: A; }\n`,
  });
  assert.deepEqual(gate(cycle("")).rules, ["no-circular"]);
  assert.deepEqual(gate(cycle("type ")).rules, []);
});

// Why: a package's entry file is public only when listed; without this, letting one
// package expose src/index.ts would open every unit's src/index.ts, or the package itself.
test("only a listed package entry is importable from outside its unit", () => {
  const entry = "src/modules/widget/src/index.ts";
  const units = {
    [entry]: 'export { widget } from "./private.ts";\n',
    "src/modules/widget/src/private.ts": "export const widget = 1;\n",
    "src/modules/plain/src/index.ts": "export const widget = 2;\n",
  };
  const importers = [
    ["entry-point-only-from-outside", "src/app.ts", "./modules"],
    ["entry-point-only-across-units", "src/features/checkout/use.ts", "../../modules"],
    ["tests-through-entry-points", "src/domains/ordering/tests/use.test.ts", "../../../modules"],
  ] as const;
  for (const [rule, file, modules] of importers) {
    const rulesFor = (target: string, entries: readonly string[]) =>
      gate({ ...units, [file]: `export { widget } from "${modules}/${target}";\n` }, entries).rules;
    assert.deepEqual(rulesFor("widget/src/index.ts", [entry]), []);
    assert.deepEqual(rulesFor("widget/src/index.ts", []), [rule]);
    assert.deepEqual(rulesFor("widget/src/private.ts", [entry]), [rule]);
    assert.deepEqual(rulesFor("plain/src/index.ts", [entry]), [rule]);
  }
});
