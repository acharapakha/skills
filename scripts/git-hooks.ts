// The repository's git hooks: Biome on the staged files before a commit, types before a push.
// `install` (run by `prepare`) enters them in the repository's own config (Git 2.54 or newer),
// beside whatever core.hooksPath runs. Worktrees share that config, so the configured command
// does nothing in one whose branch has no such script.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname } from "node:path";

const git = (...args: readonly string[]): string =>
  execFileSync("git", ["--literal-pathspecs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const names = (...args: readonly string[]): string[] =>
  git("diff", "--name-only", "-z", ...args)
    .split("\0")
    .filter(Boolean);
const isFile = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Says so when a tool isn't installed here: a new worktree is not held up, and CI still checks. */
function installed(hook: string, name: string): boolean {
  const found = existsSync(`node_modules/.bin/${name}`);
  if (!found) console.error(`${hook}: not checked: run pnpm install.`);
  return found;
}

/** Runs a tool of the installed dependencies; false when it failed or isn't installed. */
function tool(name: string, args: readonly string[], env = process.env): boolean {
  const { status, error } = spawnSync(`node_modules/.bin/${name}`, args, { stdio: "inherit", env });
  if (error) console.error(`${name} did not start (${error.message}): run pnpm install.`);
  return status === 0;
}

function install(): void {
  if (process.env.CI) return;
  const root = dirname(import.meta.dirname);
  // Only for a checkout of this repository itself, not one that merely contains a copy.
  process.chdir(root);
  if (realpathSync(git("rev-parse", "--show-toplevel").trim()) !== realpathSync(root)) return;
  for (const event of ["pre-commit", "pre-push"]) {
    const command = `test ! -f scripts/git-hooks.ts || node scripts/git-hooks.ts ${event}`;
    // The command first: Git refuses to work with a hook that has an event and no command.
    for (const [key, value] of [
      [`hook.repo-${event}.command`, command],
      [`hook.repo-${event}.event`, event],
    ] as const) {
      // Written only when it differs, so installs in several worktrees don't contend for the config.
      if (spawnSync("git", ["config", "--local", "--get-all", key], { encoding: "utf8" }).stdout !== `${value}\n`) {
        git("config", "--local", "--replace-all", key, value);
      }
    }
  }
}

function preCommit(): boolean {
  const staged = names("--cached", "--diff-filter=ACMR").filter(isFile);
  if (staged.length === 0 || !installed("pre-commit", "biome")) return true;
  // `git commit <paths>` commits from a temporary index: a correction staged there would leave
  // the real index behind, so nothing is written then.
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: set by Git for a hook, which is no Turborepo task.
  const temporary = basename(process.env.GIT_INDEX_FILE ?? "").startsWith("next-index");
  // A file with unstaged changes is only checked: writing and staging it would commit them.
  const unstaged = new Set(temporary ? staged : names());
  const check = ["check", "--no-errors-on-unmatched", "--files-ignore-unknown=true"];
  const whole = staged.filter((file) => !unstaged.has(file));
  const partial = staged.filter((file) => unstaged.has(file));
  const before = whole.map((file) => [file, readFileSync(file)] as const);
  let passed = whole.length === 0 || tool("biome", [...check, "--write", ...whole]);
  if (partial.length > 0) passed = tool("biome", [...check, ...partial]) && passed;
  // Only what Biome itself rewrote is staged, and only for a commit that goes on: an editor may save meanwhile.
  const corrected = before.filter(([file, text]) => isFile(file) && !text.equals(readFileSync(file)));
  if (passed && corrected.length > 0) git("add", "--", ...corrected.map(([file]) => file));
  // A partly staged file is read as it is on disk, so a report there can stem from an unstaged line.
  if (!passed) console.error("pre-commit: correct what Biome reports above (pnpm run format), git add, commit again.");
  return passed;
}

function prePush(): boolean {
  // One line per ref: local ref, local object, remote ref, remote object. A deletion has a zero object.
  // Tags alone don't check: the checkout need not be what they point to.
  const branch = readFileSync(0, "utf8")
    .split("\n")
    .some((line) => {
      const [, object = "", ref = ""] = line.split(" ");
      return ref.startsWith("refs/heads/") && !/^0+$/.test(object);
    });
  if (!branch || !installed("pre-push", "turbo")) return true;
  // Git's own variables would point the tools' git calls at the hook's repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  const passed = tool("turbo", ["run", "typecheck", "--output-logs=errors-only"], env);
  if (!passed) console.error("pre-push: correct the type errors above (pnpm run typecheck), commit, push again.");
  return passed;
}

const [mode] = process.argv.slice(2);
if (mode === "install") {
  try {
    install();
  } catch {
    // No git, no checkout or a config that can't be written: an install must not fail for hooks.
    console.warn("git hooks not installed (no git checkout here, or its config can't be written).");
  }
} else if (mode === "pre-commit") {
  process.exitCode = preCommit() ? 0 : 1;
} else if (mode === "pre-push") {
  process.exitCode = prePush() ? 0 : 1;
} else {
  console.error("Usage: node scripts/git-hooks.ts install | pre-commit | pre-push");
  process.exitCode = 2;
}
