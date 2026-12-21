#!/usr/bin/env node
// ledger: keep citations verbatim and every claim in an append-only ledger.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { addCitation, getCitation, newCitationFile } from "./citations.ts";
import {
  type AddInput,
  addEntry,
  EVIDENCE_STATUSES,
  type EvidenceStatus,
  KINDS,
  type Kind,
  queryEntries,
  type Result,
  resolveSuggestion,
} from "./ledger.ts";

const USAGE = `Usage: ledger <command> [options]

  cite      Store stdin verbatim as the next citation; prints its ID.
            [--date YYYY-MM-DD] [--context "<what it answers>"]
  add       Append a ledger entry; prints its ID.
            --kind claim|decision|suggestion|interpretation
            --statement "<text>" --evidence "<citation ID, URL, file:line, command output>"
            [--status ${EVIDENCE_STATUSES.join("|")}]   (claim, interpretation)
            [--verify-by "<what would verify it>"]       (required when unverified)
            [--supersedes <ID>]
  resolve   Settle a pending suggestion: <S-ID> accepted|rejected --by <ID>
  query     Print matching ledger rows: [text] [--kind <kind>] [--status <word>]
            Superseded entries are hidden unless --all.
  show      Print a citation verbatim: <U-ID>

Common: --ledger <file> (default docs/evidence/ledger.md)
        --citations <dir> (default docs/evidence/citations)
`;

const options = {
  ledger: { type: "string", default: "docs/evidence/ledger.md" },
  citations: { type: "string", default: "docs/evidence/citations" },
  date: { type: "string" },
  context: { type: "string" },
  kind: { type: "string" },
  statement: { type: "string" },
  evidence: { type: "string" },
  status: { type: "string" },
  "verify-by": { type: "string" },
  supersedes: { type: "string" },
  by: { type: "string" },
  all: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

function die(message: string): never {
  process.stderr.write(`ledger: ${message}\n`);
  process.exit(1);
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) die(result.error);
  return result.value;
}

function read(path: string): string {
  if (!existsSync(path)) die(`${path} does not exist`);
  return readFileSync(path, "utf8");
}

const isKind = (v: string): v is Kind => (KINDS as readonly string[]).includes(v);
const isStatus = (v: string): v is EvidenceStatus => (EVIDENCE_STATUSES as readonly string[]).includes(v);

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function main(argv: readonly string[]): void {
  const { values, positionals } = parseArgs({ args: [...argv], options, allowPositionals: true, strict: true });
  const [command, ...rest] = positionals;
  if (values.help === true || command === undefined) {
    process.stdout.write(USAGE);
    return;
  }

  switch (command) {
    case "cite": {
      const date = values.date ?? today();
      const file = join(values.citations, `${date}.md`);
      const current = existsSync(file) ? readFileSync(file, "utf8") : newCitationFile(date);
      const message = readFileSync(0, "utf8");
      const { text, id } = unwrap(addCitation(current, date, message, values.context));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      process.stdout.write(`${id}\n`);
      return;
    }
    case "add": {
      const kind = values.kind ?? die("--kind is required");
      if (!isKind(kind)) die(`--kind must be one of ${KINDS.join(", ")}`);
      const base = {
        statement: values.statement ?? die("--statement is required"),
        evidence: values.evidence ?? die("--evidence is required"),
        ...(values.supersedes === undefined ? {} : { supersedes: values.supersedes }),
      };
      let input: AddInput;
      if (kind === "claim" || kind === "interpretation") {
        const status = values.status ?? die(`--status is required for a ${kind}`);
        if (!isStatus(status)) die(`--status must be one of ${EVIDENCE_STATUSES.join(", ")}`);
        const verifyBy = values["verify-by"];
        input = { ...base, kind, status, ...(verifyBy === undefined ? {} : { verifyBy }) };
      } else {
        if (values.status !== undefined)
          die(`a ${kind} takes no --status: it starts as ${kind === "decision" ? "user-confirmed" : "pending"}`);
        input = { ...base, kind };
      }
      const { text, id } = unwrap(addEntry(read(values.ledger), input));
      writeFileSync(values.ledger, text);
      process.stdout.write(`${id}\n`);
      return;
    }
    case "resolve": {
      const [id, outcome] = rest;
      if (id === undefined || (outcome !== "accepted" && outcome !== "rejected"))
        die("usage: resolve <S-ID> accepted|rejected --by <ID>");
      const text = unwrap(resolveSuggestion(read(values.ledger), id, outcome, values.by ?? ""));
      writeFileSync(values.ledger, text);
      process.stdout.write(`${id} ${outcome}\n`);
      return;
    }
    case "query": {
      const kind = values.kind;
      if (kind !== undefined && !isKind(kind)) die(`--kind must be one of ${KINDS.join(", ")}`);
      const rows = queryEntries(read(values.ledger), {
        ...(rest[0] === undefined ? {} : { text: rest.join(" ") }),
        ...(kind === undefined ? {} : { kind }),
        ...(values.status === undefined ? {} : { status: values.status }),
        all: values.all === true,
      });
      process.stdout.write(rows.length > 0 ? `${rows.join("\n")}\n` : "");
      return;
    }
    case "show": {
      const id = rest[0] ?? die("usage: show <U-ID>");
      const m = /^U-(\d{4})(\d{2})(\d{2})-\d+$/.exec(id) ?? die(`${id} is not a citation ID (U-YYYYMMDD-NN)`);
      const file = join(values.citations, `${m[1]}-${m[2]}-${m[3]}.md`);
      const quote = getCitation(read(file), id) ?? die(`${id} is not in ${file}`);
      process.stdout.write(`${quote}\n`);
      return;
    }
    default:
      die(`unknown command "${command}"\n\n${USAGE}`);
  }
}

main(process.argv.slice(2));
