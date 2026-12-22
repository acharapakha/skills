# Extending an existing boundary tool

The repo's own tool comes first. Express the same rules (the table in
[SKILL.md](SKILL.md)) in it, then go on to wiring and proving the gate.
Check the rule syntax against the docs of the installed version; these
tools change their config between major versions.

## dependency-cruiser already configured

Merge, never overwrite. Keep the repo's `options` and existing rules, and add
the template's `forbidden` rules and the three layer constants. When an
existing rule has the same name or forbids a subset of a new one (a common
`no-circular`), keep one and say which. Keep `tsPreCompilationDeps` and
`tsConfig` if the repo already sets them.

## eslint-plugin-boundaries

1. In `boundaries/elements`, declare three element types, `domain`,
   `feature` and `module`, each matching its layer folder with the unit name
   captured.
2. In `boundaries/dependencies` (older versions: `boundaries/element-types`),
   default to `disallow` and allow:
   - a feature → domains, modules, features;
   - a domain → modules, and itself (same captured name);
   - a module → modules.
3. Restrict imports of another element to its entry files (its
   entry-point option, or `boundaries/entry-point` in older versions).
4. The gate is still its own CI job: run ESLint there with only the
   boundaries rules enabled, beside the repo's normal lint job.

## Nx module boundaries

Tag each project `type:domain`, `type:feature` or `type:module`, and in
`@nx/enforce-module-boundaries` add `depConstraints`:

- `type:domain` may depend only on `type:module`, which also rules out
  another domain;
- `type:feature` on `type:domain`, `type:module`, `type:feature`;
- `type:module` on `type:module`.

The rule sees projects, not folders: for units that are folders inside one
project, add dependency-cruiser beside it.

## ESLint `import/no-restricted-paths`

It lists zones by path and cannot say "a different domain than this one".
Write one zone per domain (target that domain, from the other domains), or
add dependency-cruiser beside it for the cross-domain rule, and report which
you chose.
