# Implementing a machine

The code mirrors the machine file one to one: the same state names, event
names and guard names. A reader holding the diagram can find every
transition in the code.

## Repo conventions come first

Check how the repo already models state (its repo profile, if there is one,
and its existing code). If it uses a state-machine library or an established
pattern, use that. Otherwise use the plain form below and add no library: a
**state union**, an **event union** and a pure **transition function**.

## The plain form (TypeScript)

```ts
type State =
  | { readonly tag: "cart"; readonly items: readonly string[] }
  | { readonly tag: "paying"; readonly attempts: number }
  | { readonly tag: "retrying"; readonly attempts: number }
  | { readonly tag: "paid"; readonly receipt: string }
  | { readonly tag: "cancelled" };

type Event =
  | { readonly type: "submit" }
  | { readonly type: "approve"; readonly receipt: string }
  | { readonly type: "decline" }
  | { readonly type: "cancel" };

type Result = { readonly ok: true; readonly state: State } | { readonly ok: false; readonly error: string };

const MAX_ATTEMPTS = 3;
const hasItems = (state: { readonly items: readonly string[] }): boolean => state.items.length > 0;
const canRetry = (state: { readonly attempts: number }): boolean => state.attempts < MAX_ATTEMPTS;

const to = (state: State): Result => ({ ok: true, state });
const rejected = (state: State, event: Event): Result => ({
  ok: false,
  error: `state "${state.tag}" does not accept event "${event.type}"`,
});

export function transition(state: State, event: Event): Result {
  switch (state.tag) {
    case "cart":
      if (event.type === "submit" && hasItems(state)) return to({ tag: "paying", attempts: 1 });
      if (event.type === "cancel") return to({ tag: "cancelled" });
      return rejected(state, event);
    case "paying":
      if (event.type === "approve") return to({ tag: "paid", receipt: event.receipt });
      if (event.type === "decline" && canRetry(state)) return to({ tag: "retrying", attempts: state.attempts });
      if (event.type === "decline") return to({ tag: "cancelled" });
      return rejected(state, event);
    case "retrying":
      if (event.type === "submit") return to({ tag: "paying", attempts: state.attempts + 1 });
      if (event.type === "cancel") return to({ tag: "cancelled" });
      return rejected(state, event);
    case "paid":
    case "cancelled":
      return rejected(state, event);
  }
}
```

Rules the example shows:

- **Each state carries only its own data.** `receipt` exists only in `paid`,
  so code cannot read a receipt that is not there. One union replaces a
  status field plus optional fields and flags.
- **Unaccepted events fail clearly.** Every state ends in `rejected`, which
  names the state and the event. The caller decides what to do with the
  error (log it, show it, return a 409); it is never dropped.
- **The compiler checks completeness.** The `switch` has no `default`, so a
  new state that is not handled fails type checking (the function would
  return `undefined`).
- **Guards are named functions** with the machine file's guard names, tried
  in the file's order, with the unguarded transition last.
- **The transition function is pure.** It does no I/O and reads no clock.
  Side effects (a request, a timer, a write) run in the caller, after the
  transition, chosen by the new state. Their results come back as events.

In other languages keep the same three parts in the language's own form: a
sum type or tagged variants for states and events, and one pure function.

## UI

A screen or component is a machine too. One state value drives the render:
`{ tag: "loading" } | { tag: "failed"; message } | { tag: "ready"; rows }`
instead of `isLoading`, `isError` and `data` that can contradict each other.
Handlers send events; they do not set state directly. Effects start from a
state change (entering `loading` starts the request) and report back with an
event (`loaded`, `failed`). Use the framework's own reducer primitive when it
has one.

## Stored state

When the state is stored (a status column, a document field), the stored
value is the state's tag, written only by the code that calls the transition
function. Load the state, run the transition, and store the result in one
atomic step, so two events cannot both act on the same old state.

## Tests

Test the transition function as a black box: states and events in, states
and errors out.

- `npx -y @acharapakha/statechart@0.1.0 paths <file>` prints the shortest
  event path to each state. Use each path to reach a state, then assert what
  that state accepts and rejects.
- Each use case sequence from the simulate step is one test: the same events
  must end in the same state in the code as in the machine.
- Each guard gets its true and its false branch.
- One rejected event per state is enough to hold the fail-clearly rule; the
  `rejected` path is shared.

## Done

- State, event and guard names in the code equal those in the machine file.
- Every transition in the file exists in the code, and no others.
- Unaccepted events return or raise an error naming the state and the event.
- The use case sequences pass as tests against the code.
