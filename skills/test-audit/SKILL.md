---

name: test-audit
description: Audit an existing test suite for overlapping tests, tests coupled to internals, missing justifications, mis-tuned test environments and edge-case pile-ups, with a file:line finding and an action for each. Use when reviewing a test suite or a PR's tests, before trusting a suite as a safety net, or when tests feel slow, brittle or bloated.
---

# Test audit

A suite earns its keep when every test guards one behaviour, through a
black-box **seam**, in the least environment it needs, and says why it
exists. The audit finds each test that falls short and names the **action**
that fixes it. It changes no test itself; the findings are the output.

The inventory is deterministic, so it comes from a tool,
`@acharapakha/test-inventory`. Run it as
`npx -y @acharapakha/test-inventory@0.1.0 <dir>` (`--format md` for a
readable view). For JS/TS test files it lists every test with its line, name
and the comment directly above it (its justification), each file's runner and
environment with their source, and the lines that signal DOM use, mocks of
relative modules, spies, call assertions and relative imports. Signals are
line matches, so they can hit fixture strings: read each one. It reads files
only. Files it lists under `skipped` (for example Python tests) you inventory
by reading.

## Steps

1. **Profile.** Use the repo-ingest skill's profile for each package in
   scope: its test runner, test config and justification-comment convention.
   Done when you know each package's runner and where its environment is set.
2. **Inventory.** Run the tool on each package. Done when every test file in
   scope is in an inventory, or read by hand if skipped.
3. **Map the seams.** For each module under test, write down its black-box
   interface: what `package.json` `exports`, `main` or `bin` expose, the
   entry file other code imports, the routes, or the events of its state
   machine, as the spec or design names them. Done when each test file is
   matched to the seam it should test through.
4. **Check every test** against the five finding classes below. Done when
   each test is either clean or has a finding.
5. **Report** as below. Done when every finding has file:line, class,
   evidence and action, and every pile-up has a check-in note.

## Finding classes

Each class names its evidence and its usual action.

### Overlap

Two tests that would fail for the same broken behaviour. Compare
justifications and assertions within each seam: same input class, same
observable outcome. Also a test that repeats, inside a bigger test, what a
smaller test already checks.
**Action:** delete the weaker one, or merge the two into one test with one
justification.

### Coupled to internals

The test reaches past the seam. Evidence: a mock of a relative module (the
code's own), a spy on its own module, call-count or call-order assertions on
its own collaborators, an import of a file that is not the seam (check the
tool's relative imports against step 3), private state read directly, or a
check through a side channel (querying the database the interface writes).
Mocks and call assertions at a system boundary (network, clock, payment
client) are fine.
**Action:** rewrite through the interface, or delete when the interface test
already covers it.

### Missing or empty justification

No comment directly above the test, an empty one (`// Why:` alone), or one
that restates the name or the code ("tests foo", "calls bar") instead of the
behaviour it guards and why a caller needs it.
**Action:** add the justification. If none can be written, delete the test.

### Mis-tuned environment

The environment is heavier than the tests need: jsdom or happy-dom where the
file shows no DOM use; a database, server or container started for pure
functions; global setup that every file pays for and few use. Also the
opposite: DOM use in a node environment, which fails or hides behind globals.
An environment the tool reports as `unresolved` (per-glob or per-project
config) is read from the config by hand.
**Action:** move the environment: a per-file pragma, a narrower config
glob, or split the file so the heavy setup serves only the tests that need
it.

### Edge-case pile-up

One seam with many tests that each cover a special input or state (more than
about three, or more than its main-path tests). Judge each with the
least-change skill's questions: is it real, is it exposed? A pile-up is a
design signal: the type, state model or boundary lets too many invalid
inputs reach the code.
**Action:** an **architecture check-in**, not more tests: name the seam, list
the cases, say what they share, and propose the type, state or boundary
change that would remove them. Cases that are not real or not exposed:
delete their tests and make the code fail clearly.

## Report

Open with the totals (tests, files, findings per class) and the one or two
actions that matter most. Then one table, ordered by file and line:

| Location              | Class                | Evidence                                                | Action                       |
| --------------------- | -------------------- | ------------------------------------------------------- | ---------------------------- |
| `src/cart.test.ts:42` | coupled to internals | `vi.mock("./db")` at :3, `toHaveBeenCalledTimes` at :47 | rewrite through `checkout()` |

Then one check-in note per pile-up. Record the audit as a claim with the
evidence-discipline skill: the tool command, its version and the commit.

## Done

- Every test in scope was inventoried and checked against all five classes.
- Every finding has file:line, class, evidence and one action: delete,
  merge, rewrite through the interface, move the environment, add the
  justification, or architecture check-in.
- Every pile-up has a check-in note; no finding asks for more edge-case
  tests.
- Nothing in the suite was edited by the audit.
