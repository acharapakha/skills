// Black-box tests through the CLI, the interface skills call.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

const LEDGER = `# Evidence ledger

## Decisions
| ID | Statement | Evidence | Status |
|---|---|---|---|
| D-001 | Use Markdown. | U-20261221-01 | user-confirmed |

## Claims made by agents
| ID | Claim | Evidence | Status |
|---|---|---|---|
| C-001 | Repo uses SHA-256. | git ls-remote | verified |
| C-009 | Something old. | memory | **unverified** |

## Suggestions awaiting decision
| ID | Suggestion | Evidence or reason | Status |
|---|---|---|---|
| S-001 | Add branch protection. | judgment | pending |
`;

function workspace(): { dir: string; ledger: string; citations: string } {
  const dir = mkdtempSync(join(tmpdir(), "ledger-"));
  const ledger = join(dir, "ledger.md");
  const citations = join(dir, "citations");
  writeFileSync(ledger, LEDGER);
  mkdirSync(citations);
  return { dir, ledger, citations };
}

function run(ws: { ledger: string; citations: string }, args: readonly string[], input = "") {
  const r = spawnSync(process.execPath, [CLI, ...args, "--ledger", ws.ledger, "--citations", ws.citations], {
    input,
    encoding: "utf8",
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// The core promise of a citation: what goes in is exactly what comes back.
test("cite stores a message verbatim and show returns it unchanged", () => {
  const ws = workspace();
  const message = "don't stop, it's fine | ok\n\n  indented line\n> quoted already";
  const cite = run(ws, ["cite", "--date", "2026-12-21"], `${message}\n`);
  assert.equal(cite.code, 0, cite.err);
  assert.equal(cite.out, "U-20261221-01\n");
  const show = run(ws, ["show", "U-20261221-01"]);
  assert.equal(show.out, `${message}\n`);
});

// IDs must stay unique and ordered within a day's file.
test("cite numbers after the highest existing ID in that day's file", () => {
  const ws = workspace();
  writeFileSync(join(ws.citations, "2026-12-21.md"), "# x\n\n### U-20261221-07\n> earlier\n");
  assert.equal(run(ws, ["cite", "--date", "2026-12-21"], "next").out, "U-20261221-08\n");
});

// An entry lands in its own kind's table with the next ID, escaped so the table stays intact.
test("add appends a claim under the claims table with the next ID", () => {
  const ws = workspace();
  const r = run(ws, [
    "add",
    "--kind",
    "claim",
    "--statement",
    "a | b",
    "--evidence",
    "npm view x",
    "--status",
    "verified",
  ]);
  assert.equal(r.out, "C-010\n");
  const lines = readFileSync(ws.ledger, "utf8").split("\n");
  const at = lines.indexOf("| C-010 | a \\| b | npm view x | verified |");
  assert.equal(lines[at - 1]?.startsWith("| C-009 |"), true);
});

// EV-9: an unchecked claim must say what would verify it; refusing leaves the ledger untouched.
test("an unverified claim without --verify-by is refused and nothing is written", () => {
  const ws = workspace();
  const r = run(ws, ["add", "--kind", "claim", "--statement", "x", "--evidence", "memory", "--status", "unverified"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /verify-by/);
  assert.equal(readFileSync(ws.ledger, "utf8"), LEDGER);
});

// Supersession is how the append-only ledger corrects itself; a dangling link would break the trail.
test("supersedes must name an existing entry", () => {
  const ws = workspace();
  const bad = run(ws, ["add", "--kind", "decision", "--statement", "x", "--evidence", "U-1", "--supersedes", "D-099"]);
  assert.equal(bad.code, 1);
  const good = run(ws, [
    "add",
    "--kind",
    "decision",
    "--statement",
    "Use JSON.",
    "--evidence",
    "U-2",
    "--supersedes",
    "D-001",
  ]);
  assert.equal(good.out, "D-002\n");
  assert.match(
    readFileSync(ws.ledger, "utf8"),
    /\| D-002 \| Supersedes D-001\. Use JSON\. \| U-2 \| user-confirmed \|/,
  );
});

// The one allowed in-place edit is the suggestion transition pending -> accepted|rejected.
test("resolve moves a pending suggestion once, and never edits claims", () => {
  const ws = workspace();
  assert.equal(run(ws, ["resolve", "S-001", "accepted", "--by", "D-001"]).code, 0);
  assert.match(
    readFileSync(ws.ledger, "utf8"),
    /\| S-001 \| Add branch protection\. \| judgment \| accepted \(D-001\) \|/,
  );
  assert.match(run(ws, ["resolve", "S-001", "rejected", "--by", "D-001"]).err, /only a pending suggestion/);
  assert.match(run(ws, ["resolve", "C-001", "accepted", "--by", "D-001"]).err, /superseded, not edited/);
});

// Finding open items is the main read path; an item a later entry replaced is no longer open.
test("query filters by status and kind, and hides superseded entries unless --all", () => {
  const ws = workspace();
  assert.equal(
    run(ws, ["query", "--status", "unverified"]).out,
    "| C-009 | Something old. | memory | **unverified** |\n",
  );
  assert.equal(run(ws, ["query", "--kind", "suggestion"]).out.startsWith("| S-001 |"), true);
  run(ws, [
    "add",
    "--kind",
    "claim",
    "--statement",
    "Checked now.",
    "--evidence",
    "test run",
    "--status",
    "verified",
    "--supersedes",
    "C-009",
  ]);
  assert.equal(run(ws, ["query", "--status", "unverified"]).out, "");
  assert.match(run(ws, ["query", "--status", "unverified", "--all"]).out, /C-009/);
});
