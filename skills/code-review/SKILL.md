---

name: code-review
description: Review the changes since a fixed point (commit, branch, PR base) on two axes, Spec and Standards, and report only verified findings ranked Blocker, High, Medium or Nit with file:line and a fix. Use when reviewing a branch, a pull request or work in progress, or before declaring a change done.
metadata: { adapted-from: "mattpocock/skills skills/engineering/code-review/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Code review

Review a diff on two **axes**, reported side by side and never merged:

- **Spec:** does the change do what its issue or spec asked, and only that?
- **Standards:** does it follow the repo's own rules, then the ten review
  areas in [checklists.md](checklists.md)?

Two rules bind every finding:

- **The repo overrides.** A documented repo rule wins over this skill's
  defaults; where the repo endorses something a checklist would flag, drop it.
- **Verified or labelled.** A finding is reported only once you have seen it
  at file:line (and reproduced it, where it is behaviour). A plausible finding
  you could not check is labelled **UNVERIFIED**, with what would verify it.

## Steps

1. **Pin the fixed point.** Use the one given; otherwise the merge-base with
   the default branch (`git merge-base HEAD origin/HEAD`). Confirm it resolves
   (`git rev-parse <point>`). The diff is `git diff --merge-base <point>` plus
   untracked files (`git ls-files --others --exclude-standard`); the commits
   are `git log --oneline <point>..HEAD`. Done when the point resolves and the
   diff is non-empty; a bad ref or empty diff stops the review here with that
   error.

2. **Load the standards.** Use the repo's profile from the `repo-ingest`
   skill for the current commit; build it first if there is none. Read every
   agent doc it lists (AGENTS.md, CLAUDE.md, CONTRIBUTING.md, rules folders)
   and note each rule with file:line. From the profile, list what tooling
   already **enforces** (formatter, linter rules, typecheck flags, CI checks):
   those are out of scope. Done when you hold the rule list with sources and
   the enforced list.

3. **Find the spec.** In order: issue or ticket references in the commits or
   PR body, a path you were given, a spec file matching the branch or feature.
   Done when you hold the spec, or the Spec axis is recorded as "no spec
   available" (the review goes on; it does not wait for one).

4. **Review both axes.** If you can start subagents, run the two axes in
   parallel with fresh contexts, and give each the diff commands, the commit
   list and its inputs (Standards: the rule list, the enforced list and a
   pointer to [checklists.md](checklists.md); Spec: the spec text).
   - **Spec:** requirements missing or partial; behaviour nobody asked for;
     requirements that look implemented but are wrong. Quote the spec line.
   - **Standards:** the repo's rules first, then each area in
     [checklists.md](checklists.md), hunk by hunk.

   Done when every checklist area is marked with its findings, "none", or
   "n/a" and the reason (e.g. no UI in the diff).

5. **Verify.** For each candidate, open the file at the line and confirm it
   in context: find the callers, run the failing input, test or typecheck
   where that is cheap. Drop what tooling enforces and what the repo
   endorses. Done when each finding is verified with its evidence, or labelled
   UNVERIFIED with the check that would settle it.

6. **Report** in the format below. Rank within each axis, never across them.

## Severity

- **Blocker:** wrong behaviour, a security hole, data loss, or a broken hard
  repo rule. The change must not merge with it.
- **High:** a broken principle with real cost: a boundary breach, a typing
  escape, an implicit state machine, untested behaviour, a silent failure.
  Fix in this change.
- **Medium:** a maintainability cost with a clear fix (a smell, test
  overlap, avoidable CI cost). Fix now or ticket it.
- **Nit:** small and optional, never something a formatter or linter enforces.

## Report format

```markdown
## Spec

- **High** `src/orders/submit.ts:48`: the ticket asks to reject orders
  over the credit limit ("Orders above the limit are refused", spec.md:12);
  the diff only logs them. Fix: return `{ kind: "rejected", reason: "credit" }`
  from `submit`, and add a test at the `submit` seam.

## Standards

- **High** `src/api/user.ts:21` (typing: no unchecked casts): `JSON.parse(body)
  as User` trusts network input. Fix: parse with the repo's schema library at
  the handler and drop the cast. Evidence: the handler is the only caller
  (`grep -rn parseUser src`).
- **Medium UNVERIFIED** `ci.yml:30` (efficiency): the e2e job may run on
  docs-only changes. Verify: check the job's path filters in a docs-only PR run.

Summary: Spec 1 (worst: High), Standards 2 (worst: High). Merge: blocked
until the Highs are fixed or explicitly accepted.
```

Each finding names: severity, file:line, the rule it breaks (with its source
when it is a repo rule), and a concrete fix. The summary counts findings per
axis and names the worst in each; the merge line is "blocked" whenever a
verified Blocker remains.

## Done

- The fixed point resolves and the diff was reviewed in full.
- Every checklist area is marked with findings, "none" or "n/a".
- Every finding has a severity, file:line, rule and fix, and is verified or
  labelled UNVERIFIED with its check.
- Nothing reported is enforced by tooling or endorsed by the repo.

## Changes from the source

- Ten review areas added to the Standards axis (state machines, boundaries,
  typing, tests, least change, security, UX, efficiency); the smell baseline
  moved to the checklists as judgement calls.
- Findings are verified at file:line or labelled UNVERIFIED, and ranked
  Blocker, High, Medium or Nit within each axis.
- Standards come from the `repo-ingest` profile and the repo's agent docs.
- The review defaults to the merge-base and records a missing spec instead
  of waiting on the user; the issue-tracker setup step is dropped.
