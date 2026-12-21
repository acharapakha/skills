// Black-box tests through the CLI, the interface the repo-ingest skill calls.
// Each test states why it exists.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const CLI = join(import.meta.dirname, "cli.ts");

interface Finding {
  category: string;
  value: string;
  source: string;
  detail?: string;
}
interface Profile {
  findings: Finding[];
  gaps: string[];
  workspacePackages: string[];
  unexpandedPatterns: string[];
}

function repoWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "repo-profile-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function run(args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
}

function profile(dir: string): Profile {
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Profile;
}

function has(p: Profile, category: string, value: string, source?: string): Finding | undefined {
  return p.findings.find(
    (f) => f.category === category && f.value === value && (source === undefined || f.source === source),
  );
}

// Why: the main case. A TS monorepo's tools must come from its own files, so agents run its commands.
test("TS monorepo: package manager, runtime, workspace, tools, scripts and CI come from config", () => {
  const dir = repoWith({
    "package.json": JSON.stringify({
      packageManager: "pnpm@12.30.1",
      engines: { node: ">=24" },
      scripts: { lint: "biome ci .", test: "turbo run test" },
      devDependencies: { "@biomejs/biome": "2.6.11", typescript: "7.1.2" },
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "pnpm-workspace.yaml": "packages:\n  - 'packages/*'\n  - \"apps/web\"\n  - '!packages/skip'\n",
    "packages/a/package.json": JSON.stringify({ scripts: { test: "node --test 'src/**/*.test.ts'" } }),
    "packages/notapkg/readme.md": "x",
    "apps/web/package.json": "{}",
    "turbo.json": "{}",
    ".nvmrc": "26\n",
    "biome.json": '{ "formatter": { "enabled": true } }',
    "tsconfig.json": '{ "extends": "./tsconfig.base.json" }',
    "tsconfig.base.json": '{ "compilerOptions": { "strict": true, "noUncheckedIndexedAccess": true } }',
    ".github/workflows/check.yml":
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v7\n      - uses: ./.github/actions/setup\n",
    ".github/actions/setup/action.yml": "runs: {}\n",
    ".github/dependabot.yml": "version: 2\n",
    "AGENTS.md": "# rules\n",
    LICENSE: "MIT License\n\nCopyright\n",
  });
  const p = profile(dir);
  assert.ok(has(p, "package-manager", "pnpm@12.30.1", "package.json"));
  assert.ok(has(p, "package-manager", "pnpm", "pnpm-lock.yaml"));
  assert.ok(has(p, "runtime", "node 26", ".nvmrc"));
  assert.ok(has(p, "runtime", "node >=24", "package.json"));
  assert.ok(has(p, "workspace", "turborepo", "turbo.json"));
  assert.deepEqual(p.workspacePackages, ["apps/web", "packages/a"]);
  assert.ok(has(p, "lint", "biome", "biome.json"));
  assert.ok(has(p, "format", "biome", "biome.json"));
  assert.equal(has(p, "script", "lint")?.detail, "biome ci .");
  assert.match(
    has(p, "typecheck", "tsc")?.detail ?? "",
    /strict=true, noUncheckedIndexedAccess=true; extends tsconfig.base.json/,
  );
  assert.equal(has(p, "ci", "github-actions")?.detail, "uses ./.github/actions/setup, actions/checkout@v7");
  assert.ok(has(p, "dependency-updates", "dependabot"));
  assert.ok(has(p, "agent-docs", "AGENTS.md"));
  assert.ok(has(p, "license", "MIT License", "LICENSE"));
  assert.deepEqual(p.gaps, ["test"]);
});

// Why: workspace packages carry their own tools; profiling a package must find them there.
test("a workspace package is profiled on its own and finds node:test from its script", () => {
  const dir = repoWith({
    "packages/a/package.json": JSON.stringify({ scripts: { test: "node --test 'src/**/*.test.ts'" } }),
  });
  const p = profile(join(dir, "packages/a"));
  assert.equal(has(p, "test", "node:test")?.detail, "scripts.test");
});

// Why: Python repos keep config in pyproject tables; detection must work without a TOML library.
test("Python repo: ruff, black, mypy, pytest and requires-python from pyproject.toml", () => {
  const dir = repoWith({
    "pyproject.toml": [
      "[project]",
      'requires-python = ">=3.13"',
      "[tool.ruff]",
      "line-length = 100",
      "[tool.ruff.format]",
      "[tool.black]",
      "[tool.mypy]",
      "strict = true",
      "[tool.pytest.ini_options]",
      "",
    ].join("\n"),
    "uv.lock": "",
  });
  const p = profile(dir);
  for (const [category, value] of [
    ["language", "python"],
    ["package-manager", "uv"],
    ["runtime", "python >=3.13"],
    ["lint", "ruff"],
    ["format", "black"],
    ["format", "ruff format"],
    ["typecheck", "mypy"],
    ["test", "pytest"],
  ] as const) {
    assert.ok(has(p, category, value), `${category} ${value}`);
  }
  assert.ok(!p.gaps.includes("lint"));
});

// Why: gaps are how the factory knows where its defaults apply (EN-21); an empty repo must report them all.
test("empty folder: every core category is a gap and nothing is invented", () => {
  const p = profile(repoWith({}));
  assert.deepEqual(p.findings, []);
  assert.deepEqual(p.gaps, [
    "language",
    "package-manager",
    "runtime",
    "lint",
    "format",
    "typecheck",
    "test",
    "ci",
    "agent-docs",
    "license",
  ]);
});

// Why: tsconfig is JSONC in practice; comments and trailing commas must not hide the settings.
test("tsconfig with comments, trailing commas and a package extends", () => {
  const dir = repoWith({
    "tsconfig.json": `{
      // base from a package
      "extends": "@tsconfig/strictest/tsconfig.json",
      "compilerOptions": { /* inline */ "strict": true, "target": "es2024", },
    }`,
  });
  const detail = has(profile(dir), "typecheck", "tsc")?.detail ?? "";
  assert.match(detail, /strict=true, target=es2024/);
  assert.match(detail, /extends packages not read: @tsconfig\/strictest\/tsconfig.json/);
});

// Why: a repo is untrusted input; a symlink must not make the tool read files outside the root.
test("a symlink that points outside the repo is ignored", () => {
  const outside = repoWith({ ".nvmrc": "99\n" });
  const dir = repoWith({});
  symlinkSync(join(outside, ".nvmrc"), join(dir, ".nvmrc"));
  const p = profile(dir);
  assert.equal(has(p, "runtime", "node 99"), undefined);
  assert.ok(!JSON.stringify(p).includes(outside));
});

// Why: the profile is evidence; the same files must give byte-identical output, and md must render it.
test("output is deterministic, and --format md renders the table and gaps", () => {
  const dir = repoWith({ "package.json": '{"scripts":{"b":"x","a":"y"}}', ".editorconfig": "root = true\n" });
  assert.equal(run([dir]).stdout, run([dir]).stdout);
  const md = run([dir, "--format", "md"]);
  assert.equal(md.status, 0);
  assert.match(md.stdout, /\| script \| a \| `package.json` \| y \|/);
  assert.match(md.stdout, /\*\*Gaps \(no config found\):\*\* package-manager, runtime, lint, typecheck/);
});

// Why: callers need a clear failure, not a profile of the wrong folder.
test("a missing folder or bad option fails with exit 2", () => {
  assert.equal(run(["/nonexistent/repo-profile-test"]).status, 2);
  assert.equal(run([".", "--format", "yaml"]).status, 2);
  assert.match(run(["--help"]).stdout, /Usage: repo-profile/);
});
