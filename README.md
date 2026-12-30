<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/mark-dark.svg">
  <img src="assets/mark-light.svg" width="64" alt="Factory mark: three blocks that form an F">
</picture>

# skills

Agent skills for evidence-driven engineering, and the deterministic tools they
call. One pnpm + Turborepo monorepo.

## Install the skills

Claude Code (plugin):

```bash
claude plugin marketplace add acharapakha/skills
claude plugin install acharapakha-skills@acharapakha
```

Any agent that reads Agent Skills (e.g. Claude Code, Codex), via [skills.sh](https://skills.sh):

```bash
npx skills@latest add acharapakha/skills
```

Pick one route per agent; installing both gives you every skill twice.

## Layout

- `skills/<name>/SKILL.md`: one folder per skill. Every skill is listed in
  `.claude-plugin/plugin.json`; `pnpm run check` fails if the two drift.
- `packages/ledger`: [`@acharapakha/ledger`](packages/ledger), the verbatim citation
  store and evidence ledger, published to npm. Skills call it with an exact
  version, e.g. `npx -y @acharapakha/ledger@0.1.0`.
- `packages/repo-profile`: [`@acharapakha/repo-profile`](packages/repo-profile),
  which extracts a repo's convention profile from its config files.
- `packages/ticket-graph`: [`@acharapakha/ticket-graph`](packages/ticket-graph),
  which checks a ticket plan's blockers for errors and cycles and prints its
  parallel waves.
- `packages/statechart`: [`@acharapakha/statechart`](packages/statechart), which
  validates, simulates and draws a state machine kept as a JSON file.
- `packages/test-inventory`: [`@acharapakha/test-inventory`](packages/test-inventory),
  which lists every test with its justification, environment and audit signals.
- `packages/ci-cost`: [`@acharapakha/ci-cost`](packages/ci-cost), which estimates
  CI cost per trigger (jobs, critical path, billed minutes) from workflow files.
- `packages/contrast`: [`@acharapakha/contrast`](packages/contrast), the WCAG
  contrast ratio and AA/AAA verdicts for colour pairs, without a browser.
- `packages/skills-check`: the check above (private).
- `packages/boundary-gate`: tests the `boundary-enforcement` skill's
  dependency-cruiser config against a fixture (private).
- A tool used by only one skill lives in that skill's folder instead
  (`skills/<name>/scripts/`).

## Develop

Node 26 (`.nvmrc`) and pnpm. `pnpm install`, then `pnpm run lint`,
`pnpm run typecheck`, `pnpm run test`, `pnpm run build`, `pnpm run check`.

## License

MIT, see [LICENSE](LICENSE), **except** any skill folder that contains its own
`LICENSE` file: that skill is under the licence in that file (for example,
adaptations of Trail of Bits skills are CC-BY-SA-4.0). Attribution for adapted
skills is kept in each skill's frontmatter, and the upstream licence texts are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
