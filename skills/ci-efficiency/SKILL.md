---

name: ci-efficiency
description: Judge and tune CI for cost and speed (triggers, scoping, caching, the job graph, test environments, action freshness, permissions), with a measured cost before and after every change. Use when writing, changing or reviewing CI workflows, when CI is slow or costly, and before adding a job, matrix or trigger.
---

# CI efficiency

Every CI change is judged by what it costs per trigger, in **billed minutes**
(GitHub rounds each job up to the whole minute), and by its **critical path**
(the longest chain of dependent jobs, which sets the wait for a result). A
change that adds cost names the signal it buys.

The deterministic part is a tool, `@acharapakha/ci-cost`. Run it as
`npx -y @acharapakha/ci-cost@0.1.0 <repo> --format md`. It reads workflow
files only and prints per trigger: job count, critical path and billed
minutes.

## Steps

1. **Measure before.** Check that CI is what delivery waits for (the retro
   skill's time split): of about 100 minutes from opening to merge, one team
   spent 65 between the last fix and the merge, only 6 of them in CI. Then take the latest finished run of
   each workflow (`gh run list --workflow <file> --limit 1`, then
   `gh run view <id> --json jobs > run-<file>.json`) and run the tool with
   `--history` for each, plus `--matrix <job>=<n>` for every matrix that comes
   from job outputs (count the instances in that run). Done when every trigger
   shows `complete: yes`, or its unknowns are named.

2. **Judge** the workflows against every rule in the checklist below. Each
   finding names the rule, the file:line, what it costs now (from step 1) and
   the smallest fix. Done when every rule has a finding or a pass, for every
   workflow file.

3. **Change** with the least-change skill: one fix at a time, the cheapest
   with the largest saving first. Speed never removes a check: a signal (a
   check, an OS, a test suite) is moved or scoped, and still runs. Done when
   each fix is in place or has a recorded reason to skip.

4. **Measure after** with the same history files and `--matrix` sizes, so the
   two estimates differ only by the change. New or renamed jobs have no
   history: name those defaults. Done when an after estimate exists for every
   trigger the change touches, with its unknowns named.

5. **Record.** Put both tables in the PR body, the expected saving per
   trigger, and claim it in the ledger with the evidence-discipline skill
   (command, commit, run ids). After a real run, check it against the
   estimate. Done when the PR and ledger carry the before, the after and the
   commands.

## Checklist

**Triggers: run at defined points.**

- CI runs on pull requests, the merge queue (`merge_group`), pushes to the
  default branch and a schedule; not on every push to every branch.
- A `push` with no `branches` filter beside `pull_request` runs everything
  twice for each PR commit.
- Draft PRs skip heavy jobs; `ready_for_review` starts them.
- `concurrency` cancels superseded PR runs
  (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`); runs on
  the default branch finish.
- Reviewed PRs that change none of the same hand-written files merge as a
  **group**: the required checks run once, on the group's final commit. Verify
  the run count on a real group. Each PR keeps its own history, so it can be
  reverted alone. One that breaks the group is left out; the rest run again.
- Slow or wide suites (end-to-end, every OS, every runtime version) run in the
  merge queue or on a schedule, with a fast subset on each PR.

**Scoping: run only what the change touches.**

- Docs-only and unrelated changes skip build and test jobs.
- Path filters on the trigger leave required checks pending forever. Instead,
  keep one gate job that always runs and is the only required check, and
  scope the jobs behind it (changed files listed in a first job, or the
  monorepo's affected packages: `turbo run --affected`,
  `pnpm --filter '...[origin/main]'`).
- Matrices are built from the units that changed, not from every unit.

**Caching: exact, frozen, once.**

- Dependencies install once per run with a frozen lockfile, into a cache keyed
  on the lockfile, package manifests, runtime and package-manager versions,
  OS and architecture. Other jobs restore that exact key and fail on a miss.
- No `restore-keys` fallback for installed dependencies: a near match brings
  stale packages in. Fallbacks suit build caches that verify their own entries.
- No job installs on its own, and no job downloads a tool it does not use.

**The job graph: atomic, but each job pays its way.**

- Separate jobs give separate signals and run in parallel. Each also pays a
  runner start and a setup, and rounds up to a whole minute: twenty 15-second
  jobs bill 20 minutes where one job bills 5.
- Split a job when the parts fail for different reasons or the split shortens
  the critical path. Merge jobs that always pass or fail together, or that
  are mostly setup. Follow the repo's own CI convention first, and record the
  minutes it costs.
- `needs` only where a job uses another's output or must not run after its
  failure; every extra edge lengthens the critical path.
- Every job sets `timeout-minutes` near its real run time (the default is six
  hours).

**Test environments: tuned to the test.**

- No DOM emulation for tests that do not touch the DOM, no database or
  service container for pure functions, no browser for unit tests.
- Shallow or sparse checkout; full history only for jobs that need it.
- The runner is the smallest that works: Linux unless the OS is what is
  tested; macOS costs about ten times Linux per minute.

**Pinning and freshness.**

- Every action is on its latest release
  (`gh api repos/<owner>/<repo>/releases/latest`); third-party actions are
  pinned to a full commit SHA with the version in a comment.
- Dependabot (or similar) proposes action and dependency updates on a
  schedule, and CI fails on a known vulnerability.

**Permissions: least privilege.**

- Workflow-level `permissions` is `contents: read` (or `{}`); a job that needs
  more raises it for that job only.
- Checkout uses `persist-credentials: false` unless the job pushes.
- `pull_request_target` and `workflow_run` never check out or run the PR's
  code with secrets in reach.

## Done

- A before and an after estimate exist for every trigger touched, from the
  same history and matrix sizes, each with its unknowns named.
- Every checklist rule has a finding (file:line, cost, fix or reason to skip)
  or a pass for every workflow file.
- The PR body and the ledger carry both.
