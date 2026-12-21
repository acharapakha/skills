---

name: least-change
description: Keep a design or change to the least that does the job, and make every case it leaves out fail clearly. Use when designing or implementing a change, when deciding whether to handle an edge case, and when reviewing a change for over-engineering or silent failure.
---

# Least change

Make the smallest change that does the job. Each part does its own job and
nothing more. An edge case may stay unhandled, as long as it **fails clearly**:
an error that says what happened and what to do, visible in a log, the UI or
an exit code. Complexity has to be paid for by a case that is **real** and
**exposed**.

## The four questions

Ask them of every edge case, and of every abstraction, option or layer that
exists for one:

1. **Real?** Has it happened, or can you show the input that causes it?
   "Someone might" is not real.
2. **Exposed?** Can that input reach this code? Types, validation upstream or
   the only caller may already rule it out.
3. **What does failing clearly cost?** A clear error the user can act on,
   against the code, tests and states that handling it adds.
4. **Does handling it bring good behaviour?** Will users or callers get
   something better, not just something different?

Handle the case when it is real and exposed, and a clear failure would cost
more than handling it. Otherwise make it fail clearly.

**Trust boundaries are exposed by definition.** Input from users, the network,
files or other services is real and exposed: least change never removes
validation, authorisation or escaping there.

## Steps when designing or changing

1. **Name the job.** One sentence on what the change must do, and for whom.
   Done when every part of the change maps to that sentence.
2. **Reuse first.** Prefer editing what exists over adding: the repo's own
   modules, tools and conventions (its repo profile, if there is one). A new
   file, dependency, abstraction, option or layer names the concrete need it
   serves; one with a single user and no second in sight is inlined. Done when
   every addition names its need. A new external dependency also gets the
   direct-or-contract verdict from the domain-boundaries skill.
3. **Judge each edge case** with the four questions, and write the verdict
   down (in the ledger, the PR description or a code comment where it would
   otherwise surprise a reader). Done when each case you noticed has a verdict.
4. **Make the leftovers fail clearly.** Each unhandled case ends in an
   explicit error, exit code or UI state that names the case. In a state
   machine, an event a state does not accept is an explicit error. Done when
   no unhandled case can pass silently.

## Steps when reviewing

Apply the four questions in both directions, and report each finding with the
case, the question it fails and the smaller or clearer alternative.

- **Over-engineering:** complexity with no real, exposed case. For example:
  an interface with one implementation, config for a value that never changes,
  a retry or cache with no measured need, checks for states the types already
  rule out, a framework where a function would do.
- **Silent failure:** an unhandled case that does not fail clearly. For
  example: an empty `catch`, a fallback default that hides missing data
  (`?? ""`, `|| 0`), an early return with no log, an error swallowed into a
  boolean.

## Done

- Every part of the change maps to the job sentence, and every addition names
  its need.
- Every edge case noticed has a verdict from the four questions.
- No case can fail silently; trust-boundary checks are intact.
- In a review, every finding names its case, the failed question and an
  alternative.
