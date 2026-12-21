# Logic prototype

A typed **state machine** you can push through scenarios and watch: the
cases that look fine on paper and feel wrong once driven. The default shape
is a typed state union, a typed event union and one pure `transition`
function, with no library. Use another shape only when the question has no
current state (then: pure functions over a plain type).

## Steps

1. **State the question.** One paragraph at the top of the file: the model
   and what it must show. Done when someone returning later can tell whether
   the prototype answered it.

2. **Write the machine.** One file, `<name>.prototype.ts`. The machine (the
   types, `initial` and `transition`) is pure: no DOM, no I/O, no clock. Every state and event is a member of a union; a
   rejected event returns an error naming the event and the state. Done when
   it passes the repo's strict typecheck with erasable syntax only (no
   enums or namespaces), so Node runs it as is.

   ```ts
   // PROTOTYPE, throwaway. Question: can a declined payment be retried
   // without losing the cart?
   export type State =
     | { readonly kind: "cart"; readonly items: number }
     | { readonly kind: "paying"; readonly items: number }
     | { readonly kind: "failed"; readonly items: number; readonly reason: string }
     | { readonly kind: "paid"; readonly orderId: string };

   export type Event =
     | { readonly type: "add" }
     | { readonly type: "pay" }
     | { readonly type: "decline"; readonly reason: string }
     | { readonly type: "approve"; readonly orderId: string }
     | { readonly type: "retry" };

   export type Result =
     | { readonly ok: true; readonly state: State }
     | { readonly ok: false; readonly error: string };

   export const initial: State = { kind: "cart", items: 0 };

   export function transition(state: State, event: Event): Result {
     const next = (s: State): Result => ({ ok: true, state: s });
     switch (state.kind) {
       case "cart":
         if (event.type === "add") return next({ kind: "cart", items: state.items + 1 });
         if (event.type === "pay" && state.items > 0) return next({ kind: "paying", items: state.items });
         break;
       case "paying":
         if (event.type === "approve") return next({ kind: "paid", orderId: event.orderId });
         if (event.type === "decline") return next({ kind: "failed", items: state.items, reason: event.reason });
         break;
       case "failed":
         if (event.type === "retry") return next({ kind: "paying", items: state.items });
         break;
       case "paid":
         break;
     }
     return { ok: false, error: `"${event.type}" is not accepted in "${state.kind}"` };
   }
   ```

3. **Write the scenarios.** Export `scenarios`, a record of named event
   lists: the happy path, the awkward cases, and at least one event that must
   be rejected. Add a runner under `if (import.meta.main)` that starts each
   scenario from `initial` and prints the state, or the rejection, after
   every event. Done when `node <name>.prototype.ts` prints every scenario.

4. **Add a page, if the audience is not developers.** One self-contained
   HTML file: title and question, the current state as labelled fields in
   the domain's words, one button per event, and one tab per scenario that
   steps through its events from a reset. Embed the machine by pasting its
   type-stripped output at the top of the page's `<script type="module">`:

   ```bash
   node -e 'const {stripTypeScriptTypes}=require("node:module");process.stdout.write(stripTypeScriptTypes(require("node:fs").readFileSync(process.argv[1],"utf8")))' <name>.prototype.ts
   ```

   The page only calls `transition`; nothing flows back into the machine.
   Done when the file, opened from disk, runs each scenario in a browser.

5. **Read the answer.** Run the scenarios with whoever owns the question.
   The findings are the moments where a transition is allowed that should
   not be, or rejected when it should pass: those are bugs in the model.
   Change the machine and rerun until the question has a verdict, then
   capture it as the skill describes. Done when the verdict is recorded and
   the machine's final form is in the spec or handed to the `state-modeling`
   skill.
