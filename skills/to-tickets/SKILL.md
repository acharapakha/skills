---

name: to-tickets
description: Break a spec into atomic tickets with explicit blockers and parallel waves, then publish them to the user's tracker or as a plan to import. Use when a spec or plan is ready to implement, or when planning work for several agents in parallel.
metadata: { adapted-from: "mattpocock/skills skills/engineering/to-tickets/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# To tickets

Turn a spec into **atomic** tickets: each one delivers one verifiable outcome,
traces back to the spec, and names the tickets that **block** it. The
blockers form a graph with no cycles. Its **waves** say what can run in
parallel: every ticket in a wave can be taken at once, each by an agent in
its own worktree, delivered as one pull request.

The deterministic part is a tool, `@acharapakha/ticket-graph`. Run it as
`npx -y @acharapakha/ticket-graph@0.1.0 waves plan.json`; its README has the
input format. It reads the plan only.

## Steps

1. **Read the spec.** Read the whole spec, plus any issue or document it
   points to. List every requirement with its **anchor**: the spec section
   (a heading or file:line) and the evidence IDs it cites (citations, ledger
   entries, decisions). Done when every requirement has an anchor.

2. **Profile the code.** Use the repo-ingest skill's profile if the repo has
   none yet. Read the glossary and ADRs where the work lands, and use their
   words in ticket titles. Look for a **prefactor** that makes the change
   easy; it becomes the first ticket. Done when you know which domain,
   feature or module each requirement lands in.

3. **Slice.** Draft each ticket as a **tracer bullet**: a narrow path through
   every layer it needs (schema, logic, API, UI, tests) that can be verified
   on its own, sized to fit one fresh context window. Fill in every field of
   the [ticket template](#ticket-template). A **wide refactor** (one
   mechanical change that breaks many call sites at once) is the exception:
   sequence it as **expand–contract**. Expand adds the new form beside the
   old; one migrate ticket per batch of call sites (per package or folder) is
   blocked by the expand; contract removes the old form, blocked by every
   batch. Done when every requirement maps to a ticket and every ticket maps
   to a requirement.

4. **Draw the edges.** A ticket is blocked by another only when it cannot be
   built or verified without it. Each extra edge costs parallelism, so cut
   edges that only express a preferred order. Two tickets that would rewrite
   the same file can run in parallel only at the price of a merge conflict:
   add an edge, or note the overlap on both. Done when each edge has a
   one-line reason.

5. **Check the graph.** Write the plan as JSON (`id`, `title`, `blockedBy`
   per ticket; other fields are allowed) and run the tool. Exit 1 lists every
   error: an unknown blocker, a duplicate id, a self-block or a cycle. Fix
   the plan and run it again. Then write each ticket's wave and parallel
   siblings into its **Parallel** field. Done when the tool exits 0 and every
   ticket carries its wave.

6. **Review the breakdown.** Show the wave table (`--format md`) and, per
   ticket, its outcome and blockers. Ask: is the granularity right, is every
   edge real, should any ticket merge or split? The reviewer is the user, or
   the gate the project's process names for plans. Take open questions
   through the clarify skill. Apply the answers and repeat step 5. Done when
   the reviewer approves.

7. **Publish.** Follow the [tracker contract](tracker-contract.md): bind
   the tracker tool the user has to its operations, or use its file
   implementation when there is none. A tracker shows text to everyone who
   can see it: write only what that audience may read, and redact secrets.
   Done when the contract's verify step passes and every missing capability
   is reported.

8. **Record.** Record the plan with the evidence-discipline skill: the spec,
   the tool command and its output, and where the tickets now live. Done when
   the claim is in the ledger.

## Ticket template

```markdown
## <id>: <title, in the domain's words>

**Outcome:** the one behaviour this ticket makes work, from its user's view.
**Place:** the domain, feature or module it changes.
**Implements:** <spec section or file:line>, <evidence IDs>
**Blocked by:** <ids, each with a one-line reason>, or "none"
**Parallel:** wave <n>, alongside <ids>, or "alone in its wave"

### Acceptance criteria

- [ ] <an observable result, checkable without reading the code>

### Test seams

- <the public interface a black-box test drives: an entry point, endpoint,
  CLI, event or screen>, and what the test observes there

**Delivered as:** one pull request from its own branch, with green CI.
```

File paths are allowed when they are evidence (file:line) or a stable
interface. Paths of code that does not exist yet go stale; name the module
instead. A snippet belongs in a ticket only when it encodes a decision more
precisely than prose (a state union and its transitions, a schema, a type);
mark where it came from.

## Changes from the source

- Every ticket carries acceptance criteria, black-box test seams, its place
  (domain, feature or module) and links to spec sections and evidence IDs.
- Blockers are checked by a tool (unknown ids, cycles) and layered into
  waves, so parallel work is explicit rather than read off the graph.
- Publishing goes through a tracker contract instead of a configured
  tracker. Any connector that implements it works, missing capabilities
  degrade visibly, and the default is a Markdown plan plus its JSON graph
  rather than one file per ticket. Duplicates are checked first, and
  relations are verified after creating.
- The user quiz became a review gate: the user, or the gate the process
  names.
- The ban on file paths became a rule: evidence paths and stable interfaces
  are allowed. Snippets may be a typed state union instead of a framework.
- No setup skill and no automatic triage label: the target is confirmed per
  run, and readiness follows the project's own process.
