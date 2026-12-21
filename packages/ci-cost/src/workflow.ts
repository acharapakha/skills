// Reads GitHub Actions workflow files into a typed model. Reads files only; nothing is run.

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseDocument } from "yaml";
import { InputError } from "./errors.ts";
import { type Combo, expandStaticMatrix } from "./matrix.ts";

export type Matrix =
  | { readonly kind: "none" }
  | { readonly kind: "static"; readonly combos: readonly Combo[] }
  | { readonly kind: "dynamic"; readonly expression: string };

export type JobKind =
  | { readonly kind: "run"; readonly runsOn: unknown }
  | { readonly kind: "call"; readonly path: string }
  | { readonly kind: "remote"; readonly ref: string };

export interface Job {
  readonly id: string;
  readonly name: string | undefined;
  readonly needs: readonly string[];
  readonly condition: string | undefined;
  readonly matrix: Matrix;
  readonly body: JobKind;
}

export interface Trigger {
  readonly event: string;
  /** Filters as written, e.g. "branches: main" or "cron: 0 3 * * 1". */
  readonly filters: readonly string[];
}

export interface Workflow {
  /** Path relative to the repo root, with forward slashes. */
  readonly file: string;
  readonly triggers: readonly Trigger[];
  readonly jobs: readonly Job[];
}

const WORKFLOW_DIR = ".github/workflows";

/** Every workflow file under .github/workflows, sorted by path. */
export function listWorkflowFiles(root: string): string[] {
  const dir = join(root, WORKFLOW_DIR);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new InputError(`no ${WORKFLOW_DIR} folder in ${root}`);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .sort()
    .map((f) => `${WORKFLOW_DIR}/${f}`);
}

/** Reads one workflow by its repo-relative path. The path must stay inside the repo. */
export function readWorkflow(root: string, file: string): Workflow {
  const full = join(root, file);
  if (!existsSync(full)) throw new InputError(`${file}: file not found`);
  const real = realpathSync(full);
  const rel = relative(realpathSync(root), real);
  if (rel.startsWith("..") || rel.startsWith(sep)) throw new InputError(`${file}: resolves outside the repo`);
  const doc = parseDocument(readFileSync(real, "utf8"));
  const [error] = doc.errors;
  if (error !== undefined) throw new InputError(`${file}: YAML error: ${error.message}`);
  const data: unknown = doc.toJS();
  if (!isRecord(data)) throw new InputError(`${file}: not a mapping at the top level`);
  return { file, triggers: readTriggers(file, data.on), jobs: readJobs(file, data.jobs) };
}

function readTriggers(file: string, on: unknown): Trigger[] {
  if (typeof on === "string") return [{ event: on, filters: [] }];
  if (Array.isArray(on)) return on.map((e) => ({ event: String(e), filters: [] }));
  if (!isRecord(on)) throw new InputError(`${file}: "on" is missing or not a string, list or mapping`);
  return Object.entries(on).map(([event, config]) => ({ event, filters: describeFilters(config) }));
}

function describeFilters(config: unknown): string[] {
  if (Array.isArray(config)) {
    // schedule: a list of { cron }
    return config.filter(isRecord).map((c) => `cron: ${String(c.cron)}`);
  }
  if (!isRecord(config)) return [];
  return Object.entries(config)
    .filter(([key]) => key !== "inputs" && key !== "outputs" && key !== "secrets")
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.map(String).join(", ") : String(value)}`);
}

function readJobs(file: string, jobs: unknown): Job[] {
  if (!isRecord(jobs)) throw new InputError(`${file}: "jobs" is missing or not a mapping`);
  return Object.entries(jobs).map(([id, raw]) => {
    if (!isRecord(raw)) throw new InputError(`${file}: job "${id}" is not a mapping`);
    const where = `${file}: job "${id}"`;
    return {
      id,
      name: typeof raw.name === "string" ? raw.name : undefined,
      needs: readNeeds(where, raw.needs),
      condition: raw.if === undefined ? undefined : String(raw.if),
      matrix: readMatrix(where, raw.strategy),
      body: readBody(where, raw),
    };
  });
}

function readNeeds(where: string, needs: unknown): string[] {
  if (needs === undefined) return [];
  if (typeof needs === "string") return [needs];
  if (Array.isArray(needs) && needs.every((n) => typeof n === "string")) return needs;
  throw new InputError(`${where}: "needs" must be a string or a list of strings`);
}

function readBody(where: string, raw: Record<string, unknown>): JobKind {
  if (raw.uses === undefined) {
    if (raw["runs-on"] === undefined) throw new InputError(`${where}: has neither "runs-on" nor "uses"`);
    return { kind: "run", runsOn: raw["runs-on"] };
  }
  if (typeof raw.uses !== "string") throw new InputError(`${where}: "uses" is not a string`);
  if (raw.uses.startsWith("./")) return { kind: "call", path: raw.uses.slice(2) };
  return { kind: "remote", ref: raw.uses };
}

function readMatrix(where: string, strategy: unknown): Matrix {
  if (strategy === undefined) return { kind: "none" };
  if (!isRecord(strategy)) throw new InputError(`${where}: "strategy" is not a mapping`);
  const matrix = strategy.matrix;
  if (matrix === undefined) return { kind: "none" };
  if (typeof matrix === "string") return { kind: "dynamic", expression: matrix };
  if (!isRecord(matrix)) throw new InputError(`${where}: "strategy.matrix" is not a mapping or expression`);
  const expression = Object.values(matrix).find(isExpression);
  if (typeof expression === "string") return { kind: "dynamic", expression };
  return { kind: "static", combos: expandStaticMatrix(where, matrix) };
}

export function isExpression(value: unknown): boolean {
  return typeof value === "string" && value.includes("${{");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
