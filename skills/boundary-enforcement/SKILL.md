---

name: boundary-enforcement
description: Turn domain, feature and module charters into a deterministic lint gate in a TypeScript repo, run in CI as its own job, so no domain imports another and units are reached only through their entry points. Use after charters are written or changed, when setting up a repo's architecture checks, or when a boundary violation was caught in review instead of by lint.
metadata: { adapted-from: "mattpocock/skills skills/in-progress/setup-ts-deep-modules (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Boundary enforcement

A boundary the charters state is enforced by a **gate**: a lint step that
fails the build on any import the charters forbid. Review never carries a
rule that tooling can check. The gate is
[dependency-cruiser](https://github.com/sverweij/dependency-cruiser) with
the rules in [`dependency-cruiser.config.cjs`](dependency-cruiser.config.cjs),
unless the repo already has a boundary tool, which is then extended.

## The rules

Units sit in three layer folders, one subfolder per unit. A unit's **root
files** are its entry points; its subfolders are private.

| Rule                             | Forbids                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| `no-domain-to-domain`            | a domain importing another domain, even through its entry point |
| `no-domain-to-feature`           | a domain importing a feature                                    |
| `no-module-to-domain-or-feature` | a module importing business code                                |
| `entry-point-only-from-outside`  | app code importing a unit's subfolders                          |
| `entry-point-only-across-units`  | a unit importing another unit's subfolders                      |
| `tests-through-entry-points`     | a unit's `tests/` importing any internals, its own included     |
| `tests-folder-is-private`        | non-test code importing a `tests/` folder                       |
| `no-circular`                    | runtime import cycles (type-only cycles pass)                   |

The rules are path patterns with back-references, so a new domain needs no
config change. Features may import domains, modules and other features'
entry points.

## Steps

1. **Read the charters.** Take the units and kinds from the charters (the
   domain-boundaries skill). Each layer needs one folder pattern. Done when
   the three layer folders are known and every chartered unit is inside one; a
   unit outside them is moved or reported, never left unmatched.

2. **Find the existing setup.** Use the repo's convention profile (the
   repo-ingest skill) and look for a `.dependency-cruiser.*` file,
   `eslint-plugin-boundaries`, Nx module boundaries, or ESLint
   `import/no-restricted-paths`. If one exists, extend it following
   [EXISTING-TOOLS.md](EXISTING-TOOLS.md) and skip to step 5. A repo that is
   not TypeScript or JavaScript is out of scope: report the gap. Done when
   the tool to extend, or dependency-cruiser, is chosen with its evidence.

3. **Install dependency-cruiser** as a devDependency at its latest version,
   with the repo's package manager (`pnpm add -D dependency-cruiser@latest`).
   Check it has no advisories (`pnpm audit`), and that
   `npx depcruise --info` lists the repo's TypeScript version as supported.
   Done when it is installed, audited and supports the TypeScript version.

4. **Write the config.** Copy the template to the repo root as
   `.dependency-cruiser.cjs` (`.cjs` works in ESM repos too) and set
   `DOMAINS`, `FEATURES` and `MODULES` to the layer folders. Point `tsConfig`
   at the repo's tsconfig if it is not `tsconfig.json`. A unit that is a
   package is gated like a folder; if its entry point is `src/index.ts`, let
   that through by ending `UNIT_INTERNALS` with
   `/[^/]+/(?!src/index[.]ts$)[^/]+/`. Done when those are the only edits.

5. **Wire the gate.** Add a script that runs it on the folder holding the
   layers, e.g. `"lint:boundaries": "depcruise src"`, and a CI job of its
   own that runs it, reusing the repo's install and cache setup like its
   other jobs:

   ```yaml
   boundaries:
     needs: <the job that installs dependencies, if any>
     runs-on: ubuntu-latest
     steps:
       - <checkout and dependency setup, as the repo's other jobs do>
       - run: pnpm run lint:boundaries
       - name: Every unit has a charter
         run: |
           missing=0
           for unit in src/domains/*/ src/features/*/ src/modules/*/; do  # the layer folders
             [ -d "$unit" ] || continue
             [ -f "${unit}CHARTER.md" ] || { echo "::error::${unit} has no CHARTER.md"; missing=1; }
           done
           exit "$missing"
   ```

   If CI has a single required summary check, add the job to its needs.
   Done when the script runs locally and the job is in the workflow.

6. **Prove the gate bites.** On the real code, or two scaffolded domains if
   none exist yet:
   1. Run the gate: it passes, and its summary counts more than 0 modules
      (0 means the TypeScript version is not supported and every rule is
      dead).
   2. Add an import from one domain to another domain's entry point: the gate
      fails with `no-domain-to-domain`.
   3. Replace it with an import of a unit's subfolder from outside it: the
      gate fails with an `entry-point-only-*` rule.
   4. Revert: the gate passes again.

   Existing violations found here are fixed or recorded with the
   domain-boundaries skill, never silenced in the config. Done when you have
   seen pass, both fails and pass, and CI runs the job green.

7. **Point agents at it.** Add one line to the repo's agent instructions
   (`AGENTS.md` or `CLAUDE.md`): units have charters in `CHARTER.md`, read
   them before changing a unit, and `lint:boundaries` enforces them. Done when
   the line exists.

## Done

- The gate runs as its own CI job, from the existing boundary tool or
  dependency-cruiser at its latest version with no advisories.
- A cross-domain import and a deep import each failed the gate, and the clean
  code passed with a non-zero module count.
- Every unit has a charter, checked in CI.
- Agent instructions point to the charters and the gate.

## Changes from the source

- Added the layer rules: no domain imports another domain, domains do not
  import features, modules do not import business code.
- Entry points apply to every unit, whether folder or package.
- The gate runs as its own CI job, and a CI step checks every unit has a
  charter.
- Repos with ESLint boundary rules or Nx keep their tool and extend it.
- The gate is proved on real code, not on an example package.
