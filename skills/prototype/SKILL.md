---

name: prototype
description: Build a throwaway prototype that answers one design question, defaulting to a typed state machine for logic. Use when a state model, flow or business rule needs checking against real cases before a spec, or when a UI's layout needs comparing as variants.
metadata: { adapted-from: "mattpocock/skills skills/engineering/prototype (SKILL.md, LOGIC.md, UI.md) (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Prototype

A prototype is **throwaway** code that answers **one question**. The question
decides the shape; the answer, not the code, is what survives.

## Pick a branch

- **"Does this logic, flow or state model hold up?"** → read
  [LOGIC.md](LOGIC.md). This is the default.
- **"What should this screen look like?"** → read [UI.md](UI.md).

If the question is ambiguous, choose by the surrounding code (a module →
logic; a page or component → UI) and write the choice at the top of the
prototype.

## Rules for both branches

1. **Labelled throwaway.** The file or route name contains `prototype`, its
   first lines say `PROTOTYPE, throwaway` and the question it answers, and it
   lives on its own branch, `prototype/<question-slug>`, which is never
   merged. Place it next to the code it explores, following the repo's
   layout (its `repo-ingest` profile).
2. **One command to run.** `node <file>.prototype.ts`, one HTML file opened
   by double-click, or one script from the repo's task runner.
3. **In memory.** State lives in memory. If the question is about
   persistence, use a scratch store named `prototype-wipe-me`.
4. **Runnable, not polished.** No tests, no error handling beyond what makes
   it run, no abstractions. Strict types stay: the liftable part is typed.
5. **Visible state.** After every event (logic) or variant switch (UI), show
   the full relevant state.
6. **Capture the answer.** Write the verdict and the question it settled as a
   ledger entry with the `evidence-discipline` skill, citing the prototype
   branch and commit. Fold validated decisions into the spec (the `to-spec`
   skill) or the real code; main keeps only the decision.

## Done

- The prototype's question is written at its top and has a recorded verdict.
- The prototype sits on its `prototype/` branch, labelled throwaway, and is
  absent from main.

## Changes from the source

Adapted from Matt Pocock's `prototype` (Copyright (c) 2026 Matt Pocock, MIT
License). Changes:

- The logic branch defaults to a typed state union plus a transition
  function, with no library; rejected events are explicit errors.
- The liftable module is strict TypeScript, run directly by Node; the HTML
  shell embeds its type-stripped output.
- Throwaway labelling is fixed: name, header line and `prototype/` branch.
- UI variants are judged in a real browser with the `ux-review` skill, and
  follow the project's own design system.
- The verdict goes to the evidence ledger, not only a tracker issue.
