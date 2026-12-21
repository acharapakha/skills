#!/usr/bin/env node
// statechart: validate, simulate and draw a flat state machine kept as a JSON file.

import { readFileSync } from "node:fs";
import { guardNames, type Machine, parseMachine } from "./machine.ts";
import { toMermaid, toPaths, toTable } from "./render.ts";
import { type Step, simulate } from "./simulate.ts";
import { type Findings, validate } from "./validate.ts";

const USAGE = `Usage: statechart <command> <machine.json> [...]

Commands:
  validate <file>              Check the machine. Errors exit 1; warnings are listed apart.
  simulate <file> <event...>   Run the events from the initial state and print the trace.
      --guard <name>=<bool>    Fix a guard's outcome for the run (repeat per guard).
      --events <file>          Read the events from a file instead (whitespace-separated, # comments).
      --from <state>           Start from this state instead of the initial one.
      --expect <state>         Exit 1 unless the run ends in this state.
  mermaid <file>               Print a Mermaid stateDiagram-v2.
  table <file>                 Print a Markdown table of states by events; "-" is an event not accepted.
  paths <file>                 Print the shortest event path from the initial state to each state.

Machine file (names are letters, digits and _):
  {
    "initial": "cart",
    "states": ["cart", "paying", "paid"],
    "final": ["paid"],
    "events": ["submit", "approve", "decline"],
    "transitions": [
      { "from": "cart", "event": "submit", "to": "paying", "guard": "hasItems" },
      { "from": "paying", "event": "approve", "to": "paid" },
      { "from": "paying", "event": "decline", "to": "cart" }
    ]
  }

Transitions for one state and event are tried in file order: the first whose guard
is true fires, and an unguarded one always fires. An event a state has no transition
for is not accepted.

Exit codes: 0 ok, 1 the machine or the run failed, 2 bad usage or unreadable input.
`;

/** A failure with its exit code: 1 for a failed machine or run, 2 for bad usage or input. */
class Failure extends Error {
  readonly code: 1 | 2;
  constructor(code: 1 | 2, message: string) {
    super(message);
    this.code = code;
  }
}

const usage = (message: string): Failure => new Failure(2, `${message}\nRun statechart --help for usage.`);

function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new Failure(2, `cannot read ${path}`);
  }
}

type Loaded =
  { readonly ok: true; readonly machine: Machine } | { readonly ok: false; readonly errors: readonly string[] };

function load(path: string): Loaded {
  const text = readText(path);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Failure(2, `${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return parseMachine(json);
}

const bullets = (items: readonly string[]): string => items.map((item) => `  - ${item}\n`).join("");

function invalid(path: string, errors: readonly string[]): Failure {
  return new Failure(1, `${path} is not a valid machine:\n${bullets(errors).trimEnd()}`);
}

/** The machine, when its schema holds. Graph errors are allowed: a diagram helps fix them. */
function loadParsed(path: string): Machine {
  const loaded = load(path);
  if (!loaded.ok) throw invalid(path, loaded.errors);
  return loaded.machine;
}

/** The machine, when it has no errors at all. */
function loadValid(path: string): Machine {
  const machine = loadParsed(path);
  const { errors } = validate(machine);
  if (errors.length > 0) throw invalid(path, errors);
  return machine;
}

function runValidate(path: string): number {
  const loaded = load(path);
  const findings: Findings = loaded.ok ? validate(loaded.machine) : { errors: loaded.errors, warnings: [] };
  const { errors, warnings } = findings;
  let out = "";
  if (errors.length > 0) out += `errors (${errors.length}):\n${bullets(errors)}`;
  if (warnings.length > 0) out += `warnings (${warnings.length}):\n${bullets(warnings)}`;
  if (loaded.ok && errors.length === 0) {
    const m = loaded.machine;
    out += `ok: ${m.states.length} states, ${m.events.length} events, ${m.transitions.length} transitions\n`;
  }
  process.stdout.write(out);
  return errors.length > 0 ? 1 : 0;
}

interface SimulateOptions {
  readonly events: readonly string[];
  readonly guards: ReadonlyMap<string, boolean>;
  readonly from?: string;
  readonly expect?: string;
}

function parseSimulateArgs(args: readonly string[]): SimulateOptions {
  const positional: string[] = [];
  const guards = new Map<string, boolean>();
  let eventsFile: string | undefined;
  let from: string | undefined;
  let expect: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (!arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }
    const value = args[++i];
    if (value === undefined) throw usage(`${arg} needs a value`);
    if (arg === "--guard") {
      const match = /^([^=]+)=(true|false)$/.exec(value);
      if (match === null) throw usage(`--guard takes <name>=true or <name>=false, got "${value}"`);
      guards.set(match[1] ?? "", match[2] === "true");
    } else if (arg === "--events") eventsFile = value;
    else if (arg === "--from") from = value;
    else if (arg === "--expect") expect = value;
    else throw usage(`unknown option ${arg}`);
  }
  if (eventsFile !== undefined && positional.length > 0) {
    throw usage("give the events as arguments or with --events, not both");
  }
  const events =
    eventsFile === undefined
      ? positional
      : readText(eventsFile)
          .split("\n")
          .flatMap((line) => (line.split("#")[0] ?? "").split(/\s+/))
          .filter((word) => word !== "");
  return {
    events,
    guards,
    ...(from === undefined ? {} : { from }),
    ...(expect === undefined ? {} : { expect }),
  };
}

function stepLine(step: Step): string {
  const guards = step.guards.map(([name, value]) => `${name}=${value}`).join(", ");
  return `  ${step.event}${guards === "" ? "" : ` [${guards}]`} -> ${step.to}\n`;
}

function runSimulate(path: string, args: readonly string[]): number {
  const options = parseSimulateArgs(args);
  const machine = loadValid(path);
  for (const [key, state] of [
    ["--from", options.from],
    ["--expect", options.expect],
  ] as const) {
    if (state !== undefined && !machine.states.includes(state)) throw usage(`${key}: unknown state "${state}"`);
  }
  const known = guardNames(machine);
  for (const name of options.guards.keys()) {
    if (!known.includes(name)) {
      throw usage(`--guard: the machine has no guard "${name}" (guards: ${known.join(", ") || "none"})`);
    }
  }

  const start = options.from ?? machine.initial;
  const result = simulate(machine, start, options.events, options.guards);
  process.stdout.write(`${start}\n${result.steps.map(stepLine).join("")}`);
  if (!result.ok) throw new Failure(1, result.error);
  process.stdout.write(`end: ${result.end}${machine.final.includes(result.end) ? " (final)" : ""}\n`);
  if (options.expect !== undefined && options.expect !== result.end) {
    throw new Failure(1, `the run ended in "${result.end}", expected "${options.expect}"`);
  }
  return 0;
}

const COMMANDS = ["validate", "simulate", "mermaid", "table", "paths"] as const;
type Command = (typeof COMMANDS)[number];
const isCommand = (value: string | undefined): value is Command => COMMANDS.some((c) => c === value);

function main(argv: readonly string[]): number {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(USAGE);
    return 0;
  }
  const [command, path, ...rest] = argv;
  if (command === undefined) throw usage("no command given");
  if (!isCommand(command)) throw usage(`unknown command "${command}"`);
  if (path === undefined || path.startsWith("-")) throw usage(`${command} needs a machine file`);
  if (command === "simulate") return runSimulate(path, rest);
  if (rest.length > 0) throw usage(`${command} takes only a machine file, got "${rest.join(" ")}"`);
  switch (command) {
    case "validate":
      return runValidate(path);
    case "mermaid":
      process.stdout.write(toMermaid(loadParsed(path)));
      return 0;
    case "table":
      process.stdout.write(toTable(loadParsed(path)));
      return 0;
    case "paths":
      process.stdout.write(toPaths(loadValid(path)));
      return 0;
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  process.stderr.write(`statechart: ${error.message}\n`);
  process.exitCode = error.code;
}
