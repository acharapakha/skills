// The machine file: its types and the parser that turns untrusted JSON into a Machine.

export interface Transition {
  readonly from: string;
  readonly event: string;
  readonly to: string;
  readonly guard?: string;
}

export interface Machine {
  readonly initial: string;
  readonly states: readonly string[];
  readonly final: readonly string[];
  readonly events: readonly string[];
  readonly transitions: readonly Transition[];
}

export type ParseResult =
  { readonly ok: true; readonly machine: Machine } | { readonly ok: false; readonly errors: readonly string[] };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const NAME_RULE = "a name (letters, digits and _, not starting with a digit)";
const MACHINE_KEYS = ["description", "initial", "states", "final", "events", "transitions"];
const TRANSITION_KEYS = ["from", "event", "to", "guard"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isName(value: unknown): value is string {
  return typeof value === "string" && NAME.test(value);
}

function unknownKeys(record: Record<string, unknown>, allowed: readonly string[], where: string): string[] {
  return Object.keys(record)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${where}: unknown key "${key}" (allowed: ${allowed.join(", ")})`);
}

function nameList(value: unknown, key: string, errors: string[]): string[] {
  if (!Array.isArray(value)) {
    errors.push(`"${key}" must be an array of names`);
    return [];
  }
  const names: string[] = [];
  for (const [i, item] of value.entries()) {
    if (!isName(item)) errors.push(`${key}[${i}] must be ${NAME_RULE}, got ${JSON.stringify(item)}`);
    else if (names.includes(item)) errors.push(`${key}[${i}]: "${item}" is listed twice`);
    else names.push(item);
  }
  return names;
}

/** Schema and reference checks. Graph checks (reachability and so on) are in validate.ts. */
export function parseMachine(json: unknown): ParseResult {
  if (!isRecord(json)) return { ok: false, errors: ["the machine must be a JSON object"] };
  const errors = unknownKeys(json, MACHINE_KEYS, "machine");
  if (json.description !== undefined && typeof json.description !== "string") {
    errors.push('"description" must be a string');
  }

  const states = nameList(json.states, "states", errors);
  const events = nameList(json.events, "events", errors);
  const final = json.final === undefined ? [] : nameList(json.final, "final", errors);
  if (Array.isArray(json.states) && json.states.length === 0) errors.push('"states" must list at least one state');
  for (const name of final) {
    if (!states.includes(name)) errors.push(`final: unknown state "${name}"`);
  }

  const initial = json.initial;
  if (!isName(initial)) errors.push(`"initial" must be ${NAME_RULE}, got ${JSON.stringify(initial)}`);
  else if (!states.includes(initial)) errors.push(`initial: unknown state "${initial}"`);

  const transitions: Transition[] = [];
  if (!Array.isArray(json.transitions)) {
    errors.push('"transitions" must be an array');
  } else {
    for (const [i, item] of json.transitions.entries()) {
      const where = `transitions[${i}]`;
      if (!isRecord(item)) {
        errors.push(`${where} must be an object with from, event, to and an optional guard`);
        continue;
      }
      const before = errors.length;
      errors.push(...unknownKeys(item, TRANSITION_KEYS, where));
      const { from, event, to, guard } = item;
      for (const [key, value] of [
        ["from", from],
        ["event", event],
        ["to", to],
      ] as const) {
        if (!isName(value)) errors.push(`${where}.${key} must be ${NAME_RULE}, got ${JSON.stringify(value)}`);
      }
      if (guard !== undefined && !isName(guard)) {
        errors.push(`${where}.guard must be ${NAME_RULE}, got ${JSON.stringify(guard)}`);
      }
      if (isName(from) && !states.includes(from)) errors.push(`${where}.from: unknown state "${from}"`);
      if (isName(to) && !states.includes(to)) errors.push(`${where}.to: unknown target state "${to}"`);
      if (isName(event) && !events.includes(event)) errors.push(`${where}.event: undeclared event "${event}"`);
      if (errors.length > before || !isName(from) || !isName(event) || !isName(to)) continue;
      transitions.push(isName(guard) ? { from, event, to, guard } : { from, event, to });
    }
  }

  if (errors.length > 0 || !isName(initial)) return { ok: false, errors };
  return { ok: true, machine: { initial, states, final, events, transitions } };
}

/** Every guard name the machine uses, in order of first use. */
export function guardNames(machine: Machine): string[] {
  const names: string[] = [];
  for (const t of machine.transitions) {
    if (t.guard !== undefined && !names.includes(t.guard)) names.push(t.guard);
  }
  return names;
}

/** `event` or `event [guard]`, the label used in diagrams, tables and paths. */
export function label(t: Transition): string {
  return t.guard === undefined ? t.event : `${t.event} [${t.guard}]`;
}
