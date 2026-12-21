---

name: state-modeling
description: Design a flow as a state machine before writing its code - use cases, flows, a validated and simulated machine, then a typed implementation. Use when designing or changing anything with a lifecycle (a process, a job, a session, a form or screen), when logic is spread over boolean flags or status fields, or when a bug comes from an event arriving in a state nobody planned for.
---

# State modeling

The **machine** is the backbone of the logic: the **states** a thing can be in,
the **events** that can happen to it, the **transitions** between states, the
**guards** that choose between transitions, and the **final** states. Design
it, check it and run the use cases through it before code exists. This holds
for backend and frontend alike, and even where the code will never contain a
literal state machine.

The deterministic part is a tool, `@acharapakha/statechart`. Run it as
`npx -y @acharapakha/statechart@0.1.0 <command> <file>`; `--help` prints the
machine file format and every command.

## Steps

1. **Use cases.** List each one as actor, trigger and outcome. Failures are
   use cases too: the payment is declined, the upload times out, the user
   leaves halfway. Done when every requirement maps to a use case, and every
   use case names how it ends.

2. **Flows.** For each use case write two flows, as numbered steps:
   - the **user flow**: what the actor does and sees at each step;
   - the **data flow**: which data moves between which parts (client,
     services, stores, outside systems) at each step, and who owns it.

   A list of API calls or events is not a flow: it leaves out the order and
   the waiting. Done when every step names who acts and what data moves.

3. **Machine.** Find the things with a lifecycle (an order, an upload, a
   dialog) and write one machine file per thing, `<name>.machine.json`, next
   to the design docs:
   - A **state** is a condition that holds while waiting for the next event
     (`paying`, not `pay`). Every point in a flow where something waits is a
     state, including loading and error states.
   - An **event** is something that happens: a user action, a response, a
     timeout, a message from another machine.
   - A **guard** is a named condition that chooses between transitions for the
     same event. The machine holds the name; the code holds the condition.
   - Data that never changes which events are accepted (a name, a list of
     items) is context carried with the state, not a state of its own.
   - Independent lifecycles get separate machines that send each other
     events. If the states multiply as combinations (`loadingAndDirty`), two
     machines are hiding in one.

   Done when every step of every flow is a transition of some machine.

4. **Validate.** Run `validate` on each machine. Fix every error: unknown or
   unreachable states, dead ends, final states with a way out, one event
   leading two ways with no guard. Give each warning a verdict. Then run
   `table` and judge every `-` cell, an event that state does not accept:
   either a missing transition (often a failure, timeout or cancel) or a
   rejection on purpose, which will fail clearly in the code. Done when
   `validate` exits 0 and every `-` cell has a verdict.

5. **Simulate.** Turn each use case into an event sequence and run it:
   `simulate <file> <event...> --guard <name>=true|false --expect <end state>`.
   Add at least one sequence per machine that must be rejected (an event in a
   state that does not accept it) and check that it fails with that state and
   event. Keep the sequences with the machine, so they can be run again when
   it changes. Done when every use case has a run that ends in its expected
   state, and every transition appears in at least one trace.

6. **Record.** Run `mermaid` and put the diagram in the design doc beside the
   use cases and flows. The machine file is the source; the diagram is
   generated from it, never edited. Done when the doc shows the current
   diagram.

7. **Implement.** Follow [implementing.md](implementing.md): the machine as
   typed code, for backend and UI, with tests seeded from `paths`.

When the design changes later, change the machine file first, then repeat
steps 4 to 6 before touching code.

## Done

- Every requirement maps to a use case, and every use case has a user flow
  and a data flow.
- Every machine passes `validate`, and every unaccepted event has a verdict.
- Every use case simulates to its expected end state; every transition is
  covered; a rejected sequence fails clearly.
- The design doc carries the generated diagram.
- Code, if written, follows implementing.md and matches the machine.
