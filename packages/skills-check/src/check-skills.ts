// Checks that the two install routes ship the same, well-formed skills.
// skills.sh ships every SKILL.md it finds; the Claude Code plugin ships only
// the folders listed in .claude-plugin/plugin.json. This keeps them in step.
// Usage: node src/check-skills.ts [repo-root] [--skill <name>]
// With --skill, only that skill is checked (CI runs one job per skill).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

type Frontmatter = Readonly<Record<string, string>>;
type PluginManifest = { readonly skills: readonly string[] };

const SKIP_DIRS: ReadonlySet<string> = new Set([".git", "node_modules"]);
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Top-level keys of the Agent Skills format plus the ones Claude Code reads. Anything else
// at column 0 usually means a nested block (e.g. metadata:) lost its indentation.
const KNOWN_KEYS: ReadonlySet<string> = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
  "argument-hint",
  "disable-model-invocation",
  "user-invocable",
  "model",
  "context",
  "agent",
  "hooks",
]);

function findSkillFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) {
      found.push(...findSkillFiles(join(dir, entry.name)));
    } else if (entry.isFile() && entry.name === "SKILL.md") {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

// Only single-line `key: value` pairs are read. That is all the checks need,
// and it avoids a YAML dependency.
function readFrontmatter(text: string): Frontmatter | undefined {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (match?.[1] === undefined) return undefined;
  const fields: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (pair?.[1] !== undefined && pair[2] !== undefined) {
      fields[pair[1]] = pair[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  return fields;
}

function readManifest(root: string): PluginManifest | string {
  const raw: unknown = JSON.parse(readFileSync(join(root, ".claude-plugin/plugin.json"), "utf8"));
  if (typeof raw !== "object" || raw === null || !("skills" in raw)) return "plugin.json has no skills array";
  const skills: unknown = raw.skills;
  if (!Array.isArray(skills) || !skills.every((s): s is string => typeof s === "string")) {
    return "plugin.json skills must be an array of strings";
  }
  return { skills };
}

export function checkSkills(root: string, only?: string): string[] {
  const errors: string[] = [];
  const manifest = readManifest(root);
  if (typeof manifest === "string") return [manifest];

  const listed = new Set(manifest.skills.map((p) => p.replace(/^\.\//, "").replace(/\/$/, "")));
  const onDisk = new Set<string>();

  for (const file of findSkillFiles(root)) {
    const folder = relative(root, join(file, ".."));
    const parts = folder.split("/");
    if (only !== undefined && folder !== `skills/${only}`) continue;
    if (parts.length !== 2 || parts[0] !== "skills") {
      errors.push(`${folder}/SKILL.md: skills must live at skills/<name>/SKILL.md`);
      continue;
    }
    const name = parts[1] ?? "";
    onDisk.add(folder);

    const fm = readFrontmatter(readFileSync(file, "utf8"));
    if (fm === undefined) {
      errors.push(`${folder}/SKILL.md: missing frontmatter`);
      continue;
    }
    if (fm.name !== name) errors.push(`${folder}/SKILL.md: name "${fm.name ?? ""}" must equal folder name "${name}"`);
    if (!NAME_PATTERN.test(name)) errors.push(`${folder}: folder name must be lowercase words joined by hyphens`);
    if (!fm.description) errors.push(`${folder}/SKILL.md: description is required`);
    for (const key of Object.keys(fm)) {
      if (!KNOWN_KEYS.has(key)) {
        errors.push(`${folder}/SKILL.md: unknown frontmatter key "${key}" (a nested block that lost its indentation?)`);
      }
    }

    const hasLicenseFile = existsSync(join(root, folder, "LICENSE"));
    const license = fm.license;
    if (hasLicenseFile && !license) errors.push(`${folder}: has a LICENSE file, so frontmatter needs license:`);
    if (license && license !== "MIT" && !hasLicenseFile)
      errors.push(`${folder}: license ${license} needs its own LICENSE file`);
  }

  if (only !== undefined) {
    const folder = `skills/${only}`;
    if (!onDisk.has(folder)) return [...errors, `${folder}: no SKILL.md`];
    if (!listed.has(folder)) errors.push(`${folder}: not listed in .claude-plugin/plugin.json`);
    return errors;
  }
  for (const folder of onDisk) {
    if (!listed.has(folder)) errors.push(`${folder}: not listed in .claude-plugin/plugin.json`);
  }
  for (const folder of listed) {
    if (!onDisk.has(folder)) errors.push(`plugin.json lists ${folder}, which has no SKILL.md`);
  }
  return errors;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--skill");
  const only = at === -1 ? undefined : args[at + 1];
  if (at !== -1 && !only) {
    console.error("✗ --skill needs a name");
    process.exit(2);
  }
  const rest = at === -1 ? args : args.filter((_, i) => i !== at && i !== at + 1);
  const errors = checkSkills(rest[0] ?? process.cwd(), only);
  for (const e of errors) console.error(`✗ ${e}`);
  if (errors.length > 0) process.exit(1);
  console.log(
    only === undefined ? "✓ skills and plugin.json are in step" : `✓ skills/${only} is well-formed and listed`,
  );
}
