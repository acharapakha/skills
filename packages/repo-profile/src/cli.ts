#!/usr/bin/env node
// repo-profile: print a repo's convention profile, extracted from its config files.

import { statSync } from "node:fs";
import { extractProfile, type Profile } from "./profile.ts";
import { openRepo } from "./repo.ts";

const USAGE = `Usage: repo-profile [dir] [--format json|md]

Prints the convention profile of the repo folder (default: current folder).
Every finding names the file it came from. Categories with no config are
listed under gaps. Workspace packages are listed: profile each one too.

  --format json   machine-readable (default)
  --format md     a Markdown table, for notes and ledgers
`;

function main(argv: readonly string[]): number {
  let dir = ".";
  let format = "json";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(USAGE);
      return 0;
    }
    if (arg === "--format") {
      format = argv[++i] ?? "";
      if (format !== "json" && format !== "md") return fail(`--format must be json or md, got "${format}"`);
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
  const profile = extractProfile(openRepo(dir));
  process.stdout.write(format === "md" ? toMarkdown(profile) : `${JSON.stringify(profile, null, 2)}\n`);
  return 0;
}

function toMarkdown(p: Profile): string {
  const cell = (s: string): string => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  const rows = p.findings.map(
    (f) => `| ${f.category} | ${cell(f.value)} | \`${cell(f.source)}\` | ${cell(f.detail ?? "")} |`,
  );
  const lines = ["| Category | Value | Source | Detail |", "|---|---|---|---|", ...rows, ""];
  lines.push(`**Gaps (no config found):** ${p.gaps.length > 0 ? p.gaps.join(", ") : "none"}`);
  if (p.workspacePackages.length > 0) lines.push("", `**Workspace packages:** ${p.workspacePackages.join(", ")}`);
  if (p.unexpandedPatterns.length > 0) lines.push("", `**Patterns not expanded:** ${p.unexpandedPatterns.join(", ")}`);
  return `${lines.join("\n")}\n`;
}

function fail(message: string): number {
  process.stderr.write(`repo-profile: ${message}\n${USAGE}`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
