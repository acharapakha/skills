// The evidence ledger: Markdown tables, one per entry kind, rows `| ID | statement | evidence | status |`.
// Pure functions over the file text; the CLI does the I/O.
//
// Entry lifecycle (the state machine this module enforces):
//   claim, interpretation: born with an evidence status; never edited. A later
//     entry with `supersedes` replaces it.
//   decision: born user-confirmed; never edited; superseded like a claim.
//   suggestion: born pending; pending -> accepted | rejected (the only in-place edit).

export type Kind = "claim" | "decision" | "suggestion" | "interpretation";
export type EvidenceStatus = "verified" | "user-confirmed" | "reported" | "unverified" | "refuted";
export type SuggestionStatus = "pending" | "accepted" | "rejected";

export const KINDS: readonly Kind[] = ["claim", "decision", "suggestion", "interpretation"];
export const EVIDENCE_STATUSES: readonly EvidenceStatus[] = [
  "verified",
  "user-confirmed",
  "reported",
  "unverified",
  "refuted",
];

const PREFIX: Readonly<Record<Kind, string>> = { claim: "C", decision: "D", suggestion: "S", interpretation: "I" };
const ROW = /^\| ([A-Z])-(\d+) \|/;

export type NewEntry =
  | { readonly kind: "claim" | "interpretation"; readonly status: EvidenceStatus; readonly verifyBy?: string }
  | { readonly kind: "decision" }
  | { readonly kind: "suggestion" };

export type AddInput = NewEntry & {
  readonly statement: string;
  readonly evidence: string;
  readonly supersedes?: string;
};

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function cell(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
}

function rowIds(lines: readonly string[], prefix: string): { last: number; max: number } {
  let last = -1;
  let max = 0;
  lines.forEach((line, i) => {
    const m = ROW.exec(line);
    if (m?.[1] === prefix && m[2] !== undefined) {
      last = i;
      max = Math.max(max, Number(m[2]));
    }
  });
  return { last, max };
}

export function hasEntry(text: string, id: string): boolean {
  return text.split("\n").some((line) => line.startsWith(`| ${id} |`));
}

function initialStatus(entry: AddInput): Result<string> {
  switch (entry.kind) {
    case "decision":
      return { ok: true, value: "user-confirmed" };
    case "suggestion":
      return { ok: true, value: "pending" };
    case "claim":
    case "interpretation": {
      if (entry.status !== "unverified") return { ok: true, value: entry.status };
      // EV-9: an unchecked claim says what would verify it.
      if (!entry.verifyBy?.trim()) return fail("status unverified needs --verify-by: what would verify it");
      return { ok: true, value: `**unverified**: ${entry.verifyBy.trim()}` };
    }
  }
}

/** Appends an entry under its kind's table. Returns the new text and the new ID. */
export function addEntry(text: string, entry: AddInput): Result<{ text: string; id: string }> {
  if (!entry.statement.trim()) return fail("statement is empty");
  if (!entry.evidence.trim()) return fail("evidence is empty: give a citation ID, URL, file:line or command output");
  if (entry.supersedes !== undefined && !hasEntry(text, entry.supersedes)) {
    return fail(`supersedes ${entry.supersedes}, which is not in the ledger`);
  }
  const status = initialStatus(entry);
  if (!status.ok) return status;

  const prefix = PREFIX[entry.kind];
  const lines = text.split("\n");
  const { last, max } = rowIds(lines, prefix);
  if (last < 0) return fail(`the ledger has no ${entry.kind} table (no ${prefix}- rows); add one first`);

  const id = `${prefix}-${String(max + 1).padStart(3, "0")}`;
  const statement =
    entry.supersedes === undefined ? entry.statement : `Supersedes ${entry.supersedes}. ${entry.statement}`;
  const row = `| ${id} | ${cell(statement)} | ${cell(entry.evidence)} | ${status.value} |`;
  lines.splice(last + 1, 0, row);
  return { ok: true, value: { text: lines.join("\n"), id } };
}

/** pending -> accepted | rejected, citing the entry that settled it. */
export function resolveSuggestion(
  text: string,
  id: string,
  outcome: Exclude<SuggestionStatus, "pending">,
  by: string,
): Result<string> {
  if (!id.startsWith("S-")) return fail(`${id} is not a suggestion; claims and decisions are superseded, not edited`);
  if (!by.trim()) return fail("--by is required: the decision or citation that settled it");
  const lines = text.split("\n");
  const index = lines.findIndex((line) => line.startsWith(`| ${id} |`));
  const line = lines[index];
  if (line === undefined) return fail(`${id} is not in the ledger`);
  const cells = line.split(/(?<!\\)\|/);
  // ["", " id ", " statement ", " evidence ", " status ", ""]
  const current = cells[4]?.trim() ?? "";
  if (current !== "pending") return fail(`${id} is "${current}"; only a pending suggestion can be resolved`);
  cells[4] = ` ${outcome} (${cell(by)}) `;
  lines[index] = cells.join("|");
  return { ok: true, value: lines.join("\n") };
}

export type QueryFilter = {
  readonly text?: string;
  readonly kind?: Kind;
  readonly status?: string;
  /** Include entries that a later entry supersedes. */
  readonly all?: boolean;
};

/** Ledger rows matching every given filter, as they appear in the file. */
export function queryEntries(text: string, filter: QueryFilter): string[] {
  const prefix = filter.kind === undefined ? undefined : PREFIX[filter.kind];
  const needle = filter.text?.toLowerCase();
  const lines = text.split("\n");
  const superseded = new Set(
    lines
      .filter((line) => ROW.test(line))
      .flatMap((line) => [...line.matchAll(/Supersedes ([A-Z]-\d+)/g)].map((m) => m[1] ?? "")),
  );
  return lines.filter((line) => {
    const m = ROW.exec(line);
    if (m === null) return false;
    if (filter.all !== true && superseded.has(`${m[1]}-${m[2]}`)) return false;
    if (prefix !== undefined && m[1] !== prefix) return false;
    if (needle !== undefined && !line.toLowerCase().includes(needle)) return false;
    if (filter.status !== undefined) {
      const status = line.split(/(?<!\\)\|/)[4]?.toLowerCase() ?? "";
      if (!status.includes(filter.status.toLowerCase())) return false;
    }
    return true;
  });
}
