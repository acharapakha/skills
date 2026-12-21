---

name: to-spec
description: Turn clarified requirements into a spec with sourced requirements, state machines, domain placement, security, UX and test seams. Use when requirements are settled and work needs a spec before tickets or implementation.
metadata: { adapted-from: "mattpocock/skills skills/engineering/to-spec/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# To spec

A spec is a **synthesis**: it writes down what is already settled, with the
source of each piece, so tickets and implementation can follow it without
re-asking. Questions are settled before this skill runs, through the `clarify`
skill; a question that turns up while writing goes back there, not into the
spec as a guess.

Every requirement **traces** to its source: a verbatim citation ID or a ledger
ID from the `evidence-discipline` skill. A requirement with no source is an
open question.

## Steps

1. **Collect the requirements.** List each requirement from the conversation,
   the ledger (`npx -y @acharapakha/ledger@0.1.0 query <topic>`) and the
   requirement docs, with its citation or ledger ID. Done when every
   requirement has a source ID, and the ones without are sent to `clarify`.

2. **Read the ground.** Take the repo's convention profile (the `repo-ingest`
   skill), its glossary, ADRs and boundary charters for the area. Use the
   glossary's words throughout. Done when every existing module, ADR or
   charter the spec touches is cited as file:line.

3. **Model the flows.** Write each use case, user flow and data flow as a
   state machine with the `state-modeling` skill: states, events,
   transitions, guards, and what each state does with an event it does not
   accept (it fails clearly). Done when every requirement that changes
   behaviour is reachable as a transition in some machine.

4. **Place the work.** With the `domain-boundaries` skill, say which domain
   owns each piece of state, which feature composes which domains, and which
   modules are added or changed. Domains never import each other. Done when
   every machine from step 3 has one owner.

5. **Pick the test seams.** Choose the black-box seams the tests will use:
   the public entry points of the domains and modules from step 4, as high as
   possible and as few as possible, existing ones first. Done when each
   requirement names the seam that proves it.

6. **Cover security and UX.** For security: each trust boundary the change
   crosses, who may do what, what input is validated where, and which secrets
   or personal data it touches. For each screen: the decision the user makes
   there, the data it shows, and its empty, loading and error states, to be
   judged later in a real browser with the `ux-review` skill. Done when each
   item is answered or listed under open questions.

7. **Write and file.** Fill in the template below and file it where the
   project keeps specs (its tracker or docs). Set the status the project's
   workflow gives a spec awaiting review; the next stage's gate decides when
   it is ready for implementation. Done when the spec is filed and linked
   from the work item.

## Template

```markdown
## Problem

What the user faces, in their words, with the citation ID.

## Solution

What changes for the user.

## Requirements

1. <requirement> (source: <citation or ledger ID>; proved at: <seam>)

## Flows (state machines)

Per flow: states, events, transitions, guards, rejected events.
A typed state union and transition function may be inlined where it is
more precise than prose.

## Placement

Domains (owned state), features (which domains they compose), modules
(added or changed, with their interfaces).

## Decisions

Architectural and interface decisions, API contracts, schema changes,
each with its source or ADR.

## Security

Trust boundaries, authorisation, input validation, secrets and data.

## UX

Per screen: the decision, the data shown, empty/loading/error states.

## Test seams

Each seam, what it proves, and prior tests to follow (file:line).

## Out of scope

## Open questions

Each with a proposed default.

## Evidence

Files as file:line at a named commit, commands with output, URLs.
```

**Paths and snippets.** Cite existing code as file:line at a named commit:
that is evidence, and it does not go stale. Leave out paths for code not
yet written; placement names the module instead.

## Done

- Every requirement has a source ID and a seam that proves it.
- Every behaviour change is a transition in a state machine with one owner.
- Security and UX sections are filled or their gaps are open questions.
- The spec is filed with a pre-ready status and linked from the work item.

## Changes from the source

Adapted from Matt Pocock's `to-spec` (Copyright (c) 2026 Matt Pocock, MIT
License). Changes:

- Added sections for state machines, domain placement, security, UX and
  black-box test seams, each through its own skill.
- Each requirement cites its source ID; unsourced ones go to `clarify`.
- The "no file paths" rule is replaced: evidence is cited as file:line at a
  commit; only paths for unwritten code are left out.
- Seams are recorded in the spec for review, instead of confirmed live.
- The filed spec is not auto-labelled ready for agents; the project's gate
  decides.
- The long user-story list is replaced by sourced requirements, each proved
  at a seam.
- Model-invoked, so other skills and orchestrators can reach it.
