---

name: implement
description: Implement a ticket or spec on its task branch in small verified steps, each running the repo's own checks, and finish with evidence. Use when a ticket or spec is ready to build, or when continuing implementation on a task branch.
metadata: { adapted-from: "mattpocock/skills skills/engineering/implement/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Implement

Build one ticket or spec on its **task branch**, in small **steps** that each
leave the branch green, and finish with evidence for every acceptance
criterion. The repo's own checks are the judge, and its own conventions win
over your defaults.

**Scope.** This skill builds one task. Choosing the next task, running tasks
in parallel, merging, and resolving conflicts on other branches belong to
the orchestrator or the human. The task ends with the branch handed back.

## Steps

1. **Load the task.** Fetch the ticket and its spec and state the title.
   List the acceptance criteria, the test seams and the state machines it
   names. If the reference is ambiguous or a criterion is unclear, take it
   through the `clarify` skill before building. Done when every criterion
   has a seam that will prove it.

2. **Get on the task branch.** Work on the branch you were given. With none
   given, create one from the default branch, named by the repo's
   convention. Every commit goes on the task branch. Done when `git branch
   --show-current` names the task branch and the tree is clean.

3. **Take the checks from the profile.** Get the repo's convention profile
   with the `repo-ingest` skill and take its commands for lint, format,
   typecheck, test and build, each with its source. Note the narrow form of
   each (one package, one test file, changed files) for use inside steps.
   Done when every check has a command and a source, or a named gap.

4. **Plan the steps.** Split the work into steps, each small enough to
   verify on its own and to revert as one commit. Order them from the inside
   out: types and the state machine's transition function, then domain
   modules, then the features composing them, then UI. Done when each step
   names the criterion or seam it moves forward.

5. **Run each step.** For each step:
   - drive it with the `tdd` skill at its seam: a failing test first, then
     the code that passes it;
   - keep it to the least change that does the job (the `least-change`
     skill);
   - run the narrow checks for what changed: typecheck, the affected test
     files, lint on changed files;
   - commit when green, with a message naming the step.

   Done per step when the narrow checks pass and the commit exists. A red
   check is fixed in the same step, before the next one starts.

6. **Run the full gate.** Once all steps are in, run every check from step 3
   in full, once. Then run `security-review` if the change crosses a trust
   boundary, and `ux-review` in a real browser if it changes a screen. Done
   when every check is green and each review's blocking findings are fixed
   as new commits.

7. **Review.** Run the `code-review` skill on the branch's commits against
   the spec. Fix findings as commits on top. Done when no blocking finding
   is open.

8. **Show the evidence, then hand back.** Apply the
   `verification-before-completion` skill: for each acceptance criterion,
   the command you ran and its output, or the file:line that proves it,
   from a run after the last commit. Push the task branch and open or update
   its pull request if the workflow asks for one, then hand back. Done when
   every criterion has fresh evidence and anything unproved is reported as
   open.

## Done

- Every commit is on the task branch, and each step's commit passed its
  narrow checks.
- The full gate is green on the final commit, with security and UX reviews
  run where they apply.
- Every acceptance criterion has evidence from after the last commit.
- The branch is handed back unmerged.

## Changes from the source

Adapted from Matt Pocock's `implement` (Copyright (c) 2026 Matt Pocock, MIT
License). Changes:

- Work goes on a task branch, not the current one; scheduling, concurrency
  and merging are left to the orchestrator.
- Work proceeds in small steps, each committed after the repo's own narrow
  checks pass, with commands taken from the `repo-ingest` profile.
- Steps are ordered from the state machine outwards.
- Security and UX reviews gate completion where they apply.
- It ends with evidence per acceptance criterion, through
  `verification-before-completion`.
- Model-invoked, so orchestrators and other skills can reach it.
