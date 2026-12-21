// Text views of a machine: a Mermaid diagram, a state-by-event table, and shortest paths.

import { label, type Machine } from "./machine.ts";

export function toMermaid(machine: Machine): string {
  const lines = ["stateDiagram-v2", `  [*] --> ${machine.initial}`];
  // States with no transition at all are still drawn.
  for (const state of machine.states) {
    if (!machine.transitions.some((t) => t.from === state || t.to === state)) lines.push(`  ${state}`);
  }
  for (const t of machine.transitions) lines.push(`  ${t.from} --> ${t.to}: ${label(t)}`);
  for (const state of machine.final) lines.push(`  ${state} --> [*]`);
  return `${lines.join("\n")}\n`;
}

/** One row per state, one column per event. "-" marks an event the state does not accept. */
export function toTable(machine: Machine): string {
  const mark = (state: string): string => {
    const marks = [state === machine.initial ? "initial" : "", machine.final.includes(state) ? "final" : ""];
    const text = marks.filter((m) => m !== "").join(", ");
    return text === "" ? state : `${state} (${text})`;
  };
  const rows = machine.states.map((state) => {
    const cells = machine.events.map((event) => {
      const targets = machine.transitions
        .filter((t) => t.from === state && t.event === event)
        .map((t) => (t.guard === undefined ? t.to : `${t.to} [${t.guard}]`));
      return targets.length > 0 ? targets.join("; ") : "-";
    });
    return `| ${[mark(state), ...cells].join(" | ")} |`;
  });
  const header = `| ${["state", ...machine.events].join(" | ")} |`;
  const rule = `|${"---|".repeat(machine.events.length + 1)}`;
  return `${[header, rule, ...rows].join("\n")}\n`;
}

/** The shortest event path from the initial state to each reachable state, in `states` order. */
export function toPaths(machine: Machine): string {
  const paths = new Map<string, readonly string[]>([[machine.initial, []]]);
  const queue = [machine.initial];
  for (let state = queue.shift(); state !== undefined; state = queue.shift()) {
    const path = paths.get(state) ?? [];
    for (const t of machine.transitions) {
      if (t.from === state && !paths.has(t.to)) {
        paths.set(t.to, [...path, t.guard === undefined ? t.event : `${t.event}[${t.guard}]`]);
        queue.push(t.to);
      }
    }
  }
  const lines = machine.states.flatMap((state) => {
    const path = paths.get(state);
    if (path === undefined) return [];
    return [`${state}: ${path.length > 0 ? path.join(" ") : "(initial)"}`];
  });
  return `${lines.join("\n")}\n`;
}
