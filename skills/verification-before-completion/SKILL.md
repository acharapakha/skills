---

name: verification-before-completion
description: Run the command that proves a claim before saying work is done, fixed or passing, and show its output. Use before any completion or success claim, before committing, opening a PR or handing off, and after any external action reports success or failure.
license: MIT
metadata: { adapted-from: "obra/superpowers skills/verification-before-completion/SKILL.md (MIT, commit 522986dabe61efd8bee711a6ffe30df679cf6195)" }
---

# Verification before completion

**Evidence before assertions.** A claim that work is done, fixed or passing
needs **fresh** evidence: the command that proves it, run now, in full, with
its output shown. A run from before the last change, a partial run, or
someone's report is not evidence. "Should", "probably" and "looks right" mean
the command has not been run yet.

**Done** means the **definition of done** of the work in hand: the brief,
ticket, plan, PR template or the user's request. Tests passing is one item on
it, rarely all of it.

Results go into the evidence trail through the `evidence-discipline` skill
(`npx -y @acharapakha/ledger@0.1.0`).

## Steps

1. **List the definition of done.** Copy its items from the source that
   states them, one line each. If the work has no written definition, write
   one from the request and say so. Done when every item is on the list.

2. **Name the proof for each item.** The proof is the command, check or
   observation whose output settles it:

   | Claim                       | Proof                                          | Not proof                         |
   | --------------------------- | ---------------------------------------------- | --------------------------------- |
   | Tests pass                  | the test command: exit 0, failure count 0      | an earlier run, "should pass"     |
   | Lint or types are clean     | that tool's own run: 0 errors                  | another tool passing              |
   | Build works                 | the build command: exit 0                      | lint or typecheck passing         |
   | Bug fixed                   | the original symptom, reproduced, now gone     | the code changed                  |
   | Regression test guards it   | it fails with the fix reverted, passes with it | it passes once                    |
   | Delegated work is done      | the diff and the checks, read by you           | the agent's success report        |
   | External action took effect | the target's state, read back                  | the action's exit code or message |
   | Requirement met             | its item checked line by line                  | the tests passing                 |

   Done when every item has a proof you can run or observe now.

3. **Run each proof fresh and read all of it.** Run the full command after
   the last change. Read the exit code and the counts, not only the last line.
   Done when each item is **proved**, **failed** (with the output that shows
   it), or **unprovable here** (with what would prove it).

4. **Verify external actions both ways.** A push, publish, deploy, merge, PR,
   migration or API call reports a result; the effect is what counts. After
   reported **success**, read the target back (`git ls-remote`, `gh pr view`,
   `npm view <pkg> version`, a GET on the resource). After a reported
   **failure**, error or timeout, read it back too: the action may have taken
   full or partial effect, so an error is not proof that nothing happened.
   Check before you retry anything that is not idempotent. Done when every
   external action has its observed state on record.

5. **Log and claim.** Record each item in the ledger, then report:

   ```bash
   npx -y @acharapakha/ledger@0.1.0 add --kind claim --status verified \
     --statement "<the item, proved>" --evidence "<command> → <key output lines>"
   ```

   An unprovable item is `--status unverified --verify-by "<what would prove
   it>"` and appears as **UNVERIFIED** in your reply. If a later run
   contradicts a logged claim, add a `--status refuted` entry with
   `--supersedes <ID>`. In the reply, give each item with its proof and
   output, and state failures as failures. Done when the reply makes no claim
   the ledger lacks.

## When to run it

Before any of these, run the steps for the claim being made:

- saying or implying that something is done, fixed, passing, merged,
  published or deployed;
- committing, pushing, opening a PR, or marking a ticket done;
- handing off, or moving to the next task;
- accepting a subagent's or tool's report of success or failure.

## Done

- Every item of the definition of done is proved, failed, or **UNVERIFIED**
  with what would prove it.
- Every proof was run after the last change, and its output is in the reply.
- Every external action has its observed state, after success and after
  failure alike.
- Every claim in the reply has a ledger ID.

## Changes from the source

The source sets the rule (no completion claims without fresh verification
evidence), a five-step gate, a table of claims against sufficient and
insufficient evidence, and red-flag wording. This version keeps the rule and
rewrites the gate as steps tied to the definition of done of the work in
hand. It adds verification of external actions after both reported success
and reported failure, and logs every result in the evidence ledger, with
unprovable items marked **UNVERIFIED** and contradicted claims superseded.
The rationalisation and red-flag tables are folded into the opening rule.
