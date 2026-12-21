// Runs an event sequence through a machine. Pure: the caller fixes every guard outcome.

import type { Machine } from "./machine.ts";

export interface Step {
  readonly from: string;
  readonly event: string;
  readonly to: string;
  /** Guards evaluated for this event, in order; the last one passed unless the transition is unguarded. */
  readonly guards: readonly (readonly [name: string, value: boolean])[];
}

export type Simulation =
  | { readonly ok: true; readonly steps: readonly Step[]; readonly end: string }
  | { readonly ok: false; readonly steps: readonly Step[]; readonly error: string };

function take(
  machine: Machine,
  state: string,
  event: string,
  guards: ReadonlyMap<string, boolean>,
): Step | { readonly error: string } {
  if (!machine.events.includes(event)) {
    return { error: `unknown event "${event}" (the machine declares: ${machine.events.join(", ")})` };
  }
  const candidates = machine.transitions.filter((t) => t.from === state && t.event === event);
  if (candidates.length === 0) {
    const accepted = [...new Set(machine.transitions.filter((t) => t.from === state).map((t) => t.event))];
    const hint = accepted.length > 0 ? `it accepts: ${accepted.join(", ")}` : "it accepts no events";
    return { error: `state "${state}" does not accept event "${event}"; ${hint}` };
  }
  const evaluated: [string, boolean][] = [];
  for (const t of candidates) {
    if (t.guard === undefined) return { from: state, event, to: t.to, guards: evaluated };
    const value = guards.get(t.guard);
    if (value === undefined) {
      return {
        error: `state "${state}", event "${event}": guard "${t.guard}" has no value; pass --guard ${t.guard}=true or --guard ${t.guard}=false`,
      };
    }
    evaluated.push([t.guard, value]);
    if (value) return { from: state, event, to: t.to, guards: evaluated };
  }
  const failed = evaluated.map(([name]) => `${name}=false`).join(", ");
  return { error: `state "${state}", event "${event}": no transition fires (${failed}) and there is no unguarded one` };
}

export function simulate(
  machine: Machine,
  from: string,
  events: readonly string[],
  guards: ReadonlyMap<string, boolean>,
): Simulation {
  const steps: Step[] = [];
  let state = from;
  for (const [i, event] of events.entries()) {
    const step = take(machine, state, event, guards);
    if ("error" in step) return { ok: false, steps, error: `step ${i + 1}: ${step.error}` };
    steps.push(step);
    state = step.to;
  }
  return { ok: true, steps, end: state };
}
