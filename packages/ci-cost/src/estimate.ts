// Expands workflows into billed job instances and estimates, per trigger, the job count,
// the critical path in stages and the billed runner minutes.

import { InputError } from "./errors.ts";
import type { HistoryJob } from "./history.ts";
import type { Combo } from "./matrix.ts";
import { isExpression, type Job, readWorkflow, type Workflow } from "./workflow.ts";

export type Runner = "linux" | "linux-slim" | "linux-arm64" | "windows" | "macos" | "self-hosted" | "unknown";

/**
 * USD per minute for standard GitHub-hosted runners. Source: GitHub Docs, "Actions runner
 * pricing" (checked 2026-12-21). Self-hosted runners are not billed per minute; unknown
 * labels (larger runners, runner groups, expressions) are left out of the cost.
 */
export const RATES = {
  source: "https://docs.github.com/en/billing/reference/actions-runner-pricing",
  checked: "2026-12-21",
  usdPerMinute: {
    "linux-slim": 0.002,
    linux: 0.006,
    "linux-arm64": 0.005,
    windows: 0.01,
    macos: 0.062,
    "self-hosted": 0,
  },
  rounding: "each job's minutes are rounded up to the whole minute",
  publicRepos: "standard GitHub-hosted runners are free in public repositories",
} as const;

export interface Options {
  /** Sizes for matrices that come from expressions, by job id. */
  readonly matrixSizes: ReadonlyMap<string, number>;
  readonly history: readonly HistoryJob[];
  /** Billed minutes per job instance when the history has no match. */
  readonly defaultMinutes: number;
}

export interface JobEstimate {
  readonly workflow: string;
  readonly job: string;
  readonly instances: number;
  readonly runners: Readonly<Partial<Record<Runner, number>>>;
  readonly minutesPerInstance: number;
  readonly minutesSource: string;
  readonly billedMinutes: number;
  readonly condition?: string;
}

export interface TriggerEstimate {
  readonly event: string;
  readonly workflows: readonly { readonly file: string; readonly filters: readonly string[] }[];
  readonly jobs: number;
  readonly criticalPathStages: number;
  readonly billedMinutes: Readonly<Partial<Record<Runner, number>>>;
  readonly totalBilledMinutes: number;
  readonly costUsd: number;
  /** False when a matrix size, runner or reusable workflow is unknown: the numbers are then a lower bound. */
  readonly complete: boolean;
  readonly unknowns: readonly string[];
  /** Jobs whose `if:` rules out this event (github.event_name), so they never run on it. */
  readonly skippedJobs: readonly string[];
  readonly jobDetails: readonly JobEstimate[];
}

export interface Report {
  readonly rates: typeof RATES;
  readonly defaultMinutes: number;
  readonly historyJobs: number;
  readonly warnings: readonly string[];
  readonly triggers: readonly TriggerEstimate[];
}

interface Unit {
  readonly workflow: string;
  readonly display: string;
  readonly pattern: RegExp;
  readonly runners: Map<Runner, number>;
  readonly condition: string | undefined;
}

interface Expansion {
  readonly units: Unit[];
  readonly stages: number;
  readonly unknowns: string[];
  readonly skipped: string[];
}

interface Context {
  readonly event: string;
  readonly display: string;
  readonly pattern: string;
  readonly multiplier: number;
  readonly stack: readonly string[];
  readonly condition: string | undefined;
}

export function estimate(root: string, files: readonly string[], options: Options): Report {
  const cache = new Map<string, Workflow>();
  const load = (file: string): Workflow => {
    const known = cache.get(file);
    if (known !== undefined) return known;
    const wf = readWorkflow(root, file);
    cache.set(file, wf);
    return wf;
  };
  const usedSizes = new Set<string>();
  const topLevel = files.map(load).filter((wf) => wf.triggers.some((t) => t.event !== "workflow_call"));
  const events = [...new Set(topLevel.flatMap((wf) => wf.triggers.map((t) => t.event)))]
    .filter((e) => e !== "workflow_call")
    .sort();
  const perEvent = events.map((event) => {
    const wfs = topLevel.filter((wf) => wf.triggers.some((t) => t.event === event));
    const start: Context = { event, display: "", pattern: "", multiplier: 1, stack: [], condition: undefined };
    return { event, wfs, parts: wfs.map((wf) => expand(wf, start, load, options, usedSizes)) };
  });
  for (const id of options.matrixSizes.keys()) {
    if (!usedSizes.has(id)) throw new InputError(`--matrix ${id}: no job with that id has a matrix from an expression`);
  }
  const warnings = [
    ...new Set(
      perEvent.flatMap((e) =>
        overlappingMatches(
          e.parts.flatMap((p) => p.units),
          options.history,
        ),
      ),
    ),
  ];

  const triggers = perEvent.map(({ event, wfs, parts }): TriggerEstimate => {
    const jobDetails = parts.flatMap((p) => p.units.map((u) => price(u, options)));
    const billed: Partial<Record<Runner, number>> = {};
    for (const j of jobDetails) {
      const instances = j.instances;
      for (const [runner, count] of Object.entries(j.runners) as [Runner, number][]) {
        billed[runner] = round((billed[runner] ?? 0) + (j.billedMinutes * count) / instances);
      }
    }
    const unknowns = parts.flatMap((p) => p.unknowns);
    const skippedJobs = parts.flatMap((p) => p.skipped);
    return {
      event,
      workflows: wfs.map((wf) => ({
        file: wf.file,
        filters: wf.triggers.find((t) => t.event === event)?.filters ?? [],
      })),
      jobs: jobDetails.reduce((n, j) => n + j.instances, 0),
      criticalPathStages: Math.max(0, ...parts.map((p) => p.stages)),
      billedMinutes: billed,
      totalBilledMinutes: round(jobDetails.reduce((n, j) => n + j.billedMinutes, 0)),
      costUsd: round(cost(billed), 4),
      complete: unknowns.length === 0,
      unknowns,
      skippedJobs,
      jobDetails,
    };
  });
  return {
    rates: RATES,
    defaultMinutes: options.defaultMinutes,
    historyJobs: options.history.length,
    warnings,
    triggers,
  };
}

function expand(
  wf: Workflow,
  ctx: Context,
  load: (file: string) => Workflow,
  options: Options,
  usedSizes: Set<string>,
): Expansion {
  if (ctx.stack.includes(wf.file)) throw new InputError(`${wf.file}: reusable workflow calls itself in a cycle`);
  const stack = [...ctx.stack, wf.file];
  const units: Unit[] = [];
  const unknowns: string[] = [];
  const skipped: string[] = [];
  const weight = new Map<string, number>();

  for (const job of wf.jobs) {
    const where = `${wf.file}: job "${job.id}"`;
    const display = `${ctx.display}${job.name ?? job.id}`;
    if (!eventAllowed(job.condition, ctx.event)) {
      if (options.matrixSizes.has(job.id)) usedSizes.add(job.id);
      skipped.push(display);
      weight.set(job.id, 0);
      continue;
    }
    const combos = matrixCombos(job, where, options, usedSizes, unknowns);
    const pattern = `${ctx.pattern}${namePattern(job)}`;
    const condition = job.condition ?? ctx.condition;
    switch (job.body.kind) {
      case "run": {
        const runners = new Map<Runner, number>();
        for (const combo of combos) {
          const runner = classifyRunsOn(job.body.runsOn, combo);
          runners.set(runner, (runners.get(runner) ?? 0) + ctx.multiplier);
        }
        if (runners.has("unknown")) {
          unknowns.push(`${where}: runs-on ${JSON.stringify(job.body.runsOn)} is not a standard hosted runner label`);
        }
        units.push({ workflow: wf.file, display, pattern: new RegExp(`^${pattern}$`), runners, condition });
        weight.set(job.id, 1);
        break;
      }
      case "call": {
        const called = load(job.body.path);
        if (!called.triggers.some((t) => t.event === "workflow_call")) {
          throw new InputError(`${where}: ${job.body.path} has no workflow_call trigger`);
        }
        const inner = expand(
          called,
          {
            event: ctx.event,
            display: `${display} / `,
            pattern: `${pattern} / `,
            multiplier: ctx.multiplier * combos.length,
            stack,
            condition,
          },
          load,
          options,
          usedSizes,
        );
        units.push(...inner.units);
        unknowns.push(...inner.unknowns);
        skipped.push(...inner.skipped);
        weight.set(job.id, inner.stages);
        break;
      }
      case "remote":
        unknowns.push(`${where}: calls remote reusable workflow ${job.body.ref}; its jobs are not counted`);
        weight.set(job.id, 1);
        break;
    }
  }
  return { units, stages: longestPath(wf, weight), unknowns, skipped };
}

/**
 * False only when the condition is a chain of `&&` terms and one of them compares
 * github.event_name with another event. Anything else is assumed to let the job run.
 */
function eventAllowed(condition: string | undefined, event: string): boolean {
  if (condition === undefined) return true;
  const body = condition.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, "$1");
  if (body.includes("||")) return true;
  return body.split("&&").every((term) => {
    const m = /^\s*github\.event_name\s*(==|!=)\s*'([\w-]+)'\s*$/.exec(term);
    if (m === null) return true;
    return m[1] === "==" ? m[2] === event : m[2] !== event;
  });
}

function matrixCombos(
  job: Job,
  where: string,
  options: Options,
  usedSizes: Set<string>,
  unknowns: string[],
): readonly Combo[] {
  switch (job.matrix.kind) {
    case "none":
      return [{}];
    case "static":
      if (job.matrix.combos.length === 0) throw new InputError(`${where}: matrix has no combinations`);
      return job.matrix.combos;
    case "dynamic": {
      const size = options.matrixSizes.get(job.id);
      if (size !== undefined) {
        usedSizes.add(job.id);
        return Array.from({ length: size }, () => ({}));
      }
      unknowns.push(
        `${where}: matrix size comes from ${job.matrix.expression}; counted as 1, pass --matrix ${job.id}=<n>`,
      );
      return [{}];
    }
  }
}

/** Longest chain of `needs`, where each job weighs its own stages (a reusable call weighs its longest chain). */
function longestPath(wf: Workflow, weight: ReadonlyMap<string, number>): number {
  const byId = new Map(wf.jobs.map((j) => [j.id, j]));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const job = byId.get(id);
    if (job === undefined) throw new InputError(`${wf.file}: "needs" names unknown job "${id}"`);
    if (visiting.has(id)) throw new InputError(`${wf.file}: "needs" has a cycle through job "${id}"`);
    visiting.add(id);
    const d = (weight.get(id) ?? 1) + Math.max(0, ...job.needs.map(depth));
    visiting.delete(id);
    memo.set(id, d);
    return d;
  };
  return Math.max(0, ...wf.jobs.map((j) => depth(j.id)));
}

/** The name GitHub shows for a job, as a regex: expressions match anything, and a matrix job may get " (values)". */
function namePattern(job: Job): string {
  const name = job.name ?? job.id;
  const parts = name.split(/\$\{\{.*?\}\}/);
  const body = parts.map(escapeRegex).join(".+?");
  return job.matrix.kind === "none" || isExpression(name) ? body : `${body}(?: \\(.+?\\))?`;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function classifyRunsOn(runsOn: unknown, combo: Combo): Runner {
  if (typeof runsOn === "string") {
    const m = /^\$\{\{\s*matrix\.([\w-]+)\s*\}\}$/.exec(runsOn);
    if (m?.[1] !== undefined) return classifyRunsOn(combo[m[1]], {});
    return isExpression(runsOn) ? "unknown" : classifyLabel(runsOn);
  }
  if (Array.isArray(runsOn)) {
    if (runsOn.includes("self-hosted")) return "self-hosted";
    return runsOn.length === 1 ? classifyRunsOn(runsOn[0], combo) : "unknown";
  }
  return "unknown";
}

function classifyLabel(label: string): Runner {
  if (label === "self-hosted") return "self-hosted";
  if (label === "ubuntu-slim") return "linux-slim";
  if (/^ubuntu-(latest|\d+\.\d+)$/.test(label)) return "linux";
  if (/^ubuntu-(latest|\d+\.\d+)-arm$/.test(label)) return "linux-arm64";
  if (/^windows-(latest|\d+)$/.test(label) || label === "windows-11-arm") return "windows";
  if (/^macos-(latest|\d+)(-intel)?$/.test(label)) return "macos";
  return "unknown";
}

function price(unit: Unit, options: Options): JobEstimate {
  const instances = [...unit.runners.values()].reduce((a, b) => a + b, 0);
  const matched = options.history.filter((h) => unit.pattern.test(h.name));
  const perInstance =
    matched.length > 0 ? matched.reduce((n, h) => n + h.billedMinutes, 0) / matched.length : options.defaultMinutes;
  return {
    workflow: unit.workflow,
    job: unit.display,
    instances,
    runners: Object.fromEntries(unit.runners),
    minutesPerInstance: round(perInstance),
    minutesSource: matched.length > 0 ? `history (${matched.length} run${matched.length === 1 ? "" : "s"})` : "default",
    billedMinutes: round(perInstance * instances),
    ...(unit.condition === undefined ? {} : { condition: unit.condition }),
  };
}

function overlappingMatches(units: readonly Unit[], history: readonly HistoryJob[]): string[] {
  return history.flatMap((h) => {
    const hits = units.filter((u) => u.pattern.test(h.name));
    return hits.length > 1
      ? [`history job "${h.name}" matches several jobs: ${hits.map((u) => `${u.workflow} ${u.display}`).join("; ")}`]
      : [];
  });
}

function cost(billed: Partial<Record<Runner, number>>): number {
  let usd = 0;
  for (const [runner, minutes] of Object.entries(billed) as [Runner, number][]) {
    if (runner !== "unknown") usd += minutes * RATES.usdPerMinute[runner];
  }
  return usd;
}

function round(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
