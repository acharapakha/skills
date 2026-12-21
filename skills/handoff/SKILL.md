---

name: handoff
description: Save session state to a durable work-item folder so the next session, agent or human can pick it up, and resume from it. Use when a session ends or its context is nearly full, when you hand a step to a human, and when you start work on an item that already has a handoff.
metadata: { adapted-from: "mattpocock/skills skills/productivity/handoff/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Handoff

A session's working state outlives the session only if it is written down.
Each piece of work has a **work item**: a folder holding two files.

- `handoff.md` is the **current state**, rewritten every session. A new
  session starts from it.
- `log.md` is the **history**, append-only. One entry per session.

Every claim in a handoff was true when it was written and may have moved on
since. The next session re-checks before it acts.

Claims carry evidence through the `evidence-discipline` skill
(`npx -y @acharapakha/ledger@0.1.0`): a ledger ID, or **UNVERIFIED** with what
would verify it.

## Where the work item lives

The project names the location: look in its agent instructions (`AGENTS.md`,
`CLAUDE.md`) and its docs. If it names none, use
`.work/<YYYYMMDD>-<slug>/` at the repo root, dated by the day the work
started, with a short kebab-case slug. The folder keeps its name across
sessions.

Working notes stay out of commits unless the project says otherwise. Check
with `git check-ignore -q .work`; if git would track the folder, add `.work/`
to `.git/info/exclude`, which ignores it locally without changing the repo.

## Human steps

A **human step** is work only a person can or may do: a login, a payment, a
publish, a secret, an approval, a click in a UI the agent cannot reach. The
agent prepares it and verifies it; the human performs it. This holds even when
the agent has the access to do it.

Each human step has its own state:

```ts
type HumanStep = "waiting" | "reported" | "verified";
// waiting  -> reported : the human says it is done, or that it failed
// reported -> verified : the real system shows the intended result
// reported -> waiting  : it does not; the instructions are revised
```

Write each one as an entry in `handoff.md`:

- **Do exactly:** numbered actions, with commands in fenced blocks and full
  URLs, so the human copies rather than interprets.
- **Report back:** what the human sends when done (the output, a URL, a
  version number), including on failure.
- **Verify by:** the command or check the agent runs against the real system.
- **History:** one dated line per state change.

A report is evidence of what the human saw, not of the system's state. Run
**Verify by** after every report, including a reported error: the step may
have half-succeeded, or succeeded despite the error. Record the result as a
ledger claim, then move the step to `verified` or back to `waiting`.

## Steps when ending a session

1. **Find or create the work item** at the location above. Done when the
   folder exists and git ignores it (or the project tracks it on purpose).
2. **Record evidence.** Every claim the handoff will state as fact has a
   ledger ID; anything unchecked is marked **UNVERIFIED** with what would
   verify it. Done when no fact in the draft lacks one or the other.
3. **Rewrite `handoff.md`** from [handoff-template.md](handoff-template.md).
   Point at artifacts (specs, ADRs, tickets, commits, PRs, ledger entries) by
   path or URL rather than copying them. Done when a fresh agent with only
   this file and the repo could take the next step.
4. **Append to `log.md`** with a heredoc and `>>`, so earlier entries stay
   byte for byte:

   ```bash
   cat >> .work/<item>/log.md <<'LOG'

   ## <ISO timestamp>: <one-line summary>

   - Done: <what changed, with commits, PRs, ledger IDs>
   - Learned: <rules found this session>
   - Open: <what is left, who it waits on>
   LOG
   ```

   Done when the new entry is the file's last section.
5. **Redact.** Name secrets by where they live (`the NPM_TOKEN repo secret`),
   never by value; leave out personal data the work does not need. Done when
   both files contain no token, password, key or private address.

## Steps when starting from a handoff

1. **Read `handoff.md`.** Read `log.md` only when the handoff points into it
   or the history matters to the next step.
2. **Re-check before acting.** For each claim the next step depends on
   (branch, PR, CI run, deployment, ticket state), check the real system now.
   Where it has moved on, the system wins; record the new state in the ledger.
3. **Settle human steps.** For each `reported` step, run its **Verify by**.
   For each `waiting` step, check whether it was done anyway; if so, treat
   it as `reported` and verify it. Done when every
   human step's state matches the real system.
4. **Obey the rules learned** in the handoff for the rest of the session.

## Done

- `handoff.md` holds the current state, every fact with a ledger ID or
  marked **UNVERIFIED**, and every human step with its state, exact
  instructions, what to report and how to verify it.
- `log.md` has gained exactly one entry, and nothing above it changed.
- Neither file holds a secret value.

## Changes from the source

- Writes to a durable, project-named work-item folder instead of the OS temp
  directory, split into a rewritten state file and an append-only log.
- Adds human steps as a small state machine, verified against the real system
  after every report.
- Ties every claim to the evidence ledger, and adds a resume procedure.
- Model-invoked, so an agent can hand off and resume without a human typing
  the command.
