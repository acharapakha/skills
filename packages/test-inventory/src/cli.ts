#!/usr/bin/env node
// test-inventory: list every test in a folder with its justification, runner, environment
// and audit signals.

import { statSync } from "node:fs";
import { buildInventory, type FileReport, type Inventory, type Located } from "./inventory.ts";

const USAGE = `Usage: test-inventory [dir] [--format json|md] [--require-justification]

Lists every JS/TS test file under dir (default: current folder), skipping
node_modules, build output and dot folders. For each test: its line, name and
the comment directly above it (its justification). For each file: its runner
and environment with their source, and the lines that show DOM use, mocks of
relative modules, spies, call-count assertions and relative imports.

  --format json             machine-readable (default)
  --format md               Markdown, for notes and reviews
  --require-justification   exit 1 if any test has a missing or empty justification
`;

function main(argv: readonly string[]): number {
  let dir = ".";
  let format = "json";
  let requireJustification = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(USAGE);
      return 0;
    }
    if (arg === "--format") {
      format = argv[++i] ?? "";
      if (format !== "json" && format !== "md") return fail(`--format must be json or md, got "${format}"`);
    } else if (arg === "--require-justification") {
      requireJustification = true;
    } else if (arg !== undefined && !arg.startsWith("-")) {
      dir = arg;
    } else {
      return fail(`unknown option ${arg}`);
    }
  }
  try {
    if (!statSync(dir).isDirectory()) return fail(`not a directory: ${dir}`);
  } catch {
    return fail(`not found: ${dir}`);
  }
  const inventory = buildInventory(dir);
  process.stdout.write(format === "md" ? toMarkdown(inventory) : `${JSON.stringify(inventory, null, 2)}\n`);
  if (!requireJustification) return 0;
  const unjustified = inventory.files.flatMap((f) =>
    f.tests
      .filter((t) => t.justification.status !== "present")
      .map((t) => `${f.path}:${t.line} ${t.name ?? "(unnamed)"}: justification ${t.justification.status}`),
  );
  if (unjustified.length === 0) return 0;
  process.stderr.write(`test-inventory: ${unjustified.length} test(s) without a justification:\n`);
  process.stderr.write(`${unjustified.join("\n")}\n`);
  return 1;
}

function toMarkdown(inv: Inventory): string {
  const out: string[] = [];
  const j = inv.summary.justification;
  out.push(
    `**${inv.summary.tests} tests in ${inv.summary.files} files.** Justification: ${j.present} present, ${j.empty} empty, ${j.missing} missing.`,
  );
  if (inv.files.length === 0) out.push("", "No test files found.");
  for (const f of inv.files) out.push("", ...fileMarkdown(f));
  if (inv.skipped.length > 0) {
    out.push("", "**Skipped:**", ...inv.skipped.map((s) => `- \`${s.path}\`: ${s.reason}`));
  }
  return `${out.join("\n")}\n`;
}

function fileMarkdown(f: FileReport): string[] {
  const cell = (s: string): string => s.replaceAll("|", "\\|");
  const signal = (label: string, xs: readonly Located[]): string =>
    `- ${label}: ${xs.length === 0 ? "none" : xs.map((x) => `${x.line} \`${cell(x.text)}\``).join(", ")}`;
  return [
    `### \`${f.path}\``,
    "",
    `Runner **${f.runner.value}** (${f.runner.source}); environment **${f.environment.value}** (${f.environment.source}).`,
    "",
    "| Line | Test | Justification |",
    "|---|---|---|",
    ...f.tests.map(
      (t) =>
        `| ${t.line} | ${cell(t.name ?? "(unnamed)")} | ${t.justification.status === "present" ? cell(t.justification.text) : `**${t.justification.status}**`} |`,
    ),
    "",
    signal("DOM use", f.domSignals),
    signal("Mocks of relative modules", f.internalMocks),
    signal("Spies", f.spies),
    signal("Call assertions", f.callAssertions),
    signal("Relative imports", f.relativeImports),
  ];
}

function fail(message: string): number {
  process.stderr.write(`test-inventory: ${message}\n${USAGE}`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
