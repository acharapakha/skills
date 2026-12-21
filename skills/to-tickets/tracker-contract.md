# Tracker contract

The skill publishes through this contract, never through a named tracker. A
**connector** is anything that implements it: an MCP server, a CLI or an API
client the agent has for the user's tracker. Connectors live outside this
skill. The **file implementation** at the end is the default, used when no
connector is available.

## Data

The unit is one ticket of the checked plan (the `ticket-graph` JSON):

| Field | Meaning |
|---|---|
| `id` | The plan's id, e.g. `T3`. Stable across reruns. |
| `title` | The ticket title. |
| `body` | The ticket rendered from the skill's template. |
| `blockedBy` | Plan ids of the blockers. |
| `parent` | Optional: the tracker key of the issue the spec came from. |
| `key` | Written back after publishing: the tracker's identifier for the ticket. |

## Operations

| Operation | In → out | Required |
|---|---|---|
| `target` | → the container tickets go into (project, board, team) | yes |
| `find` | title → existing tickets with that title, with keys | yes |
| `create` | title, body → key | yes |
| `read` | key → title, body, blockers, parent | yes |
| `block` | key, blocker key → a native "blocked by" relation | no |
| `parent` | key, parent key → a native parent link | no |

`target` is confirmed with the user unless the task named it; never guess
it. Some trackers' relations take an internal id rather than the readable
key: keep whatever `read` and `block` need.

## Binding a connector

Before publishing, write a **capability map**: each operation, the tool call
that implements it, or **missing**. A connector without all required
operations is not used: fall back to the file implementation and report why.

When an optional operation is missing, degrade in the body and report it:

- `block` missing: the body's **Blocked by** line carries the blockers' keys.
  Tickets are created in wave order, so those keys already exist.
- `parent` missing: add a **Parent:** line with the parent's key.

## Publishing

1. **Duplicates.** `find` each title. A match is reported and linked to
   its plan id, never created twice.
2. **Create in wave order**, wave 1 first, then `block` and `parent` per
   ticket (or their degraded lines). Write each `key` into the plan JSON.
3. **Verify.** `read` every ticket and compare its title, blockers and
   parent with the plan. Done when they match, the plan JSON holds every
   key, and the report lists the capability map and each degradation.

## File implementation

With no connector, write two files where the project keeps plans (ask if it
keeps none):

- `<slug>.tickets.json`: the checked plan.
- `<slug>.tickets.md`: the wave table (`ticket-graph waves --format md`),
  then every ticket's body in wave order.

Here `create` is a section in the Markdown file, `key` is the plan id,
`block` is the **Blocked by** line, and `read` is running `ticket-graph waves`
on the JSON again. A human imports the files into any tracker, blockers
first. Done when both files exist and the tool exits 0 on the JSON.
