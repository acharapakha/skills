#!/usr/bin/env node
// ci-cost: estimate a repo's GitHub Actions cost per trigger from its workflow files.

import { statSync } from "node:fs";
import { InputError } from "./errors.ts";
import { estimate, type Report, type Runner } from "./estimate.ts";
import { type HistoryJob, readHistory } from "./history.ts";
import { listWorkflowFiles } from "./workflow.ts";

const USAGE = `Usage: ci-cost [dir] [--history <file>]... [--matrix <job>=<n>]... [--default-minutes <n>] [--format json|md]

Reads dir/.github/workflows (default dir: current folder), follows local reusable
workflows (uses: ./...) and expands static matrices. Prints, per trigger, the job
count, the critical path in stages and the estimated billed runner minutes.

  --history <file>        durations from \`gh run view <id> --json jobs\`; repeatable
  --matrix <job>=<n>      size of a matrix that comes from an expression, by job id
  --default-minutes <n>   billed minutes per job instance with no history (default 1)
  --format json|md        machine-readable (default), or Markdown for a PR or ledger
`;

function main(argv: readonly string[]): number {
  let dir = ".";
  let format = "json";
  let defaultMinutes = 1;
  const historyFiles: string[] = [];
  const matrixSizes = new Map<string, number>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(USAGE);
      return 0;
    }
    if (arg === "--format") {
      format = argv[++i] ?? "";
      if (format !== "json" && format !== "md") return fail(`--format must be json or md, got "${format}"`);
    } else if (arg === "--history") {
      const file = argv[++i];
      if (file === undefined) return fail("--history needs a file");
      historyFiles.push(file);
    } else if (arg === "--matrix") {
      const m = /^([\w-]+)=(\d+)$/.exec(argv[++i] ?? "");
      if (m?.[1] === undefined || m[2] === undefined || Number(m[2]) < 1) {
        return fail("--matrix needs <job>=<n> with n >= 1");
      }
      matrixSizes.set(m[1], Number(m[2]));
    } else if (arg === "--default-minutes") {
      defaultMinutes = Number(argv[++i]);
      if (!Number.isInteger(defaultMinutes) || defaultMinutes < 1) {
        return fail("--default-minutes needs a whole number >= 1");
      }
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
  try {
    const history: HistoryJob[] = historyFiles.flatMap(readHistory);
    const report = estimate(dir, listWorkflowFiles(dir), { matrixSizes, history, defaultMinutes });
    process.stdout.write(format === "md" ? toMarkdown(report) : `${JSON.stringify(report, null, 2)}\n`);
    return 0;
  } catch (error) {
    if (error instanceof InputError) return fail(error.message);
    throw error;
  }
}

function runners(r: Readonly<Partial<Record<Runner, number>>>): string {
  const parts = Object.entries(r).map(([runner, n]) => `${runner} ${n}`);
  return parts.length > 0 ? parts.join(", ") : "none";
}

function toMarkdown(report: Report): string {
  const cell = (s: string): string => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  const { rates } = report;
  const lines = [
    "| Trigger | Jobs | Critical path (stages) | Billed minutes | Cost if private (USD) | Complete |",
    "|---|---|---|---|---|---|",
    ...report.triggers.map(
      (t) =>
        `| ${t.event} | ${t.jobs} | ${t.criticalPathStages} | ${t.totalBilledMinutes} (${runners(t.billedMinutes)}) | ${t.costUsd} | ${t.complete ? "yes" : "no, lower bound"} |`,
    ),
    "",
    `Rates (USD/min): ${Object.entries(rates.usdPerMinute)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}; ${rates.rounding}; ${rates.publicRepos}. Source: ${rates.source} (checked ${rates.checked}).`,
    `Durations: ${report.historyJobs} history jobs; jobs with no match are counted at ${report.defaultMinutes} min each.`,
  ];
  for (const t of report.triggers) {
    lines.push("", `### ${t.event}`, "");
    for (const w of t.workflows)
      lines.push(`- \`${w.file}\`${w.filters.length > 0 ? `: ${w.filters.join("; ")}` : ""}`);
    lines.push(
      "",
      "| Job | Instances | Runner | Min/instance | From | Billed min | Condition |",
      "|---|---|---|---|---|---|---|",
    );
    for (const j of t.jobDetails) {
      lines.push(
        `| ${cell(j.job)} | ${j.instances} | ${runners(j.runners)} | ${j.minutesPerInstance} | ${j.minutesSource} | ${j.billedMinutes} | ${cell(j.condition ?? "")} |`,
      );
    }
    if (t.skippedJobs.length > 0) {
      lines.push("", `Not run on ${t.event} (its \`if:\` names another event): ${t.skippedJobs.map(cell).join(", ")}`);
    }
    if (t.unknowns.length > 0) lines.push("", "Unknown:", ...t.unknowns.map((u) => `- ${u}`));
  }
  if (report.warnings.length > 0) lines.push("", "Warnings:", ...report.warnings.map((w) => `- ${w}`));
  return `${lines.join("\n")}\n`;
}

function fail(message: string): number {
  process.stderr.write(`ci-cost: ${message}\n${USAGE}`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
