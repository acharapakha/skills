// Builds the test inventory of one folder: every JS/TS test file, every test in it with
// the comment that justifies it, the file's runner and environment, and the signals an
// audit needs. Reads files only, never runs them, and never follows symlinks.
// The scan is line-based: a test is a line that starts with test(...) or it(...).

import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

const MAX_BYTES = 1_000_000;
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "coverage", "out"]);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const IN_TESTS_DIR = /(?:^|\/)__tests__\/.*\.[cm]?[jt]sx?$/;
const PYTHON_TEST = /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/;

export interface Located {
  readonly line: number;
  readonly text: string;
}

/** A value and where it came from: `file:line`, a config file, or a runner default. */
export interface Setting {
  readonly value: string;
  readonly source: string;
}

export type JustificationStatus = "present" | "empty" | "missing";

export interface TestEntry {
  readonly line: number;
  /** The test's name, or null when it is not a string literal on that line. */
  readonly name: string | null;
  readonly justification: { readonly status: JustificationStatus; readonly text: string };
}

export interface FileReport {
  readonly path: string;
  readonly runner: Setting;
  readonly environment: Setting;
  readonly tests: readonly TestEntry[];
  readonly domSignals: readonly Located[];
  readonly internalMocks: readonly Located[];
  readonly spies: readonly Located[];
  readonly callAssertions: readonly Located[];
  readonly relativeImports: readonly Located[];
}

export interface Skipped {
  readonly path: string;
  readonly reason: string;
}

export interface Inventory {
  readonly files: readonly FileReport[];
  readonly skipped: readonly Skipped[];
  readonly summary: {
    readonly files: number;
    readonly tests: number;
    readonly justification: Readonly<Record<JustificationStatus, number>>;
  };
}

export function buildInventory(rootDir: string): Inventory {
  const candidates: string[] = [];
  walk(rootDir, "", candidates);
  candidates.sort();
  const files: FileReport[] = [];
  const skipped: Skipped[] = [];
  const configs = new ConfigFinder(rootDir);
  for (const path of candidates) {
    if (PYTHON_TEST.test(path)) {
      skipped.push({ path, reason: "Python tests are not scanned; inventory them by reading" });
      continue;
    }
    const full = join(rootDir, path);
    if (lstatSync(full).size > MAX_BYTES) {
      skipped.push({ path, reason: "over 1 MB" });
      continue;
    }
    files.push(scanFile(path, readFileSync(full, "utf8"), configs));
  }
  const justification: Record<JustificationStatus, number> = { present: 0, empty: 0, missing: 0 };
  for (const f of files) for (const t of f.tests) justification[t.justification.status]++;
  const tests = files.reduce((n, f) => n + f.tests.length, 0);
  return { files, skipped, summary: { files: files.length, tests, justification } };
}

function walk(root: string, rel: string, out: string[]): void {
  for (const name of readdirSync(join(root, rel)).sort()) {
    const path = rel === "" ? name : posix.join(rel, name);
    const st = lstatSync(join(root, path));
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      if (!name.startsWith(".") && !SKIP_DIRS.has(name)) walk(root, path, out);
    } else if (st.isFile() && (TEST_FILE.test(path) || IN_TESTS_DIR.test(path) || PYTHON_TEST.test(path))) {
      out.push(path);
    }
  }
}

// --- one file ---------------------------------------------------------------------------

const TEST_CALL =
  /^\s*(?:test|it)(?:\.(?:only|skip|todo|concurrent|fails|sequential|(?:skipIf|runIf|each)\(.*?\)|each`[^`]*`))*\s*\(\s*(?:(['"`])((?:\\.|(?!\1).)*)\1)?/;
const RUNNER_IMPORT = /\bfrom\s+['"](node:test|vitest|@jest\/globals|bun:test)['"]/;
// Only in a comment line, so a fixture string that mentions a pragma does not count.
const PRAGMA = /^\s*(?:\/\*+|\*|\/\/).*@(?:vitest|jest)-environment\s+([^\s*]+)/;
const DOM =
  /\b(?:document|window|navigator)\.|@testing-library\/|\bscreen\.|\bfireEvent\b|\buserEvent\b|\bHTMLElement\b|\brender\(/;
const INTERNAL_MOCK = /\b(?:(?:vi|jest)\.(?:mock|doMock|unstable_mockModule)|mock\.module)\(\s*['"`](\.{1,2}\/[^'"`]+)/;
const SPY = /\b(?:(?:vi|jest)\.spyOn|mock\.method)\(\s*([\w.$]+)/;
const CALL_ASSERTION =
  /\.(?:toHaveBeenCalled\w*|toBeCalled\w*|toHaveBeenNthCalledWith|toHaveBeenLastCalledWith|calledWith\w*|callCount\b)|\.mock\.calls\b/;
const RELATIVE_IMPORT = /(?:\bfrom\s+|^\s*import\s+|\bimport\(\s*|\brequire\(\s*)['"](\.{1,2}\/[^'"]+)['"]/;

const RUNNER_NAMES: Readonly<Record<string, string>> = {
  "node:test": "node:test",
  vitest: "vitest",
  "@jest/globals": "jest",
  "bun:test": "bun",
};

export function scanFile(path: string, text: string, configs: ConfigFinder): FileReport {
  const lines = text.split(/\r?\n/);
  const tests: TestEntry[] = [];
  const domSignals: Located[] = [];
  const internalMocks: Located[] = [];
  const spies: Located[] = [];
  const callAssertions: Located[] = [];
  const relativeImports: Located[] = [];
  let runnerImport: Setting | null = null;
  let pragma: Setting | null = null;

  lines.forEach((line, i) => {
    const at = i + 1;
    const collect = (re: RegExp, into: Located[], group: number): void => {
      const m = re.exec(line);
      const hit = m?.[group];
      if (hit !== undefined) into.push({ line: at, text: hit });
    };
    const runner = RUNNER_IMPORT.exec(line)?.[1];
    if (runnerImport === null && runner !== undefined) {
      runnerImport = { value: RUNNER_NAMES[runner] ?? runner, source: `${path}:${at}` };
    }
    const env = PRAGMA.exec(line)?.[1];
    if (pragma === null && env !== undefined) pragma = { value: env, source: `${path}:${at}` };
    const call = TEST_CALL.exec(line);
    if (call !== null) tests.push({ line: at, name: call[2] ?? null, justification: justificationAbove(lines, i) });
    collect(DOM, domSignals, 0);
    collect(INTERNAL_MOCK, internalMocks, 1);
    collect(SPY, spies, 1);
    collect(CALL_ASSERTION, callAssertions, 0);
    collect(RELATIVE_IMPORT, relativeImports, 1);
  });

  const runner = runnerImport ?? configs.runnerFor(path);
  const environment = pragma ?? configs.environmentFor(path, runner.value);
  return { path, runner, environment, tests, domSignals, internalMocks, spies, callAssertions, relativeImports };
}

/** The comment directly above a test line: `//` lines or one block comment, with no blank line between. */
function justificationAbove(lines: readonly string[], index: number): TestEntry["justification"] {
  const parts: string[] = [];
  let j = index - 1;
  const at = (k: number): string => (lines[k] ?? "").trim();
  if (at(j).endsWith("*/")) {
    while (j >= 0) {
      const l = at(j);
      parts.unshift(l);
      j--;
      if (l.startsWith("/*")) break;
    }
  } else {
    while (j >= 0 && at(j).startsWith("//")) {
      parts.unshift(at(j));
      j--;
    }
  }
  if (parts.length === 0) return { status: "missing", text: "" };
  const text = parts
    .map((p) =>
      p
        .replace(/^\/\*+|\*+\/$/g, "")
        .replace(/^\/\/+|^\*+/, "")
        .trim(),
    )
    .filter((p) => p !== "")
    .join(" ");
  const body = text.replace(/^(?:why|justification)\s*:\s*/i, "").trim();
  return body === "" ? { status: "empty", text } : { status: "present", text };
}

// --- runner config ----------------------------------------------------------------------

const VITEST_CONFIGS = ["vitest.config", "vite.config"].flatMap((b) =>
  ["ts", "mts", "cts", "js", "mjs", "cjs"].map((e) => `${b}.${e}`),
);
const JEST_CONFIGS = ["ts", "mts", "cts", "js", "mjs", "cjs", "json"].map((e) => `jest.config.${e}`);
const ENV_KEY = /\b(?:testEnvironment|environment)['"]?\s*:\s*['"]([^'"]+)['"]/;
const PER_GLOB = /\benvironmentMatchGlobs\b|\bprojects\s*:|\bworkspace\s*:/;

interface RunnerConfig {
  readonly runner: "vitest" | "jest";
  readonly path: string;
  readonly text: string;
}

/** Finds the nearest vitest or jest config at or above a test file, inside the root. */
export class ConfigFinder {
  private readonly cache = new Map<string, RunnerConfig | null>();
  private readonly root: string;
  constructor(root: string) {
    this.root = root;
  }

  runnerFor(path: string): Setting {
    const config = this.nearest(posix.dirname(path));
    return config === null
      ? { value: "unknown", source: "no runner import and no vitest or jest config found" }
      : { value: config.runner, source: config.path };
  }

  environmentFor(path: string, runner: string): Setting {
    if (runner === "node:test") return { value: "node", source: "node:test default" };
    if (runner === "bun") return { value: "node", source: "bun:test default" };
    if (runner !== "vitest" && runner !== "jest") return { value: "unknown", source: "runner unknown" };
    const config = this.nearest(posix.dirname(path));
    if (config !== null && config.runner === runner) {
      if (PER_GLOB.test(config.text)) {
        return { value: "unresolved", source: `${config.path}: per-glob or per-project setup; read the config` };
      }
      const lines = config.text.split(/\r?\n/);
      const i = lines.findIndex((l) => ENV_KEY.test(l));
      const value = i >= 0 ? ENV_KEY.exec(lines[i] ?? "")?.[1] : undefined;
      if (value !== undefined) return { value, source: `${config.path}:${i + 1}` };
    }
    return { value: "node", source: `${runner} default` };
  }

  private nearest(dir: string): RunnerConfig | null {
    const cached = this.cache.get(dir);
    if (cached !== undefined) return cached;
    const found = this.configIn(dir) ?? (dir === "." ? null : this.nearest(posix.dirname(dir)));
    this.cache.set(dir, found);
    return found;
  }

  private configIn(dir: string): RunnerConfig | null {
    const rel = (name: string): string => (dir === "." ? name : `${dir}/${name}`);
    for (const name of VITEST_CONFIGS) {
      const text = this.read(rel(name));
      if (text !== null && (name.startsWith("vitest") || /\btest\s*:/.test(text))) {
        return { runner: "vitest", path: rel(name), text };
      }
    }
    for (const name of JEST_CONFIGS) {
      const text = this.read(rel(name));
      if (text !== null) return { runner: "jest", path: rel(name), text };
    }
    const pkg = this.read(rel("package.json"));
    if (pkg !== null && hasJestField(pkg)) return { runner: "jest", path: rel("package.json"), text: pkg };
    return null;
  }

  private read(path: string): string | null {
    const full = join(this.root, path);
    try {
      const st = lstatSync(full);
      if (!st.isFile() || st.size > MAX_BYTES) return null;
      return readFileSync(full, "utf8");
    } catch {
      return null;
    }
  }
}

function hasJestField(pkgText: string): boolean {
  try {
    const parsed: unknown = JSON.parse(pkgText);
    return typeof parsed === "object" && parsed !== null && "jest" in parsed;
  } catch {
    return false;
  }
}
