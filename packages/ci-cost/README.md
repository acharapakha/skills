# @acharapakha/ci-cost

Estimates what a repo's GitHub Actions CI costs, per trigger, from its workflow
files: the job count, the critical path in stages (the longest chain of `needs`,
through reusable workflows) and the billed runner minutes by runner OS, with a
price at GitHub's published per-minute rates.

```bash
npx -y @acharapakha/ci-cost@0.1.0 [dir] [--history run.json]... [--matrix <job>=<n>]... \
  [--default-minutes <n>] [--format json|md]
```

- **Workflows:** every file in `.github/workflows`. A workflow whose only trigger
  is `workflow_call` is a template: it is counted through its callers.
  Local reusable workflows (`uses: ./.github/workflows/x.yml`) are followed;
  remote ones are listed as unknown.
- **Matrices:** static ones are expanded with GitHub's `include`/`exclude` rules,
  and `runs-on: ${{ matrix.os }}` is priced per combination. A matrix that comes
  from an expression (e.g. job outputs) takes its size from `--matrix <job id>=<n>`;
  without it, it counts as 1 and the trigger is marked incomplete.
- **Durations:** from `--history`, the JSON of `gh run view <id> --json jobs`. Job
  names are matched through `name:` templates and `caller / callee` names. Each
  job is billed rounded up to the whole minute; skipped jobs bill 0. A job with
  no match is billed `--default-minutes` (default 1) per instance.
- **Rates:** standard hosted runners, USD per minute, from
  [GitHub's runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)
  as checked on the date in the output. Standard runners are free in public
  repositories; the cost column is what the same CI would cost in a private one.
  Self-hosted runners cost 0; larger runners, runner groups and other labels are
  listed as unknown and left out of the cost.
- **Conditions:** a job whose `if:` is a chain of `&&` terms with a
  `github.event_name == '<event>'` (or `!=`) term that rules out a trigger is left
  out of that trigger and listed under `skippedJobs`. Other `if:` conditions are
  shown, not evaluated: the job is assumed to run unless the history shows it
  skipped. Trigger filters (branches, paths, cron) are shown as written.

It reads files only, never runs workflow code, and refuses a local `uses:` that
resolves outside the repo. Bad input exits 2 with a message. The one dependency,
[`yaml`](https://www.npmjs.com/package/yaml), is a full YAML 1.2 parser
(workflow files use anchors, block scalars and flow mappings, and `on` must stay
a string, not YAML 1.1's boolean).

Used by the `ci-efficiency` skill in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
