---

name: repo-ingest
description: Build a convention profile of a repo from its own config before writing code in it. Use when starting work in a repo or workspace package you have not profiled, when its config files changed, or before choosing a tool, command or style for it.
---

# Repo ingest

The repo's own config is the authority on how code is written there: its
package manager, runtime, linters, formatters, test runner and CI. Your
defaults apply only where the repo says nothing, and then you say so. The
result is a **profile**: every convention with its **source** (a file, or
file:line), and every **gap** named.

The deterministic part is a tool, `@acharapakha/repo-profile`. Run it as
`npx -y @acharapakha/repo-profile@0.1.0 <dir>`; `--format md` prints a table.
It reads config files only and never runs repo code.

## Steps

1. **Extract.** Run the tool on the repo root. Its `workspacePackages` lists
   package folders: run it on each one you will touch, because a monorepo's
   tools often live in its packages. For anything in `unexpandedPatterns`,
   find the matching folders yourself. Done when the root and every package
   you will touch have a profile.

2. **Read the agent docs.** Every `agent-docs` finding (AGENTS.md, CLAUDE.md,
   CONTRIBUTING.md, rules folders) holds rules no config states. Read each one
   and note its rules with file:line. Done when every listed doc is read.

3. **Observe what config leaves out.** Look only at what your task needs:
   naming, folder layout, where tests sit, how errors are handled. Record a
   convention only when several files agree, cite them, and label it
   **observed** (not configured). Done when each convention your task depends
   on is either sourced or marked as not found.

4. **Settle gaps.** For each gap, check whether it is real: a monorepo root
   often has no test runner because each package has one. For a real gap,
   name the default that applies and where it is documented (the project's or
   your organisation's written defaults). If none is documented, it is an open
   question: take it through the clarify skill. Never fill a gap silently.

5. **Resolve conflicts.** Sources can disagree: `packageManager` against the
   lockfile, `.nvmrc` against `engines`, two formatters. What CI runs is what
   is enforced, so it wins; report the conflict either way.

6. **Record and use.** Record one claim per repo with the evidence-discipline
   skill: the tool command, the commit (`git rev-parse HEAD`) and the
   gaps and conflicts. From then on, run the profile's own commands (its
   `script` findings, e.g. `pnpm run lint`), and follow its tools over your
   defaults. The profile is tied to that commit: run step 1 again when config
   files change.

## Done

- The root and every package you touch have a profile from the tool.
- Every core category (language, package manager, runtime, lint, format,
  typecheck, test, CI, agent docs, licence) is sourced, or is a reported gap
  with its default or an open question.
- Every agent doc is read, and conflicts are listed.
- A ledger claim per repo cites the command and commit.
