---

name: tdd
description: Test-driven development through black-box seams. Use when building a feature or fixing a bug test-first, when the user mentions red-green-refactor, or when deciding where a test goes, what it checks, which test environment it needs, or whether an edge case earns a test.
metadata: { adapted-from: "mattpocock/skills skills/engineering/tdd (SKILL.md, tests.md, mocking.md) (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Test-driven development

TDD is the **red → green → refactor** loop, run one vertical slice at a time.
Every test goes through a **seam**: the black-box interface where behaviour is
observed without reaching inside. Every test carries a one-line
**justification**: the behaviour it guards. A test that cannot state one is not
written.

## Seams

A seam is one of two things, and it comes from the spec or design, not from
the code you are about to write:

- **The public interface of a module**: what it exports, its CLI, its HTTP
  routes, the entry point other code imports. Internals are reached only
  through it.
- **The events of a state machine**: the test sends an event to a state and
  checks the next state and its outputs. The transition function is the seam;
  how a state is stored is not.

Record the seams under test where the work is specified (the spec, ticket or
design note), each with a line on what it catches and what it misses. If the
spec names none, write them there yourself before the first test, so review
can check them. Testing effort lands on those seams, not on every function.

## Before the loop

1. **Take the repo's test conventions.** Use the repo-ingest skill's profile
   for the package: its test runner, test script, file naming and location,
   assertion style and justification-comment style. They win over everything
   here. Where the profile has a gap, the defaults below apply; say so. Done
   when you know the command that runs one test file.
2. **Name the seams** as above. Done when each seam is written down in the
   spec or ticket.
3. **Tune the environment** to each test file: the least environment the
   seam needs. A test that touches no DOM runs in plain node, not jsdom or
   happy-dom; a pure function gets no database, network or container; a test
   that needs a real dependency gets the real one, local and fast. Set it
   per file (for example a `@vitest-environment` comment) when the repo's
   config default is heavier than the file needs. Done when every new test
   file runs in the least environment that can exercise its seam.

## The loop

Run it once per behaviour, one seam and one test per cycle.

1. **Red.** Write one test through a seam, with its justification comment
   directly above it. Default form, if the repo has none:
   `// Why: <the behaviour it guards, and what breaks for a caller without it>`.
   Run it and watch it fail **for the expected reason** (the assertion, not a
   typo or import error). Done when the failure message names the missing
   behaviour.
2. **Green.** Write the least code that makes it pass; anticipate no later
   test. Run that file. Done when it passes and the earlier tests still pass.
3. **Refactor.** With the bar green, tidy only the code this slice touched:
   names, duplication, the shape of the seam. Tests stay unchanged; if a
   refactor forces a test change, that test was coupled to internals: rewrite
   it through the seam. Done when the tests pass, typecheck and lint are
   clean, and no test changed.

Run typecheck and the single file each cycle, and the full suite once at the
end.

## Edge cases

Judge each candidate edge case with the least-change skill's questions before
writing a test for it: is it **real** (shown, not imagined) and **exposed**
(can that input reach this seam, past types and upstream validation)? Trust
boundaries are always exposed.

- Real and exposed, and handling it is better than failing: handle it, one
  test.
- Otherwise: make the code **fail clearly** (an error that names the case),
  and add no test unless that failure is part of the seam's contract.
- **Pile-up:** when one seam gathers more than about three edge-case tests,
  stop adding them. That many cases means the design leaks; raise an
  architecture check-in (what the cases have in common, and which type,
  state or boundary would remove them) before more tests.

## What a good test is

- It checks behaviour a caller can observe through the seam, and survives any
  refactor that keeps that behaviour.
- Its expected value comes from an independent source of truth: a literal, a
  worked example, the spec. Never recomputed the way the code computes it.
- It overlaps no other test: if two tests would fail for the same broken
  behaviour, keep the clearer one.
- It is strictly typed like production code: no `any`, no casts to silence
  the compiler. Build fixtures with real types or a typed builder.

Typed examples of good and bad tests, including a state-machine seam, are in
[tests.md](tests.md). Mocking rules are in [mocking.md](mocking.md): read it
before writing any mock.

## Anti-patterns

- **Implementation-coupled:** mocks internal collaborators, tests private
  functions, asserts call counts on its own modules, or verifies through a
  side channel (reading the database instead of calling the interface). The
  tell: it breaks on a refactor that keeps behaviour.
- **Tautological:** the assertion restates the implementation, so it passes
  by construction.
- **Mock drift:** a boundary mock does something the real dependency never
  would.
- **Horizontal slicing:** all tests first, then all code. Tests written
  before anything is learned check imagined shapes.
- **Heavy environment:** a DOM or database set up for a test that uses
  neither.

## Done

- Every new test sits on a recorded seam and has a justification line that
  names a behaviour.
- Every test was seen red for the expected reason before it went green.
- Each test file runs in the least environment it needs.
- Every edge case considered has a verdict; none piles up past the check-in.
- Tests and fixtures are strictly typed, and the full suite, typecheck and
  lint pass with the repo's own commands.
- To check justifications mechanically, run
  `npx -y @acharapakha/test-inventory@0.1.0 <package-dir> --require-justification`.

## Changes from the source

- The loop includes **refactor**, bounded to the slice with tests unchanged;
  the source left refactoring to review.
- Seams come from the spec or design (module interfaces, state-machine
  events) and are recorded there for review, instead of being confirmed live
  with the user.
- Added: a justification line on every test, test-environment tuning, the
  repo's own runner and conventions first, least-change edge-case judgment,
  and the edge-case pile-up check-in.
- Examples are strictly typed, and the state-machine example uses a plain
  typed state union and transition function.
- The pointer to a glossary and ADRs was dropped; the repo-ingest profile
  covers project conventions.
