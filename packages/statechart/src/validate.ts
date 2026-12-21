// Graph checks on a parsed machine. Guards are ignored for reachability: a guarded
// transition counts as possible.

import type { Machine, Transition } from "./machine.ts";

export interface Findings {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

/** States reachable from `start` by following `next`, including the start states. */
function closure(start: readonly string[], next: (state: string) => readonly string[]): Set<string> {
  const seen = new Set(start);
  const queue = [...start];
  for (let state = queue.shift(); state !== undefined; state = queue.shift()) {
    for (const other of next(state)) {
      if (!seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  return seen;
}

function determinismErrors(machine: Machine): string[] {
  const errors: string[] = [];
  const groups = new Map<string, Transition[]>();
  for (const t of machine.transitions) {
    const key = `${t.from} ${t.event}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  for (const group of groups.values()) {
    for (const [i, t] of group.entries()) {
      const where = `state "${t.from}", event "${t.event}"`;
      const earlier = group.slice(0, i);
      const unguarded = earlier.find((e) => e.guard === undefined);
      if (unguarded !== undefined && t.guard === undefined) {
        errors.push(
          `${where}: two unguarded transitions (to "${unguarded.to}" and to "${t.to}"); guard all but the last`,
        );
      } else if (unguarded !== undefined) {
        errors.push(
          `${where}: the transition to "${t.to}" [${t.guard}] can never fire, because the unguarded transition to "${unguarded.to}" comes first; put the unguarded one last`,
        );
      } else if (t.guard !== undefined && earlier.some((e) => e.guard === t.guard)) {
        errors.push(`${where}: guard "${t.guard}" is used twice; the second transition can never fire`);
      }
    }
  }
  return errors;
}

export function validate(machine: Machine): Findings {
  const errors = determinismErrors(machine);
  const warnings: string[] = [];
  const isFinal = (state: string): boolean => machine.final.includes(state);
  const out = (state: string): Transition[] => machine.transitions.filter((t) => t.from === state);

  const reachable = closure([machine.initial], (state) => out(state).map((t) => t.to));
  const canFinish = closure(machine.final, (state) =>
    machine.transitions.filter((t) => t.to === state).map((t) => t.from),
  );

  for (const state of machine.states) {
    if (!reachable.has(state)) {
      errors.push(`state "${state}" is unreachable from the initial state "${machine.initial}"`);
    }
    const leaving = out(state);
    if (isFinal(state)) {
      if (leaving.length > 0) {
        errors.push(`final state "${state}" has outgoing transitions (${leaving.map((t) => t.event).join(", ")})`);
      }
    } else if (leaving.length === 0) {
      errors.push(`state "${state}" is a dead end: it is not final and has no transitions`);
    } else if (leaving.every((t) => t.to === state)) {
      errors.push(`state "${state}" is a dead end: it is not final and its transitions all return to itself`);
    } else if (machine.final.length > 0 && !canFinish.has(state)) {
      warnings.push(`state "${state}" cannot reach any final state`);
    }
  }

  for (const event of machine.events) {
    if (!machine.transitions.some((t) => t.event === event)) {
      warnings.push(`event "${event}" is declared but no transition uses it`);
    }
  }
  return { errors, warnings };
}
