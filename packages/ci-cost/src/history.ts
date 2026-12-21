// Reads a run history: the JSON that `gh run view <id> --json jobs` prints.

import { readFileSync } from "node:fs";
import { InputError } from "./errors.ts";

export interface HistoryJob {
  readonly name: string;
  /** The job's minutes as billed: its run time rounded up to the whole minute; 0 when skipped. */
  readonly billedMinutes: number;
}

export function readHistory(file: string): HistoryJob[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new InputError(`--history ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const jobs = typeof data === "object" && data !== null && "jobs" in data ? data.jobs : undefined;
  if (!Array.isArray(jobs))
    throw new InputError(`--history ${file}: expected {"jobs": [...]} from gh run view --json jobs`);
  return jobs.map((job: unknown, i): HistoryJob => {
    if (typeof job !== "object" || job === null) throw new InputError(`--history ${file}: jobs[${i}] is not an object`);
    const { name, status, conclusion, startedAt, completedAt } = job as Record<string, unknown>;
    if (typeof name !== "string") throw new InputError(`--history ${file}: jobs[${i}] has no name`);
    if (status !== undefined && status !== "completed") {
      throw new InputError(`--history ${file}: job "${name}" is ${String(status)}; use a finished run`);
    }
    if (conclusion === "skipped") return { name, billedMinutes: 0 };
    const start = typeof startedAt === "string" ? Date.parse(startedAt) : Number.NaN;
    const end = typeof completedAt === "string" ? Date.parse(completedAt) : Number.NaN;
    if (Number.isNaN(start) || Number.isNaN(end)) {
      throw new InputError(`--history ${file}: job "${name}" has no startedAt/completedAt`);
    }
    return { name, billedMinutes: Math.max(0, Math.ceil((end - start) / 60_000)) };
  });
}
