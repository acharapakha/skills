// Pure graph logic: validate a ticket plan and layer it into waves.
// A wave holds every ticket whose blockers all sit in earlier waves, so the
// tickets of one wave can be worked in parallel.

export interface Ticket {
  readonly id: string;
  readonly title: string;
  readonly blockedBy: readonly string[];
}

export type Result =
  | { readonly ok: true; readonly tickets: readonly Ticket[]; readonly waves: readonly (readonly string[])[] }
  | { readonly ok: false; readonly errors: readonly string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads the documented input shape. Fields other than id, title and blockedBy are ignored. */
export function parsePlan(input: unknown): Result {
  if (!isRecord(input) || !Array.isArray(input.tickets)) {
    return { ok: false, errors: ['input must be an object with a "tickets" array'] };
  }
  if (input.tickets.length === 0) return { ok: false, errors: ['"tickets" is empty'] };
  const errors: string[] = [];
  const tickets: Ticket[] = [];
  input.tickets.forEach((raw: unknown, i: number) => {
    const at = `tickets[${i}]`;
    if (!isRecord(raw)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    const { id, title, blockedBy } = raw;
    if (typeof id !== "string" || id.trim() === "") errors.push(`${at}: "id" must be a non-empty string`);
    if (typeof title !== "string" || title.trim() === "") errors.push(`${at}: "title" must be a non-empty string`);
    if (!Array.isArray(blockedBy) || !blockedBy.every((b): b is string => typeof b === "string")) {
      errors.push(`${at}: "blockedBy" must be an array of ticket ids (use [] for none)`);
    }
    if (typeof id === "string" && typeof title === "string" && Array.isArray(blockedBy)) {
      tickets.push({ id, title, blockedBy: blockedBy.filter((b): b is string => typeof b === "string") });
    }
  });
  if (errors.length > 0) return { ok: false, errors };
  return checkGraph(tickets);
}

/** Checks ids and edges, then layers the graph. Every problem found is reported, not just the first. */
export function checkGraph(tickets: readonly Ticket[]): Result {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const t of tickets) {
    if (ids.has(t.id)) errors.push(`duplicate id "${t.id}"`);
    ids.add(t.id);
  }
  for (const t of tickets) {
    for (const b of t.blockedBy) {
      if (b === t.id) errors.push(`"${t.id}" is blocked by itself`);
      else if (!ids.has(b)) errors.push(`"${t.id}" is blocked by "${b}", which is not a ticket in the plan`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  const waves: string[][] = [];
  const placed = new Set<string>();
  let remaining = [...tickets];
  while (remaining.length > 0) {
    const wave = remaining.filter((t) => t.blockedBy.every((b) => placed.has(b)));
    if (wave.length === 0) return { ok: false, errors: [`cycle: ${findCycle(remaining).join(" -> ")}`] };
    for (const t of wave) placed.add(t.id);
    waves.push(wave.map((t) => t.id));
    remaining = remaining.filter((t) => !placed.has(t.id));
  }
  return { ok: true, tickets, waves };
}

/**
 * One cycle among tickets that could not be placed, as "A -> B -> A" where
 * each ticket is blocked by the next. Every unplaced ticket has an unplaced
 * blocker, so following first unplaced blockers must revisit a ticket.
 */
function findCycle(unplaced: readonly Ticket[]): string[] {
  const byId = new Map(unplaced.map((t) => [t.id, t]));
  const path: string[] = [];
  const seenAt = new Map<string, number>();
  let current = unplaced[0];
  while (current !== undefined && !seenAt.has(current.id)) {
    seenAt.set(current.id, path.length);
    path.push(current.id);
    const next: string | undefined = current.blockedBy.find((b) => byId.has(b));
    current = next === undefined ? undefined : byId.get(next);
  }
  if (current === undefined) return path;
  return [...path.slice(seenAt.get(current.id)), current.id];
}
