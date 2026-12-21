---

name: clarify
description: Resolve open questions through a ladder (knowledge, then principles, then the user) before building. Use when requirements are ambiguous, when a design or implementation choice is open, or when you are about to ask the user something.
---

# Clarify

Answer each open question on the lowest **rung** of the **ladder** that settles
it. The user is the last rung: their attention is the scarcest resource, so
what reaches them is one short batch of real decisions, each with a proposed
default.

Every answer goes into the evidence trail through the `evidence-discipline`
skill (`npx -y @acharapakha/ledger@0.1.0`).

## Steps

1. **Frame.** Write each open question as one decision with its options.
   Split compound questions; drop questions whose answer would not change
   what you build. Done when every question is a single decision.

2. **Knowledge rung.** Dig for the answer in what already exists: the code,
   config and tests, the docs and ADRs, the wiki, tickets, designs, logs and
   traces, the evidence ledger (`query <topic>`) and earlier citations. A source
   settles a question only if it answers it directly; record the answer as a
   `verified` claim with the file:line, URL or command output. Done when each
   question is either answered with evidence or has a note of where you looked.

3. **Principles rung.** For each question still open, weigh the options
   against **UX, security and boundaries together**, plus the project's own
   principles (for example least change first). If all of them point to the
   same option, that is the answer: record it as an interpretation with the
   principle IDs as evidence, and mention it to the user as settled by
   principles. If they disagree or stay silent, the question goes up a rung.

4. **Human rung.** Send the remaining questions in **one batch**. For each:
   the question, your proposed default and why, the options, and what the
   lower rungs found. Order them so the ones that block work come first. Done
   when the message holds every open question and nothing the lower rungs
   settled.

5. **Record.** Cite the reply verbatim (`cite --context` naming the batch),
   then add one decision per answer with the `U-` ID as evidence. A default
   the user accepted ("ok", "all good") is a decision too. Resolve any
   suggestion the answer settles.

## Done

Every question from step 1 has a ledger ID: a claim (knowledge), an
interpretation (principles) or a decision (user). Questions still waiting on
the user are listed in the work item's handoff.
