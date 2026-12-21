// Extracts a repo's convention profile from its config files. Deterministic: the same
// files give the same profile. Every finding names the file it came from; nothing is guessed.

import type { Repo } from "./repo.ts";
import { isRecord, makeTargets, parseJsonc, tomlString, tomlTables, workflowUses, yamlList } from "./text.ts";

export const CATEGORIES = [
  "language",
  "package-manager",
  "runtime",
  "workspace",
  "script",
  "lint",
  "format",
  "typecheck",
  "test",
  "build",
  "ci",
  "dependency-updates",
  "git-hooks",
  "commits-and-releases",
  "agent-docs",
  "license",
  "vcs",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categories reported as gaps when nothing is found: the caller decides which default applies. */
export const CORE: readonly Category[] = [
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
];

export interface Finding {
  category: Category;
  value: string;
  source: string;
  detail?: string;
}

export interface Profile {
  schema: 1;
  findings: Finding[];
  gaps: Category[];
  /** Workspace package folders, relative to the root; profile each one too. */
  workspacePackages: string[];
  /** Patterns the tool could not expand (only `dir`, `dir/*` and `dir/**` are expanded). */
  unexpandedPatterns: string[];
}

type Add = (category: Category, value: string, source: string, detail?: string) => void;

export function extractProfile(repo: Repo): Profile {
  const findings: Finding[] = [];
  const add: Add = (category, value, source, detail) => {
    findings.push(detail === undefined ? { category, value, source } : { category, value, source, detail });
  };
  const anyFile = (paths: readonly string[]): string | undefined => paths.find((p) => repo.isFile(p));

  const pkg = readJson(repo, "package.json");
  const pyproject = repo.read("pyproject.toml");
  const pyTables = pyproject === null ? new Set<string>() : tomlTables(pyproject);
  const cargo = repo.read("Cargo.toml");

  detectLanguages(repo, pkg, add);
  detectPackageManagers(repo, pkg, add);
  detectRuntimes(repo, pkg, pyproject, add);
  const ws = detectWorkspaces(repo, pkg, cargo, add);
  detectScripts(repo, pkg, add);
  detectTools(repo, pkg, pyTables, anyFile, add);
  detectTypeScript(repo, add);
  detectCi(repo, anyFile, add);
  detectHooksAndReleases(repo, pkg, anyFile, add);
  detectAgentDocs(repo, add);
  detectLicenseAndVcs(repo, pkg, add);

  const unique = dedupe(findings);
  const found = new Set(unique.map((f) => f.category));
  return {
    schema: 1,
    findings: unique,
    gaps: CORE.filter((c) => !found.has(c)),
    workspacePackages: ws.packages,
    unexpandedPatterns: ws.unexpanded,
  };
}

function readJson(repo: Repo, path: string): Record<string, unknown> | null {
  const text = repo.read(path);
  if (text === null) return null;
  const value = parseJsonc(text);
  return isRecord(value) ? value : null;
}

function deps(pkg: Record<string, unknown> | null): Map<string, string> {
  const out = new Map<string, string>();
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    const block = pkg?.[field];
    if (isRecord(block)) for (const name of Object.keys(block)) out.set(name, `package.json ${field}`);
  }
  return out;
}

function detectLanguages(repo: Repo, pkg: Record<string, unknown> | null, add: Add): void {
  if (repo.isFile("tsconfig.json")) add("language", "typescript", "tsconfig.json");
  else if (deps(pkg).has("typescript")) add("language", "typescript", "package.json");
  if (pkg !== null) add("language", "javascript", "package.json");
  for (const [file, lang] of [
    ["pyproject.toml", "python"],
    ["setup.py", "python"],
    ["requirements.txt", "python"],
    ["Cargo.toml", "rust"],
    ["go.mod", "go"],
    ["Gemfile", "ruby"],
    ["pom.xml", "java"],
    ["build.gradle", "jvm (gradle)"],
    ["build.gradle.kts", "jvm (gradle)"],
    ["Package.swift", "swift"],
    ["deno.json", "typescript (deno)"],
    ["deno.jsonc", "typescript (deno)"],
  ] as const) {
    if (repo.isFile(file)) add("language", lang, file);
  }
}

function detectPackageManagers(repo: Repo, pkg: Record<string, unknown> | null, add: Add): void {
  const declared = pkg?.packageManager;
  if (typeof declared === "string") add("package-manager", declared, "package.json", "packageManager field");
  for (const [file, pm] of [
    ["pnpm-lock.yaml", "pnpm"],
    ["package-lock.json", "npm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
    ["uv.lock", "uv"],
    ["poetry.lock", "poetry"],
    ["Pipfile.lock", "pipenv"],
    ["pdm.lock", "pdm"],
    ["Cargo.lock", "cargo"],
    ["go.sum", "go modules"],
    ["Gemfile.lock", "bundler"],
  ] as const) {
    if (repo.isFile(file)) add("package-manager", pm, file, "lockfile");
  }
}

function detectRuntimes(repo: Repo, pkg: Record<string, unknown> | null, pyproject: string | null, add: Add): void {
  for (const file of [".nvmrc", ".node-version"]) {
    const v = repo.read(file)?.trim();
    if (v) add("runtime", `node ${v}`, file);
  }
  const engines = pkg?.engines;
  if (isRecord(engines)) {
    for (const [name, range] of Object.entries(engines)) {
      if (typeof range === "string") add("runtime", `${name} ${range}`, "package.json", "engines");
    }
  }
  const py = repo.read(".python-version")?.trim();
  if (py) add("runtime", `python ${py}`, ".python-version");
  const requires = pyproject === null ? null : tomlString(pyproject, "requires-python");
  if (requires) add("runtime", `python ${requires}`, "pyproject.toml", "requires-python");
  for (const file of ["rust-toolchain.toml", "rust-toolchain"]) {
    const text = repo.read(file);
    if (text === null) continue;
    const channel = tomlString(text, "channel") ?? text.trim().split("\n")[0];
    if (channel) add("runtime", `rust ${channel}`, file);
  }
  const goMod = repo.read("go.mod");
  const goVersion = goMod === null ? null : /^go\s+(\S+)/m.exec(goMod)?.[1];
  if (goVersion) add("runtime", `go ${goVersion}`, "go.mod");
  const toolVersions = repo.read(".tool-versions");
  if (toolVersions !== null) {
    for (const line of toolVersions.split("\n")) {
      const t = line.replace(/#.*/, "").trim();
      if (t) add("runtime", t, ".tool-versions");
    }
  }
  for (const file of ["mise.toml", ".mise.toml"]) if (repo.isFile(file)) add("runtime", "mise", file);
}

function detectWorkspaces(
  repo: Repo,
  pkg: Record<string, unknown> | null,
  cargo: string | null,
  add: Add,
): { packages: string[]; unexpanded: string[] } {
  const patterns: string[] = [];
  const pnpmWs = repo.read("pnpm-workspace.yaml");
  if (pnpmWs !== null) {
    add("workspace", "pnpm workspace", "pnpm-workspace.yaml");
    patterns.push(...yamlList(pnpmWs, "packages"));
  }
  const npmWs = pkg?.workspaces;
  const npmPatterns = Array.isArray(npmWs) ? npmWs : isRecord(npmWs) ? npmWs.packages : undefined;
  if (Array.isArray(npmPatterns)) {
    add("workspace", "package.json workspaces", "package.json");
    for (const p of npmPatterns) if (typeof p === "string") patterns.push(p);
  }
  for (const [file, tool] of [
    ["turbo.json", "turborepo"],
    ["turbo.jsonc", "turborepo"],
    ["nx.json", "nx"],
    ["lerna.json", "lerna"],
    ["rush.json", "rush"],
    ["go.work", "go workspace"],
  ] as const) {
    if (repo.isFile(file)) add("workspace", tool, file);
  }
  if (cargo !== null && tomlTables(cargo).has("workspace")) {
    add("workspace", "cargo workspace", "Cargo.toml");
    patterns.push(...tomlArray(cargo, "members"));
  }

  const packages = new Set<string>();
  const unexpanded: string[] = [];
  for (const raw of patterns) {
    const p = raw.replace(/^\.\//, "").replace(/\/$/, "");
    if (p.startsWith("!")) continue;
    const star = /^([^*?[{]+)\/\*\*?$/.exec(p);
    if (star?.[1]) {
      for (const name of repo.list(star[1])) {
        const dir = `${star[1]}/${name}`;
        if (isPackageDir(repo, dir)) packages.add(dir);
      }
    } else if (!/[*?[{]/.test(p)) {
      if (isPackageDir(repo, p)) packages.add(p);
    } else {
      unexpanded.push(raw);
    }
  }
  return { packages: [...packages].sort(), unexpanded: unexpanded.sort() };
}

function tomlArray(text: string, key: string): string[] {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*\\[([^\\]]*)\\]`, "m").exec(text);
  if (!m?.[1]) return [];
  return [...m[1].matchAll(/["']([^"']+)["']/g)].flatMap((x) => (x[1] ? [x[1]] : []));
}

function isPackageDir(repo: Repo, dir: string): boolean {
  return ["package.json", "Cargo.toml", "pyproject.toml", "go.mod"].some((f) => repo.isFile(`${dir}/${f}`));
}

function detectScripts(repo: Repo, pkg: Record<string, unknown> | null, add: Add): void {
  const scripts = pkg?.scripts;
  if (isRecord(scripts)) {
    for (const [name, cmd] of Object.entries(scripts)) {
      if (typeof cmd === "string") add("script", name, "package.json", cmd);
    }
  }
  for (const file of ["Makefile", "makefile", "GNUmakefile"]) {
    const text = repo.read(file);
    if (text !== null) for (const t of makeTargets(text)) add("script", t, file, "make target");
  }
  for (const file of ["justfile", "Justfile", ".justfile"]) if (repo.isFile(file)) add("script", "just recipes", file);
  for (const file of ["Taskfile.yml", "Taskfile.yaml"]) if (repo.isFile(file)) add("script", "task targets", file);
}

const ext = (base: string, exts: readonly string[]): string[] => exts.map((e) => `${base}${e}`);
const JS_EXTS = [".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"] as const;

function detectTools(
  repo: Repo,
  pkg: Record<string, unknown> | null,
  py: Set<string>,
  anyFile: (paths: readonly string[]) => string | undefined,
  add: Add,
): void {
  const d = deps(pkg);
  const hasTable = (prefix: string): boolean => [...py].some((t) => t === prefix || t.startsWith(`${prefix}.`));

  // Biome both lints and formats unless a part is switched off.
  const biomeFile = anyFile(["biome.json", "biome.jsonc"]);
  if (biomeFile !== undefined) {
    const cfg = readJson(repo, biomeFile);
    const off = (part: string): boolean => {
      const block = cfg?.[part];
      return isRecord(block) && block.enabled === false;
    };
    if (!off("linter")) add("lint", "biome", biomeFile);
    if (!off("formatter")) add("format", "biome", biomeFile);
  }

  const eslint =
    anyFile(ext("eslint.config", JS_EXTS)) ??
    anyFile(ext(".eslintrc", ["", ".js", ".cjs", ".json", ".yml", ".yaml"])) ??
    (pkg?.eslintConfig !== undefined ? "package.json" : undefined);
  if (eslint !== undefined) add("lint", "eslint", eslint);
  const oxlint = anyFile([".oxlintrc.json", "oxlint.json"]);
  if (oxlint !== undefined) add("lint", "oxlint", oxlint);
  const ruff = anyFile(["ruff.toml", ".ruff.toml"]) ?? (hasTable("tool.ruff") ? "pyproject.toml" : undefined);
  if (ruff !== undefined) add("lint", "ruff", ruff);
  if (repo.isFile(".flake8")) add("lint", "flake8", ".flake8");
  if (hasTable("tool.pylint")) add("lint", "pylint", "pyproject.toml");
  const clippy = anyFile(["clippy.toml", ".clippy.toml"]);
  if (clippy !== undefined) add("lint", "clippy", clippy);
  const golangci = anyFile([".golangci.yml", ".golangci.yaml", ".golangci.toml", ".golangci.json"]);
  if (golangci !== undefined) add("lint", "golangci-lint", golangci);
  const stylelint =
    anyFile(ext(".stylelintrc", ["", ".json", ".yml", ".yaml", ".js", ".cjs", ".mjs"])) ??
    anyFile(ext("stylelint.config", JS_EXTS));
  if (stylelint !== undefined) add("lint", "stylelint", stylelint);
  for (const [dep, tool] of [
    ["eslint", "eslint"],
    ["@biomejs/biome", "biome"],
    ["oxlint", "oxlint"],
  ] as const) {
    const src = d.get(dep);
    if (src !== undefined) add("lint", tool, "package.json", src);
  }

  const prettier =
    anyFile(ext(".prettierrc", ["", ".json", ".yml", ".yaml", ".json5", ".js", ".cjs", ".mjs", ".toml"])) ??
    anyFile(ext("prettier.config", JS_EXTS)) ??
    (pkg?.prettier !== undefined ? "package.json" : undefined);
  if (prettier !== undefined) add("format", "prettier", prettier);
  if (d.has("prettier")) add("format", "prettier", "package.json", d.get("prettier"));
  const dprint = anyFile(["dprint.json", ".dprint.json", "dprint.jsonc", ".dprint.jsonc"]);
  if (dprint !== undefined) add("format", "dprint", dprint);
  if (hasTable("tool.black")) add("format", "black", "pyproject.toml");
  if (hasTable("tool.ruff.format")) add("format", "ruff format", "pyproject.toml");
  const rustfmt = anyFile(["rustfmt.toml", ".rustfmt.toml"]);
  if (rustfmt !== undefined) add("format", "rustfmt", rustfmt);
  if (repo.isFile(".editorconfig")) add("format", "editorconfig", ".editorconfig");

  if (anyFile(["mypy.ini", ".mypy.ini"]) !== undefined || hasTable("tool.mypy")) {
    add("typecheck", "mypy", anyFile(["mypy.ini", ".mypy.ini"]) ?? "pyproject.toml");
  }
  if (repo.isFile("pyrightconfig.json") || hasTable("tool.pyright")) {
    add("typecheck", "pyright", repo.isFile("pyrightconfig.json") ? "pyrightconfig.json" : "pyproject.toml");
  }

  for (const [base, tool] of [
    ["vitest.config", "vitest"],
    ["vitest.workspace", "vitest"],
    ["jest.config", "jest"],
    ["playwright.config", "playwright"],
    ["cypress.config", "cypress"],
  ] as const) {
    const f = anyFile(ext(base, JS_EXTS));
    if (f !== undefined) add("test", tool, f);
  }
  if (pkg?.jest !== undefined) add("test", "jest", "package.json", "jest field");
  for (const [dep, tool] of [
    ["vitest", "vitest"],
    ["jest", "jest"],
    ["mocha", "mocha"],
    ["ava", "ava"],
    ["@playwright/test", "playwright"],
    ["cypress", "cypress"],
  ] as const) {
    const src = d.get(dep);
    if (src !== undefined) add("test", tool, "package.json", src);
  }
  const scripts = pkg?.scripts;
  if (isRecord(scripts)) {
    for (const [name, cmd] of Object.entries(scripts)) {
      if (typeof cmd === "string" && /\b(node|tsx|bun)\s+(--[\w-]+\s+)*--test\b/.test(cmd)) {
        add("test", "node:test", "package.json", `scripts.${name}`);
      }
      if (typeof cmd === "string" && /\bbun test\b/.test(cmd))
        add("test", "bun test", "package.json", `scripts.${name}`);
    }
  }
  const pytest = anyFile(["pytest.ini", "conftest.py"]) ?? (hasTable("tool.pytest") ? "pyproject.toml" : undefined);
  if (pytest !== undefined) add("test", "pytest", pytest);

  for (const [base, tool] of [
    ["vite.config", "vite"],
    ["tsup.config", "tsup"],
    ["tsdown.config", "tsdown"],
    ["rollup.config", "rollup"],
    ["webpack.config", "webpack"],
    ["rspack.config", "rspack"],
    ["next.config", "next"],
    ["astro.config", "astro"],
  ] as const) {
    const f = anyFile(ext(base, JS_EXTS));
    if (f !== undefined) add("build", tool, f);
  }
  if (repo.isFile("Dockerfile")) add("build", "docker", "Dockerfile");
}

const TS_FLAGS = [
  "strict",
  "noImplicitAny",
  "strictNullChecks",
  "noUncheckedIndexedAccess",
  "exactOptionalPropertyTypes",
  "verbatimModuleSyntax",
  "erasableSyntaxOnly",
  "noEmit",
  "module",
  "moduleResolution",
  "target",
] as const;

/** tsc settings, following `extends` through local files inside the repo. */
function detectTypeScript(repo: Repo, add: Add): void {
  if (!repo.isFile("tsconfig.json")) return;
  const chain: string[] = [];
  const options = new Map<string, unknown>();
  const external: string[] = [];
  let file: string | null = "tsconfig.json";
  while (file !== null && !chain.includes(file) && chain.length < 10) {
    chain.push(file);
    const cfg = readJson(repo, file);
    const opts = cfg?.compilerOptions;
    if (isRecord(opts)) for (const [k, v] of Object.entries(opts)) if (!options.has(k)) options.set(k, v);
    const extendsField = cfg?.extends;
    const parents =
      typeof extendsField === "string"
        ? [extendsField]
        : Array.isArray(extendsField)
          ? extendsField.filter((e): e is string => typeof e === "string")
          : [];
    file = null;
    for (const parent of parents.reverse()) {
      if (parent.startsWith(".")) {
        const resolved = normalize(dirOf(chain[chain.length - 1] ?? ""), parent);
        if (resolved !== null && file === null) file = resolved.endsWith(".json") ? resolved : `${resolved}.json`;
      } else {
        external.push(parent);
      }
    }
  }
  const flags = TS_FLAGS.filter((f) => options.has(f)).map((f) => `${f}=${String(options.get(f))}`);
  let detail = flags.join(", ") || "no checked options set";
  if (chain.length > 1) detail += `; extends ${chain.slice(1).join(" -> ")}`;
  if (external.length > 0) detail += `; extends packages not read: ${external.join(", ")}`;
  add("typecheck", "tsc", "tsconfig.json", detail);
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

/** Joins a relative path onto a dir; null if it climbs above the repo root. */
function normalize(dir: string, rel: string): string | null {
  const parts = dir === "" ? [] : dir.split("/");
  for (const seg of rel.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join("/");
}

function detectCi(repo: Repo, anyFile: (paths: readonly string[]) => string | undefined, add: Add): void {
  for (const name of repo.list(".github/workflows")) {
    if (!/\.ya?ml$/.test(name)) continue;
    const path = `.github/workflows/${name}`;
    const text = repo.read(path);
    if (text === null) continue;
    const uses = workflowUses(text);
    add("ci", "github-actions", path, uses.length > 0 ? `uses ${uses.join(", ")}` : "no actions used");
  }
  for (const name of repo.list(".github/actions")) {
    const path = anyFile([`.github/actions/${name}/action.yml`, `.github/actions/${name}/action.yaml`]);
    if (path !== undefined) add("ci", "github-actions composite action", path);
  }
  for (const [file, ci] of [
    [".gitlab-ci.yml", "gitlab-ci"],
    [".circleci/config.yml", "circleci"],
    ["azure-pipelines.yml", "azure-pipelines"],
    ["Jenkinsfile", "jenkins"],
    ["bitbucket-pipelines.yml", "bitbucket-pipelines"],
    [".buildkite/pipeline.yml", "buildkite"],
  ] as const) {
    if (repo.isFile(file)) add("ci", ci, file);
  }
  const dependabot = anyFile([".github/dependabot.yml", ".github/dependabot.yaml"]);
  if (dependabot !== undefined) add("dependency-updates", "dependabot", dependabot);
  const renovate = anyFile([
    "renovate.json",
    "renovate.json5",
    ".renovaterc",
    ".renovaterc.json",
    ".github/renovate.json",
  ]);
  if (renovate !== undefined) add("dependency-updates", "renovate", renovate);
}

function detectHooksAndReleases(
  repo: Repo,
  pkg: Record<string, unknown> | null,
  anyFile: (paths: readonly string[]) => string | undefined,
  add: Add,
): void {
  if (repo.isDir(".husky")) add("git-hooks", "husky", ".husky");
  const lefthook = anyFile(["lefthook.yml", ".lefthook.yml", "lefthook.yaml", "lefthook.json"]);
  if (lefthook !== undefined) add("git-hooks", "lefthook", lefthook);
  if (repo.isFile(".pre-commit-config.yaml")) add("git-hooks", "pre-commit", ".pre-commit-config.yaml");
  if (pkg?.["simple-git-hooks"] !== undefined) add("git-hooks", "simple-git-hooks", "package.json");
  const lintStaged =
    anyFile(ext(".lintstagedrc", ["", ".json", ".yml", ".yaml", ".js", ".cjs", ".mjs"])) ??
    (pkg?.["lint-staged"] !== undefined ? "package.json" : undefined);
  if (lintStaged !== undefined) add("git-hooks", "lint-staged", lintStaged);

  const commitlint =
    anyFile(ext("commitlint.config", JS_EXTS)) ??
    anyFile(ext(".commitlintrc", ["", ".json", ".yml", ".yaml", ".js", ".cjs"]));
  if (commitlint !== undefined) add("commits-and-releases", "commitlint", commitlint);
  if (repo.isDir(".changeset")) add("commits-and-releases", "changesets", ".changeset");
  const releasePlease = anyFile(["release-please-config.json", ".release-please-manifest.json"]);
  if (releasePlease !== undefined) add("commits-and-releases", "release-please", releasePlease);
  const semrel = anyFile(ext(".releaserc", ["", ".json", ".yml", ".yaml", ".js", ".cjs"]));
  if (semrel !== undefined) add("commits-and-releases", "semantic-release", semrel);
}

function detectAgentDocs(repo: Repo, add: Add): void {
  for (const file of [
    "AGENTS.md",
    "CLAUDE.md",
    ".claude/CLAUDE.md",
    "GEMINI.md",
    ".cursorrules",
    ".github/copilot-instructions.md",
    "CONTRIBUTING.md",
    ".github/CONTRIBUTING.md",
    "docs/CONTRIBUTING.md",
  ]) {
    if (repo.isFile(file)) add("agent-docs", file, file);
  }
  for (const dir of [".cursor/rules", ".claude/skills", ".agents/skills", ".claude/commands"]) {
    if (repo.isDir(dir)) add("agent-docs", dir, dir, `${repo.list(dir).length} entries`);
  }
  if (repo.isFile(".claude/settings.json")) add("agent-docs", ".claude/settings.json", ".claude/settings.json");
}

function detectLicenseAndVcs(repo: Repo, pkg: Record<string, unknown> | null, add: Add): void {
  for (const name of repo.list("")) {
    if (/^(LICEN[CS]E|COPYING)(\.|$)/i.test(name) && repo.isFile(name)) {
      const first = repo
        .read(name)
        ?.split("\n")
        .find((l) => l.trim() !== "")
        ?.trim();
      add("license", first ?? name, name, "first line");
    }
  }
  const lic = pkg?.license;
  if (typeof lic === "string") add("license", lic, "package.json", "license field");

  const gitConfig = repo.read(".git/config");
  if (gitConfig !== null) {
    const format = /^\s*objectformat\s*=\s*(\S+)/im.exec(gitConfig)?.[1] ?? "sha1";
    add("vcs", `git (${format.toLowerCase()} objects)`, ".git/config");
  } else if (repo.isFile(".git")) {
    add("vcs", "git (worktree or submodule)", ".git");
  }
  if (repo.isFile(".gitattributes")) add("vcs", "gitattributes", ".gitattributes");
}

/** Code-unit order, so output does not depend on the machine's locale. */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const order = new Map<Category, number>(CATEGORIES.map((c, i) => [c, i]));
  return findings
    .filter((f) => {
      const key = `${f.category}\0${f.value}\0${f.source}\0${f.detail ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        (order.get(a.category) ?? 0) - (order.get(b.category) ?? 0) ||
        cmp(a.source, b.source) ||
        cmp(a.value, b.value) ||
        cmp(a.detail ?? "", b.detail ?? ""),
    );
}
