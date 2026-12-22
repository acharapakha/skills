# Code review checklists

The Standards axis walks these ten areas over every hunk of the diff. Each
item is a question; a "yes" is a candidate finding, which still needs step 5
(verify) of [SKILL.md](SKILL.md). The repo's own rules override every item
here, and anything tooling already enforces is skipped.

Where a check is mechanical (a banned pattern, an import rule), the best fix
names the lint rule or config that would enforce it from now on.

## 1. Correctness

- Does the code do what its name, types and tests claim, on every path? Check
  empty, missing, duplicate and boundary inputs that can reach it.
- Are errors handled where they arise, and does each one reach the caller, the
  log or the UI?
- Can concurrent or repeated calls (retries, double submits, re-renders)
  break it? Is shared state mutated where callers do not expect it?
- Does a changed signature, schema or contract leave a caller, migration or
  stored record behind? Find every caller (`grep -rn`).

Evidence: the line, plus the input that breaks it, ideally a failing test or
a command and its output.

## 2. Repo conventions first

- Does the change follow each rule from the profile and the agent docs:
  layout, naming, error style, test placement, scripts, tooling choices?
- Does it bring in a second way of doing something the repo already does
  (another HTTP client, logger, test runner, state library)?

Cite the rule as file:line. A convention you only observed (several files
agree, nothing written) is at most Medium, and says "observed".

## 3. State machines

- Is there logic that is really a state machine, held as boolean flags
  (`isLoading`, `isError`, `isDone`) whose combinations include impossible
  ones?
- Is a status string compared and set in several places, with transitions
  scattered across handlers, callbacks or effects?
- Does an event that the current state should not accept pass silently?

Fix: one typed state union plus one transition function; an event a state
does not accept is an explicit error. For design depth, use the
`state-modeling` skill if it is installed.

## 4. Boundaries

- Does one domain import another domain? Does anything import a module's
  internals instead of its entry point (deep paths, `src/internal/...`)?
- Does a feature reach past a module's interface into its data or storage?
- Could a new package be a folder (not published, deployed alone or with own
  dependencies)?
- Does a third-party dependency leak its types across the code instead of
  staying behind the module that wraps it?

If the repo has a boundary tool (e.g. dependency-cruiser), check whether its
rules cover the case; if not, the fix adds the rule. For design depth, use
the `domain-boundaries` skill if it is installed.

## 5. Typing

- Any `any`, `as` cast, non-null `!`, `@ts-ignore` / `@ts-expect-error`, or
  lint-disable comment added? In Python: `Any`, `cast()`, `# type: ignore`.
- Is data from outside (JSON, env, network, files, user input) typed by
  assertion instead of parsed and checked?
- Could a union or branded type make an invalid value unrepresentable where
  the code now checks it at run time?

A suppression is acceptable only with a comment that says why and a narrower
alternative is not available; otherwise it is High.

## 6. Tests

- Does each new behaviour have a test, through the public interface (the
  module's entry point, the CLI, the HTTP API), not its internals?
- Is each test justified: what it guards, in the repo's style (e.g. a one-line
  "why" comment)? Does it overlap an existing test?
- Are mocks only at system boundaries (network, clock, third parties)?
- Is the test environment the lightest that works: a node environment for
  non-DOM code, no database for pure functions, no sleeps where a clock or
  event will do?
- Is a pile of edge-case tests growing around one unit? That points to a
  design problem, not to more tests.

For depth, use the `tdd` skill if it is installed.

## 7. Least change, both ways

Apply the review steps of the `least-change` skill: over-engineering
(complexity with no real, exposed case) and silent failure (an unhandled case
that does not fail clearly). Report each with its case, the question it fails
and the smaller or clearer alternative.

## 8. Security

- Is every input that crosses a trust boundary (user, network, file, other
  service, CI event) validated, and escaped where it is used?
- Injection: SQL, shell, path traversal, HTML or template, deserialisation,
  untrusted values interpolated into CI `run:` steps.
- Secrets: in code, config, logs, arguments, errors or test fixtures?
- Authorisation: does each new endpoint, command or job check who may call
  it? Do CI workflows keep least-privilege `permissions`?
- Dependencies: is a new or bumped dependency needed, at its latest version,
  and free of known advisories (`pnpm audit` or the repo's equivalent)?

This is a screen, not an audit. For depth, or whenever the diff touches
auth, crypto, payments or CI permissions, use the `security-review` skill if
it is installed, and say in the report that a deeper review is due.

## 9. UX

Only for diffs that change a UI.

- Is there evidence the change was seen in a real browser: a screenshot, a
  recording, or a browser test run?
- Are new states (loading, empty, error) and keyboard focus handled?

To judge the UI itself, use the `ux-review` skill if it is installed. Without
browser evidence, report "UX not checked in a browser" as High for user-facing
changes.

## 10. Efficiency

- Does the change add CI cost: a job with no path filter, a cache miss
  (unkeyed or wrongly keyed), a duplicated install or build, no timeout?
- Do the tests cost more than they need: a heavy environment, real network
  or database where a seam would do, serial runs that could be parallel?
- Does the code add an obvious hot-path cost: a query in a loop, repeated
  parsing, unbounded reads?

Each finding states the measured or estimated cost (time, minutes, calls).

## Smell baseline (judgement calls)

Fowler's code smells (_Refactoring_, ch. 3) apply even when a repo documents
nothing. Each is a labelled heuristic ("possible Feature Envy"), at most
Medium, and the repo overrides it.

- **Mysterious Name:** the name does not say what it does. Rename.
- **Duplicated Code:** the same shape in several hunks. Extract it.
- **Feature Envy:** a function uses another module's data more than its own.
  Move it there.
- **Data Clumps:** the same fields travel together. Give them one type.
- **Primitive Obsession:** a string or number stands for a domain concept.
  Give it its own type.
- **Repeated Switches:** the same switch on the same type in several places.
  One map or one dispatch.
- **Shotgun Surgery:** one change edits many files. Gather what changes
  together.
- **Divergent Change:** one module changes for unrelated reasons. Split it.
- **Speculative Generality:** hooks for needs nobody has (see area 7).
- **Message Chains:** `a.b().c().d()`. Hide the walk behind one call.
- **Middle Man:** a function that only delegates. Call the target directly.
- **Refused Bequest:** a subtype ignores most of what it inherits. Use
  composition.
