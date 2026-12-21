// Black-box tests through the CLI, the interface the ci-efficiency skill calls.
// Each test states why it exists.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

interface JobEstimate {
  job: string;
  instances: number;
  runners: Record<string, number>;
  minutesPerInstance: number;
  minutesSource: string;
  billedMinutes: number;
}
interface TriggerEstimate {
  event: string;
  workflows: { file: string; filters: string[] }[];
  jobs: number;
  criticalPathStages: number;
  billedMinutes: Record<string, number>;
  totalBilledMinutes: number;
  costUsd: number;
  complete: boolean;
  unknowns: string[];
  skippedJobs: string[];
  jobDetails: JobEstimate[];
}
interface Report {
  triggers: TriggerEstimate[];
  warnings: string[];
}

function repoWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "ci-cost-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function run(args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

function report(args: readonly string[]): Report {
  const r = run(args);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Report;
}

function trigger(r: Report, event: string): TriggerEstimate {
  const t = r.triggers.find((x) => x.event === event);
  assert.ok(t, `no trigger ${event}`);
  return t;
}

// A pipeline like this repo's (SHA-pinned actions): a discover job, a reusable per-package template fed by a
// matrix from job outputs, and a gate.
const PIPELINE = {
  ".github/workflows/ci.yml": `
on:
  pull_request:
  push:
    branches: [main]
jobs:
  prepare:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
  package:
    needs: prepare
    strategy:
      matrix:
        package: \${{ fromJSON(needs.prepare.outputs.packages) }}
    name: package (\${{ matrix.package }})
    uses: ./.github/workflows/package.yml
  ok:
    if: always()
    needs: [prepare, package]
    runs-on: ubuntu-latest
    steps: [{ run: echo }]
  release:
    needs: ok
    if: \${{ github.event_name == 'push' && needs.ok.result == 'success' }}
    runs-on: ubuntu-latest
    steps: [{ run: echo }]
`,
  ".github/workflows/package.yml": `
on: workflow_call
jobs:
  test:
    runs-on: ubuntu-latest
    steps: [{ run: echo }]
  build:
    needs: test
    runs-on: ubuntu-latest
    steps: [{ run: echo }]
`,
};

// Why: the main case. Reusable templates and matrices from job outputs must be counted, the
// critical path must run through the called workflow's own chain, and a job gated on another
// event must not be billed on this one.
test("pipeline: reusable workflow times a matrix size; critical path crosses the call; event-gated job", () => {
  const dir = repoWith(PIPELINE);
  const r = report([dir, "--matrix", "package=3"]);
  assert.deepEqual(
    r.triggers.map((t) => t.event),
    ["pull_request", "push"],
  );
  const pr = trigger(r, "pull_request");
  assert.equal(pr.jobs, 1 + 3 * 2 + 1);
  assert.equal(pr.criticalPathStages, 1 + 2 + 1);
  assert.equal(pr.totalBilledMinutes, 8);
  assert.equal(pr.costUsd, 0.048);
  assert.equal(pr.complete, true);
  assert.deepEqual(pr.skippedJobs, ["release"]);
  const push = trigger(r, "push");
  assert.deepEqual(push.workflows[0]?.filters, ["branches: main"]);
  assert.equal(push.jobs, pr.jobs + 1);
  assert.equal(push.criticalPathStages, pr.criticalPathStages + 1);
});

// Why: an unknown matrix size must never pass as a complete estimate.
test("matrix from an expression with no --matrix: counted as 1, marked incomplete, says which flag to pass", () => {
  const pr = trigger(report([repoWith(PIPELINE)]), "pull_request");
  assert.equal(pr.jobs, 4);
  assert.equal(pr.complete, false);
  assert.match(pr.unknowns.join("\n"), /--matrix package=<n>/);
});

// Why: billing rounds each job up to the whole minute and skipped jobs cost nothing; history
// names from gh must match templated and reusable job names.
test("history: per-job minutes rounded up, skipped jobs count 0, names matched through the template", () => {
  const dir = repoWith(PIPELINE);
  const history = join(dir, "run.json");
  const job = (name: string, seconds: number, conclusion = "success") => ({
    name,
    status: "completed",
    conclusion,
    startedAt: "2026-01-01T00:00:00Z",
    completedAt: new Date(Date.parse("2026-01-01T00:00:00Z") + seconds * 1000).toISOString(),
  });
  writeFileSync(
    history,
    JSON.stringify({
      jobs: [
        job("prepare", 20),
        job("package (a) / test", 61),
        job("package (b) / test", 30),
        job("package (a) / build", 10),
        job("package (b) / build", 0, "skipped"),
        job("ok", 3),
      ],
    }),
  );
  const r = report([dir, "--matrix", "package=2", "--history", history]);
  assert.deepEqual(r.warnings, [], "one job seen under two triggers is not an ambiguous match");
  const pr = trigger(r, "pull_request");
  const test = pr.jobDetails.find((j) => j.job.endsWith("/ test"));
  assert.equal(test?.minutesPerInstance, 1.5);
  assert.equal(test?.minutesSource, "history (2 runs)");
  const build = pr.jobDetails.find((j) => j.job.endsWith("/ build"));
  assert.equal(build?.billedMinutes, 1);
  assert.equal(pr.totalBilledMinutes, 1 + 3 + 1 + 1);
});

// Why: static matrices follow GitHub's include/exclude rules, and runner OS changes the price.
test("static matrix: exclude and include applied, runs-on from matrix.os priced per OS", () => {
  const dir = repoWith({
    ".github/workflows/test.yml": `
on: [push]
jobs:
  test:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
        node: [24, 26]
        exclude:
          - os: macos-latest
            node: 24
        include:
          - os: ubuntu-latest
            experimental: true
          - os: ubuntu-24.04-arm
            node: 26
    runs-on: \${{ matrix.os }}
    steps: [{ run: echo }]
`,
  });
  const push = trigger(report([dir]), "push");
  assert.equal(push.jobs, 6);
  assert.deepEqual(push.billedMinutes, { linux: 2, windows: 2, macos: 1, "linux-arm64": 1 });
  assert.equal(push.costUsd, 2 * 0.006 + 2 * 0.01 + 0.062 + 0.005);
  assert.equal(push.complete, true);
});

// Why: runners and workflows the tool cannot price must be named, not silently priced as Linux.
test("unknown runner labels and remote reusable workflows are listed and make the estimate incomplete", () => {
  const dir = repoWith({
    ".github/workflows/x.yml": `
on: { schedule: [{ cron: "0 3 * * 1" }] }
jobs:
  big:
    runs-on: { group: large-runners }
    steps: [{ run: echo }]
  mine:
    runs-on: [self-hosted, linux]
    steps: [{ run: echo }]
  shared:
    uses: some-org/ci/.github/workflows/x.yml@v1
`,
  });
  const s = trigger(report([dir]), "schedule");
  assert.deepEqual(s.workflows[0]?.filters, ["cron: 0 3 * * 1"]);
  assert.deepEqual(s.billedMinutes, { unknown: 1, "self-hosted": 1 });
  assert.equal(s.costUsd, 0);
  assert.equal(s.complete, false);
  assert.equal(s.unknowns.length, 2);
});

// Why: bad input must fail clearly with exit 2, and a local `uses:` must not read outside the repo.
test("fails clearly: needs cycle, unknown need, path outside the repo, no workflows, unused --matrix", () => {
  const wf = (jobs: string) => repoWith({ ".github/workflows/a.yml": `on: push\njobs:\n${jobs}` });
  const outside = repoWith({
    "outside.yml": "on: workflow_call\njobs:\n  x: { runs-on: ubuntu-latest }\n",
    "repo/.github/workflows/a.yml": "on: push\njobs:\n  a: { uses: ./../outside.yml }\n",
  });
  const cases: [string[], RegExp][] = [
    [
      [wf("  a: { needs: b, runs-on: ubuntu-latest }\n  b: { needs: a, runs-on: ubuntu-latest }\n")],
      /cycle through job/,
    ],
    [[wf("  a: { needs: zzz, runs-on: ubuntu-latest }\n")], /unknown job "zzz"/],
    [[`${outside}/repo`], /outside the repo/],
    [[repoWith({ "README.md": "x" })], /no \.github\/workflows folder/],
    [[wf("  a: { runs-on: ubuntu-latest }\n"), "--matrix", "a=2"], /--matrix a: no job/],
  ];
  for (const [args, message] of cases) {
    const r = run(args);
    assert.equal(r.status, 2, `${args.join(" ")}: ${r.stdout}`);
    assert.match(r.stderr, message);
  }
});
