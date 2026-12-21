// Black-box tests: build a tiny repo on disk, run the check, read the errors.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkSkills } from "./check-skills.ts";

type Skill = { readonly folder: string; readonly frontmatter: string; readonly license?: boolean };

function repo(listed: readonly string[], skills: readonly Skill[]): string {
  const root = mkdtempSync(join(tmpdir(), "check-skills-"));
  mkdirSync(join(root, ".claude-plugin"));
  writeFileSync(join(root, ".claude-plugin/plugin.json"), JSON.stringify(listed.length > 0 ? { skills: listed } : {}));
  for (const s of skills) {
    mkdirSync(join(root, s.folder), { recursive: true });
    writeFileSync(join(root, s.folder, "SKILL.md"), `---\n${s.frontmatter}\n---\n\nBody.\n`);
    if (s.license === true) writeFileSync(join(root, s.folder, "LICENSE"), "CC-BY-SA-4.0");
  }
  return root;
}

const ok = (name: string): Skill => ({
  folder: `skills/${name}`,
  frontmatter: `name: ${name}\ndescription: Does a thing.`,
});

// Guards against a false alarm that would block every release.
test("a well-formed skill passes", () => {
  assert.deepEqual(checkSkills(repo([], [ok("clarify")])), []);
});

// The plugin already scans skills/; a list adds to that scan and loads the listed skills twice.
test("plugin.json that lists skills fails", () => {
  const errors = checkSkills(repo(["./skills/clarify"], [ok("clarify")]));
  assert.match(errors.join("\n"), /must not list skills/);
});

// Installers name the skill from frontmatter; a mismatch installs it twice or under the wrong name.
test("a name that differs from its folder fails", () => {
  const errors = checkSkills(
    repo([], [{ folder: "skills/clarify", frontmatter: "name: other\ndescription: x" }]),
  );
  assert.match(errors.join("\n"), /must equal folder name/);
});

// Licence must travel with the skill folder: installers copy only that folder.
test("a non-MIT licence without its own LICENSE file fails, and passes once the file exists", () => {
  const fm = "name: tob\ndescription: x\nlicense: CC-BY-SA-4.0";
  const without = checkSkills(repo([], [{ folder: "skills/tob", frontmatter: fm }]));
  assert.match(without.join("\n"), /needs its own LICENSE/);
  const withFile = checkSkills(repo([], [{ folder: "skills/tob", frontmatter: fm, license: true }]));
  assert.deepEqual(withFile, []);
});

// skills.sh would ship a SKILL.md from any folder, outside the plugin's view.
test("a SKILL.md outside skills/<name>/ fails", () => {
  const errors = checkSkills(repo([], [{ folder: "drafts/x", frontmatter: "name: x\ndescription: x" }]));
  assert.match(errors.join("\n"), /must live at skills/);
});

// CI checks each skill in its own job; one skill's check must ignore the others' problems.
test("--skill checks only that skill, and fails if it does not exist", () => {
  const root = repo([], [ok("clarify"), { folder: "skills/broken", frontmatter: "name: x" }]);
  assert.deepEqual(checkSkills(root, "clarify"), []);
  assert.match(checkSkills(root, "broken").join("\n"), /must equal folder name/);
  assert.match(checkSkills(root, "missing").join("\n"), /no SKILL.md/);
});

// Formatters can strip a nested block's indentation; the YAML then silently changes meaning.
test("an unknown top-level frontmatter key fails", () => {
  const broken = {
    folder: "skills/clarify",
    frontmatter: "name: clarify\ndescription: x\nmetadata:\nadapted-from: somewhere",
  };
  assert.match(checkSkills(repo([], [broken])).join("\n"), /unknown frontmatter key "adapted-from"/);
  const flow = {
    folder: "skills/clarify",
    frontmatter: 'name: clarify\ndescription: x\nmetadata: { adapted-from: "somewhere" }',
  };
  assert.deepEqual(checkSkills(repo([], [flow])), []);
});
