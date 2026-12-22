---

name: retro
description: Retrospective on a session or work item that turns each lesson into a concrete change to the environment (an agent-docs rule, a tool, a check or a skill edit), recorded in the evidence ledger. Use when asked for a retro, when a work item closes, and after a session with repeated corrections, failed CI runs or a security slip.
metadata: { adapted-from: "mattpocock/skills skills/engineering/retro/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Retro

A retro improves the agent's **environment** so the next run goes better: the
files it reads, the checks that catch it, the tools it calls. Each **lesson**
ends as a **change** someone can see applied:

- **Check:** a lint rule, type rule, test, pre-commit hook or CI job.
- **Tool:** a script or CLI that does a deterministic step for the agent.
- **Rule:** a line in the agent docs (`AGENTS.md`, `CLAUDE.md`, coding
  standards), or a pointer to a doc.
- **Skill edit:** a change to the skill that steered the session.

A lesson is finished when a reviewer can tell whether it was applied.
Mechanical mistakes (a fixed pattern, a banned API, an import shape, a file
location, a version pin) get a check or a tool, never a rule: default to
building the check. Rules are for judgement calls.

Lessons go into the evidence trail through the `evidence-discipline` skill
(`npx -y @acharapakha/ledger@0.1.0`). If a `writing-for-agents` skill is
installed, load it before editing any agent doc or skill.

## Where lessons come from

Read **primary sources**, not memory of the session:

- the session transcript, or the logs the user points to (default: this session);
- the work item's `handoff.md` and `log.md`, especially **Rules learned**;
- ledger corrections, each a place the agent was wrong: superseded entries
  (`query --all` shows them), `refuted` claims (`query --status refuted`) and
  rejected suggestions (`query --status rejected`);
- CI history, e.g. `gh run list --branch <branch> --json conclusion,name,createdAt,url`,
  and the failed logs (`gh run view <id> --log-failed`);
- the PR's review comments and times
  (`gh pr view <n> --json commits,createdAt,reviews,statusCheckRollup,mergedAt`).

## Categories

- **Navigation:** the agent searched long for a file or fact. A pointer in the
  agent docs, or a hidden dependency made explicit, would have found it.
- **Automated checks:** the agent made a mistake a check could catch. Read the
  repo's own check commands and CI first: an existing check that is unwired or
  broken is the finding. A repo with no **guardrail** (no hook and no CI
  running lint, typecheck and test) is itself a finding.
- **Coding standards:** the reviewer missed something, or enforced a rule that
  is wrong or vague. Classify it as mechanical (a check) or judgement (a rule
  for the reviewer, read at review time rather than implementation time).
- **Agent docs size:** always-loaded files (`AGENTS.md`, `CLAUDE.md`, skill
  descriptions) grew large. Move material to checks, or behind pointers.
- **No-ops:** instructions the model follows by default. Delete them.
- **Information access:** a fact the agent needed was out of reach: server
  logs, a read-only view of a third-party service, a doc behind a login.
- **Tool economy:** expensive or token-heavy tool calls that a narrower
  command, a filter or a purpose-built tool would replace.
- **Efficiency:** delivery time, CI and test cost.
  - **Delivery time:** split each PR's time into building, reviewing, fixing,
    waiting and CI. The largest part is the lesson; plans and estimates use
    these numbers.
  - **Wasted runs:** a pushed CI run that failed on something a local command
    would have caught; a rerun of a flaky job; a run that a docs-only change
    should have skipped.
  - **Pipeline cost:** repeated installs without a cache, serial jobs that
    could run in parallel, a full suite where an affected subset would do.
  - **Test environment:** heavier than the test needs (a DOM or database for
    pure logic), and slow or overlapping tests.
- **Security:** a secret value in a log, transcript, commit or handoff;
  untrusted input executed or interpolated into a shell, query or workflow
  expression; broader permissions or tokens than the job needs; an unpinned
  or outdated dependency or action; an advisory left open; a check skipped to
  get green.

## Steps

1. **Gather.** Read the primary sources above. Done when every failed CI run,
   correction and human intervention in the session is listed with its
   evidence (run URL, ledger ID, file:line or transcript excerpt).
2. **Find lessons.** Go through every category for each item. Count the cost
   where you can: failed runs, minutes, repeated tool calls. Done when every
   merged PR has its time split and each item has a category and a cause, or
   is marked as one-off with the reason.
3. **Shape each change.** For each lesson, name its kind (check, tool, rule,
   skill edit), the exact file and the edit, or the check and the pattern it
   catches. Prefer a change to an existing file, check or skill over a new
   one. Done when every lesson passes the reviewer test above.
4. **Record.** Add each as a suggestion, with its evidence:

   ```bash
   npx -y @acharapakha/ledger@0.1.0 add --kind suggestion \
     --statement "<lesson> -> <kind>: <file and edit>" --evidence "<run URL, ledger ID, file:line>"
   ```

   Done when every lesson has an `S-` ID.
5. **Present** the suggestions to the user, most severe first (security, then
   cost), each with its `S-` ID, evidence and proposed change.
6. **Apply and resolve.** Make each accepted change through the repo's normal
   flow (branch, PR, CI). Add a `verified` claim that it landed, with the PR
   or commit URL as evidence, then `resolve <S-ID> accepted --by <that C- ID>`.
   Resolve a rejected one with `rejected --by <the user's U- ID>`. Done when
   `query --status pending` shows no suggestion from this retro.

## Done

- Every failed run, correction and human intervention has a category and a
  cause, or a reason it was a one-off.
- Every lesson is a concrete change with an `S-` ID and evidence.
- Every suggestion is resolved as applied or rejected.

## Changes from the source

- Adds the efficiency and security categories, and work-item files, ledger
  corrections and CI history as primary sources.
- Each lesson is a concrete change, resolved in the evidence ledger; the
  source stopped at presenting candidates.
- Model-invoked, so a work item's close can trigger it.
