# @acharapakha/ticket-graph

Checks a ticket plan's dependency graph and prints its parallel **waves**:
wave 1 holds the tickets with no blockers, and each later wave holds the
tickets blocked only by earlier waves. Tickets in one wave can be worked in
parallel, for example by agents in separate worktrees.

```bash
npx -y @acharapakha/ticket-graph@0.1.0 waves <plan.json | -> [--format json|md]
```

## Input

```json
{
  "tickets": [
    { "id": "T1", "title": "Store orders", "blockedBy": [] },
    { "id": "T2", "title": "List orders", "blockedBy": ["T1"] },
    { "id": "T3", "title": "Export orders as CSV", "blockedBy": ["T1"] }
  ]
}
```

- `id`: a non-empty string, unique in the plan.
- `title`: a non-empty string.
- `blockedBy`: the ids of the tickets that must be done first. Required; `[]`
  means none, so a forgotten dependency is an error rather than "none".
- Any other field (acceptance criteria, links, the tracker's identifier) is
  ignored, so the same file can hold the whole plan.

## Output

`--format json` (default):

```json
{ "waves": [["T1"], ["T2", "T3"]] }
```

Within a wave, tickets keep their input order. `--format md` prints the same
as a table with wave, id, title and blockers.

## Errors

The plan is checked before it is layered. Exit 1 lists every problem found on
stderr: invalid JSON, a missing or malformed field, a duplicate id, a blocker
that is not in the plan, a ticket blocked by itself, or a cycle (named as
`A -> B -> A`, each ticket blocked by the next). Exit 2 is a usage error.

It reads the plan only and runs nothing. Output is deterministic.

Used by the `to-tickets` skill in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
