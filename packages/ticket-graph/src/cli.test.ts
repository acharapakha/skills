// Black-box tests through the CLI, the interface the to-tickets skill calls.
// Each test states why it exists.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

interface Plan {
  tickets: { id: string; title: string; blockedBy: string[] }[];
}

function planFile(content: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "ticket-graph-")), "plan.json");
  writeFileSync(file, content);
  return file;
}

function run(args: readonly string[], input?: string) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", ...(input === undefined ? {} : { input }) });
}

function waves(plan: Plan, format: "json" | "md" = "json") {
  return run(["waves", planFile(JSON.stringify(plan)), "--format", format]);
}

const t = (id: string, ...blockedBy: string[]) => ({ id, title: `Ticket ${id}`, blockedBy });

// Why: the main case. Agents take tickets wave by wave, so independent tickets must share a wave and order must hold.
test("diamond graph: layers into waves, input order kept within a wave, extra fields ignored", () => {
  const plan = { tickets: [t("D", "B", "C"), t("B", "A"), { ...t("A"), acceptance: ["x"] }, t("C", "A"), t("E")] };
  const r = waves(plan);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { waves: [["A", "E"], ["B", "C"], ["D"]] });
});

// Why: a cycle means no ticket in it can ever start; the error must name the loop so the plan can be fixed.
test("cycle: exit 1 and the cycle is named", () => {
  const r = waves({ tickets: [t("A"), t("B", "A", "D"), t("C", "B"), t("D", "C"), t("E", "D")] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cycle: B -> D -> C -> B/);
  assert.equal(r.stdout, "");
});

// Why: a typo in a blocker or a reused id silently drops an edge; every such error must be reported at once.
test("unknown blocker, self-block and duplicate id: all reported, exit 1", () => {
  const r = waves({ tickets: [t("A", "Z"), t("B", "B"), t("A")] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicate id "A"/);
  assert.match(r.stderr, /"A" is blocked by "Z", which is not a ticket in the plan/);
  assert.match(r.stderr, /"B" is blocked by itself/);
});

// Why: each ticket must name its blockers explicitly; a missing blockedBy is an unstated dependency, not "none".
test("missing blockedBy or malformed input: exit 1 with the field named", () => {
  const r = run(["waves", planFile(JSON.stringify({ tickets: [{ id: "A", title: "a" }] }))]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /tickets\[0\]: "blockedBy" must be an array of ticket ids \(use \[\] for none\)/);
  const bad = run(["waves", planFile("{ not json")]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /not valid JSON/);
});

// Why: the Markdown table goes into human-imported plans and PRs; it must carry wave, title and blockers.
test("--format md from stdin prints the wave table", () => {
  const r = run(["waves", "-", "--format", "md"], JSON.stringify({ tickets: [t("A"), t("B", "A")] }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    "| Wave | Ticket | Title | Blocked by |\n|---|---|---|---|\n| 1 | A | Ticket A | none |\n| 2 | B | Ticket B | A |\n",
  );
});

// Why: usage errors must be told apart from an invalid plan (exit 2 versus 1) so callers can react.
test("usage errors exit 2", () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(["frontier", "x.json"]).status, 2);
  assert.equal(run(["waves"]).status, 2);
  assert.equal(run(["waves", "/no/such/plan.json"]).status, 2);
});
