// Checks that every tool version a skill pins (`npx -y <pkg>@<version>`) can be
// installed. A pin to an unpublished version breaks the skill for every user.
// Usage: node src/tool-refs.ts [repo-root] --skill <name>
// Exit 1 on an error; a pin to this repo's own, not yet published version is a warning.

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface ToolRef {
  readonly pkg: string;
  readonly version: string;
}

export type Level = "ok" | "warning" | "error";

export interface Verdict {
  readonly ref: ToolRef;
  readonly level: Level;
  readonly message: string;
}

/** Published: the registry has it. Missing: the registry says it does not exist. Unknown: the lookup failed. */
export type Lookup = (ref: ToolRef) => "published" | "missing" | "unknown";

const RUNNERS =
  /(?:npx(?:\s+(?:-y|--yes))?|pnpm\s+dlx|bunx)\s+((?:@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]*[0-9A-Za-z])?)/g;

export function findToolRefs(text: string): ToolRef[] {
  const seen = new Map<string, ToolRef>();
  for (const m of text.matchAll(RUNNERS)) {
    if (m[1] && m[2]) seen.set(`${m[1]}@${m[2]}`, { pkg: m[1], version: m[2] });
  }
  return [...seen.values()];
}

/** localVersions: name → version of this repo's own workspace packages. */
export function judge(ref: ToolRef, lookup: Lookup, localVersions: ReadonlyMap<string, string>): Verdict {
  const id = `${ref.pkg}@${ref.version}`;
  const found = lookup(ref);
  if (found === "published") return { ref, level: "ok", message: `${id} is published` };
  if (found === "unknown") return { ref, level: "error", message: `${id}: could not reach the registry to check it` };
  if (localVersions.get(ref.pkg) === ref.version) {
    return {
      ref,
      level: "warning",
      message: `${id} is this repo's version but is not published yet: the skill fails for users until it is`,
    };
  }
  return { ref, level: "error", message: `${id} does not exist on the registry` };
}

function npmLookup(ref: ToolRef): "published" | "missing" | "unknown" {
  const r = spawnSync("npm", ["view", `${ref.pkg}@${ref.version}`, "version", "--json"], { encoding: "utf8" });
  if (r.status === 0 && r.stdout.trim() !== "") return "published";
  if (/E404|No match found|notarget/i.test(`${r.stdout}${r.stderr}`) || (r.status === 0 && r.stdout.trim() === "")) {
    return "missing";
  }
  return "unknown";
}

function workspaceVersions(root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const dir of readdirSync(join(root, "packages"))) {
    try {
      const pkg: unknown = JSON.parse(readFileSync(join(root, "packages", dir, "package.json"), "utf8"));
      if (typeof pkg === "object" && pkg !== null && "name" in pkg && "version" in pkg) {
        const { name, version } = pkg;
        if (typeof name === "string" && typeof version === "string") out.set(name, version);
      }
    } catch {
      // A folder without a readable package.json is not a workspace package.
    }
  }
  return out;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--skill");
  const skill = at === -1 ? undefined : args[at + 1];
  if (!skill) {
    console.error("usage: tool-refs.ts [repo-root] --skill <name>");
    process.exit(2);
  }
  const root = args.find((_, i) => i !== at && i !== at + 1) ?? process.cwd();
  const text = readFileSync(join(root, "skills", skill, "SKILL.md"), "utf8");
  const refs = findToolRefs(text);
  const local = workspaceVersions(root);
  const gha = process.env.GITHUB_ACTIONS === "true";
  let failed = false;
  for (const v of refs.map((r) => judge(r, npmLookup, local))) {
    if (v.level === "error") failed = true;
    const mark = v.level === "ok" ? "✓" : v.level === "warning" ? "!" : "✗";
    console.log(
      gha && v.level !== "ok" ? `::${v.level} file=skills/${skill}/SKILL.md::${v.message}` : `${mark} ${v.message}`,
    );
  }
  if (refs.length === 0) console.log(`✓ skills/${skill} pins no tool versions`);
  if (failed) process.exit(1);
}
