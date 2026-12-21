// Black-box tests through the CLI, the interface the state-modeling skill calls.
// Each test states why it exists.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

interface Transition {
  from: string;
  event: string;
  to: string;
  guard?: string;
}
interface Machine {
  initial: string;
  states: string[];
  final: string[];
  events: string[];
  transitions: Transition[];
}

// A checkout: a guarded entry, a guarded branch with an unguarded fallback, a loop and two final states.
function order(): Machine {
  return {
    initial: "cart",
    states: ["cart", "paying", "retrying", "paid", "cancelled"],
    final: ["paid", "cancelled"],
    events: ["submit", "approve", "decline", "cancel"],
    transitions: [
      { from: "cart", event: "submit", to: "paying", guard: "hasItems" },
      { from: "cart", event: "cancel", to: "cancelled" },
      { from: "paying", event: "approve", to: "paid" },
      { from: "paying", event: "decline", to: "retrying", guard: "canRetry" },
      { from: "paying", event: "decline", to: "cancelled" },
      { from: "retrying", event: "submit", to: "paying" },
      { from: "retrying", event: "cancel", to: "cancelled" },
    ],
  };
}

function file(content: unknown, name = "machine.json"): string {
  const path = join(mkdtempSync(join(tmpdir(), "statechart-")), name);
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
}

function run(...args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

// Why: a sound machine must pass with exit 0, or the skill's validation gate would block every design.
test("validate accepts a sound machine", () => {
  const r = run("validate", file(order()));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout, "ok: 5 states, 4 events, 7 transitions\n");
});

// Why: each of these is a design fault the gate exists to catch; each must exit 1 and name the fault.
test("validate reports each design fault as an error", () => {
  const faults: readonly (readonly [string, (m: Machine) => void, string])[] = [
    [
      "unknown target",
      (m) => m.transitions.push({ from: "cart", event: "approve", to: "shipped" }),
      'unknown target state "shipped"',
    ],
    [
      "undeclared event",
      (m) => m.transitions.push({ from: "cart", event: "refund", to: "cancelled" }),
      'undeclared event "refund"',
    ],
    [
      "unreachable state",
      (m) => m.states.push("archived") && m.final.push("archived"),
      'state "archived" is unreachable',
    ],
    ["state with no transitions", (m) => m.final.pop(), 'state "cancelled" is a dead end'],
    [
      "state with only self-loops",
      (m) => {
        m.transitions = m.transitions.filter((t) => t.from !== "retrying");
        m.transitions.push({ from: "retrying", event: "submit", to: "retrying" });
      },
      'state "retrying" is a dead end',
    ],
    [
      "final state with a way out",
      (m) => m.transitions.push({ from: "paid", event: "cancel", to: "cancelled" }),
      'final state "paid" has outgoing transitions (cancel)',
    ],
    [
      "same event to two targets, unguarded",
      (m) => m.transitions.push({ from: "paying", event: "approve", to: "cancelled" }),
      'state "paying", event "approve": two unguarded transitions',
    ],
    [
      "guarded transition behind an unguarded one",
      (m) => m.transitions.push({ from: "paying", event: "decline", to: "cart", guard: "isFraud" }),
      'the transition to "cart" [isFraud] can never fire',
    ],
    [
      "one guard twice for an event",
      (m) => m.transitions.unshift({ from: "paying", event: "decline", to: "cart", guard: "canRetry" }),
      'guard "canRetry" is used twice',
    ],
  ];
  for (const [name, breakIt, message] of faults) {
    const machine = order();
    breakIt(machine);
    const r = run("validate", file(machine));
    assert.equal(r.status, 1, `${name}: ${r.stdout}`);
    assert.match(r.stdout, /^errors \(\d+\):\n/, name);
    assert.ok(r.stdout.includes(message), `${name}: ${r.stdout}`);
  }
});

// Why: warnings are advice, listed apart from errors, and must not fail the gate.
test("validate lists warnings apart and still exits 0", () => {
  const machine = order();
  machine.events.push("refund");
  machine.states.push("review", "audit");
  machine.transitions.push(
    { from: "cart", event: "approve", to: "review" },
    { from: "review", event: "submit", to: "audit" },
    { from: "audit", event: "submit", to: "review" },
  );
  const r = run("validate", file(machine));
  assert.equal(r.status, 0, r.stdout);
  assert.equal(
    r.stdout,
    [
      "warnings (3):",
      '  - state "review" cannot reach any final state',
      '  - state "audit" cannot reach any final state',
      '  - event "refund" is declared but no transition uses it',
      "ok: 7 states, 5 events, 10 transitions",
      "",
    ].join("\n"),
  );
});

// Why: the file is untrusted input; a typo in a key or a name must be reported, not silently ignored.
test("validate rejects a file that does not match the schema", () => {
  const r = run(
    "validate",
    file({ ...order(), intial: "cart", states: ["cart", "paying", "retrying", "paid", "cancelled", "on hold"] }),
  );
  assert.equal(r.status, 1);
  assert.ok(r.stdout.includes('machine: unknown key "intial"'), r.stdout);
  assert.ok(
    r.stdout.includes('states[5] must be a name (letters, digits and _, not starting with a digit), got "on hold"'),
    r.stdout,
  );
});

// Why: unusable input is a usage problem (exit 2), distinct from a machine that fails its checks (exit 1).
test("unreadable input and bad usage exit 2", () => {
  const notJson = run("validate", file("{ initial: cart }"));
  assert.equal(notJson.status, 2);
  assert.match(notJson.stderr, /is not valid JSON/);
  assert.equal(run("validate", "/nonexistent/machine.json").status, 2);
  const unknown = run("draw", file(order()));
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /unknown command "draw"/);
});

// Why: the trace is the evidence that a use case runs through the model; guard outcomes come from the caller
// and the first transition whose guard holds wins.
test("simulate prints the trace of a use case", () => {
  const r = run(
    "simulate",
    file(order()),
    "submit",
    "decline",
    "submit",
    "decline",
    "--guard",
    "hasItems=true",
    "--guard",
    "canRetry=true",
    "--expect",
    "retrying",
  );
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    [
      "cart",
      "  submit [hasItems=true] -> paying",
      "  decline [canRetry=true] -> retrying",
      "  submit -> paying",
      "  decline [canRetry=true] -> retrying",
      "end: retrying",
      "",
    ].join("\n"),
  );
});

// Why: a false guard must fall through to the next transition, so both branches of a decision can be simulated.
test("simulate falls through a false guard to the unguarded transition", () => {
  const r = run("simulate", file(order()), "--from", "paying", "decline", "--guard", "canRetry=false");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "paying\n  decline [canRetry=false] -> cancelled\nend: cancelled (final)\n");
});

// Why: an event the current state does not accept is the core failure the tool exists to show:
// it must exit 1 and name the step, the state and the event.
test("simulate fails clearly on an event the state does not accept", () => {
  const r = run("simulate", file(order()), "cancel", "submit");
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "cart\n  cancel -> cancelled\n");
  assert.equal(
    r.stderr,
    'statechart: step 2: state "cancelled" does not accept event "submit"; it accepts no events\n',
  );
});

// Why: a guard with no outcome must stop the run instead of being guessed, and when every guard is
// false the event is rejected like any other the state does not accept.
test("simulate never guesses a guard", () => {
  const missing = run("simulate", file(order()), "submit");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /guard "hasItems" has no value; pass --guard hasItems=true or --guard hasItems=false/);
  const allFalse = run("simulate", file(order()), "submit", "--guard", "hasItems=false");
  assert.equal(allFalse.status, 1);
  assert.match(allFalse.stderr, /state "cart", event "submit": no transition fires \(hasItems=false\)/);
  const typo = run("simulate", file(order()), "submit", "--guard", "hasItem=true");
  assert.equal(typo.status, 2);
  assert.match(typo.stderr, /the machine has no guard "hasItem"/);
});

// Why: --expect turns a use case into a check; ending in another state must fail.
test("simulate --expect fails when the run ends elsewhere", () => {
  const r = run("simulate", file(order()), "cancel", "--expect", "paid");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the run ended in "cancelled", expected "paid"/);
});

// Why: use cases are kept as files next to the machine; comments and line breaks must not become events.
test("simulate reads events from a file", () => {
  const events = file("# pay at once\nsubmit   # needs items\n\napprove\n", "pay.events");
  const r = run("simulate", file(order()), "--events", events, "--guard", "hasItems=true", "--expect", "paid");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /end: paid \(final\)\n$/);
});

// Why: a trace through a broken machine would be false evidence, so simulate refuses to run one.
test("simulate refuses a machine with errors", () => {
  const machine = order();
  machine.states.push("archived");
  const r = run("simulate", file(machine), "cancel");
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /is not a valid machine:\n {2}- state "archived" is unreachable/);
});

// Why: the diagram goes into docs, so its text is the contract: start marker, guard labels, final markers.
test("mermaid prints a stateDiagram-v2", () => {
  const r = run("mermaid", file(order()));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    [
      "stateDiagram-v2",
      "  [*] --> cart",
      "  cart --> paying: submit [hasItems]",
      "  cart --> cancelled: cancel",
      "  paying --> paid: approve",
      "  paying --> retrying: decline [canRetry]",
      "  paying --> cancelled: decline",
      "  retrying --> paying: submit",
      "  retrying --> cancelled: cancel",
      "  paid --> [*]",
      "  cancelled --> [*]",
      "",
    ].join("\n"),
  );
});

// Why: the table is how unhandled events are reviewed: every state and event pair shows its targets or "-".
test("table prints every state and event pair", () => {
  const r = run("table", file(order()));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    [
      "| state | submit | approve | decline | cancel |",
      "|---|---|---|---|---|",
      "| cart (initial) | paying [hasItems] | - | - | cancelled |",
      "| paying | - | paid | retrying [canRetry]; cancelled | - |",
      "| retrying | paying | - | - | cancelled |",
      "| paid (final) | - | - | - | - |",
      "| cancelled (final) | - | - | - | - |",
      "",
    ].join("\n"),
  );
});

// Why: paths seed black-box tests, so each state needs a shortest event sequence with the guards it relies on.
test("paths prints the shortest event path to each state", () => {
  const r = run("paths", file(order()));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    [
      "cart: (initial)",
      "paying: submit[hasItems]",
      "retrying: submit[hasItems] decline[canRetry]",
      "paid: submit[hasItems] approve",
      "cancelled: cancel",
      "",
    ].join("\n"),
  );
});
