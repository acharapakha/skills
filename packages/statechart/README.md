# @acharapakha/statechart

Checks a state machine before any code exists. The machine is a small JSON
file; the tool validates it, runs event sequences through it, and draws it.
It reads the file only, runs no code from it, and its output is deterministic.

```bash
npx -y @acharapakha/statechart@0.1.0 <command> <machine.json>
```

## The machine file

```json
{
  "description": "Checkout of one order.",
  "initial": "cart",
  "states": ["cart", "paying", "retrying", "paid", "cancelled"],
  "final": ["paid", "cancelled"],
  "events": ["submit", "approve", "decline", "cancel"],
  "transitions": [
    { "from": "cart", "event": "submit", "to": "paying", "guard": "hasItems" },
    { "from": "cart", "event": "cancel", "to": "cancelled" },
    { "from": "paying", "event": "approve", "to": "paid" },
    { "from": "paying", "event": "decline", "to": "retrying", "guard": "canRetry" },
    { "from": "paying", "event": "decline", "to": "cancelled" },
    { "from": "retrying", "event": "submit", "to": "paying" },
    { "from": "retrying", "event": "cancel", "to": "cancelled" }
  ]
}
```

- `initial`, `states`, `events` and `transitions` are required; `final` and
  `description` are optional. Any other key is an error.
- Names (states, events, guards) are letters, digits and `_`, so they can be
  used as they are in code and diagrams.
- A **guard** is only a name: the condition lives in your code. Transitions
  for one state and event are tried in file order. The first whose guard is
  true fires; an unguarded one always fires, so it goes last.
- A state with no transition for an event **does not accept** it.
- The machine is flat: no nested or parallel states. Model a sub-flow as its
  own machine file.

## Commands

| Command                      | Prints                                                              |
| ---------------------------- | ------------------------------------------------------------------- |
| `validate <file>`            | Errors and warnings, or `ok`.                                       |
| `simulate <file> <event...>` | The trace of the events from the initial state.                     |
| `mermaid <file>`             | A Mermaid `stateDiagram-v2`.                                        |
| `table <file>`               | A Markdown table of states by events; `-` is an event not accepted. |
| `paths <file>`               | The shortest event path from the initial state to each state.       |

Exit codes: `0` ok, `1` the machine or the run failed, `2` bad usage or
unreadable input.

### validate

Errors (exit 1):

- the file does not match the schema;
- a transition names an unknown state or an undeclared event;
- a state is unreachable from the initial state;
- a non-final state is a dead end: no transitions, or all of them return to it;
- a final state has outgoing transitions;
- one state and event has two unguarded transitions, a transition behind an
  unguarded one, or the same guard twice (the later one can never fire).

Warnings (exit 0, listed apart):

- a state cannot reach any final state (only when the machine has final states);
- an event is declared but no transition uses it.

### simulate

```console
$ statechart simulate order.json submit decline --guard hasItems=true --guard canRetry=false --expect cancelled
cart
  submit [hasItems=true] -> paying
  decline [canRetry=false] -> cancelled
end: cancelled (final)
```

- `--guard <name>=true|false` fixes a guard's outcome for the whole run. A
  guard that is reached without a value stops the run.
- `--events <file>` reads the events from a file (whitespace-separated, `#`
  starts a comment).
- `--from <state>` starts from another state, for example to continue a flow
  with different guard outcomes.
- `--expect <state>` exits 1 unless the run ends in that state.

An event the current state does not accept stops the run with exit 1:

```console
$ statechart simulate order.json cancel submit
cart
  cancel -> cancelled
statechart: step 2: state "cancelled" does not accept event "submit"; it accepts no events
```

`simulate` and `paths` refuse a machine that has errors. `mermaid` and `table`
need only a file that matches the schema, so they can help fix one.

### paths

```console
$ statechart paths order.json
cart: (initial)
paying: submit[hasItems]
retrying: submit[hasItems] decline[canRetry]
paid: submit[hasItems] approve
cancelled: cancel
```

`event[guard]` means the path takes the transition with that guard: the guard
is true, and the guards of earlier transitions for the same event are false.

Used by the `state-modeling` skill in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
