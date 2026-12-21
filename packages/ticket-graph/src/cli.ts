#!/usr/bin/env node
// ticket-graph: check a ticket plan's dependency graph and print its parallel waves.

import { readFileSync } from "node:fs";
import { parsePlan, type Ticket } from "./graph.ts";

const USAGE = `Usage: ticket-graph waves <plan.json | -> [--format json|md]

Reads a plan, {"tickets": [{"id", "title", "blockedBy": [ids]}]} (other
fields are ignored), from a file or stdin (-). Checks it: ids unique, every
blocker a ticket in the plan, no ticket blocked by itself, no cycles. Then
prints the waves: wave 1 has no blockers, and each later wave is blocked only
by earlier ones. Tickets in one wave can run in parallel.

  --format json   {"waves": [["id", ...], ...]} (default)
  --format md     a Markdown table, for a plan or a PR

Exit 0: valid. Exit 1: the plan has errors (all listed on stderr). Exit 2: usage.
`;

function main(argv: readonly string[]): number {
  const [command, ...rest] = argv;
  if (command === "--help" || command === "-h") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (command === undefined) return usage("give a command");
  if (command !== "waves") return usage(`unknown command "${command}"`);
  let file: string | undefined;
  let format = "json";
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--format") {
      format = rest[++i] ?? "";
      if (format !== "json" && format !== "md") return usage(`--format must be json or md, got "${format}"`);
    } else if (arg !== undefined && (arg === "-" || !arg.startsWith("-")) && file === undefined) {
      file = arg;
    } else {
      return usage(`unexpected argument ${arg}`);
    }
  }
  if (file === undefined) return usage("give a plan file, or - for stdin");

  let text: string;
  try {
    text = readFileSync(file === "-" ? 0 : file, "utf8");
  } catch (e) {
    return usage(`cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (e) {
    return invalid([`not valid JSON: ${e instanceof Error ? e.message : String(e)}`]);
  }
  const result = parsePlan(input);
  if (!result.ok) return invalid(result.errors);
  process.stdout.write(
    format === "md"
      ? toMarkdown(result.tickets, result.waves)
      : `${JSON.stringify({ waves: result.waves }, null, 2)}\n`,
  );
  return 0;
}

function toMarkdown(tickets: readonly Ticket[], waves: readonly (readonly string[])[]): string {
  const byId = new Map(tickets.map((t) => [t.id, t]));
  const cell = (s: string): string => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  const lines = ["| Wave | Ticket | Title | Blocked by |", "|---|---|---|---|"];
  waves.forEach((wave, i) => {
    for (const id of wave) {
      const t = byId.get(id);
      const blockers = t && t.blockedBy.length > 0 ? t.blockedBy.join(", ") : "none";
      lines.push(`| ${i + 1} | ${cell(id)} | ${cell(t?.title ?? "")} | ${cell(blockers)} |`);
    }
  });
  return `${lines.join("\n")}\n`;
}

function invalid(errors: readonly string[]): number {
  process.stderr.write(`ticket-graph: the plan is invalid\n${errors.map((e) => `  - ${e}`).join("\n")}\n`);
  return 1;
}

function usage(message: string): number {
  process.stderr.write(`ticket-graph: ${message}\n${USAGE}`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
