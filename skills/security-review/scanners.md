# Scanners

How to run each scanner category of the security review deterministically.
The rules apply to all of them:

- **Repo config first.** If the repo already runs a scanner (in CI, a
  pre-commit hook or a script), run that exact command and config. The
  commands below are the fallback for what the repo does not cover.
- **Latest release, pinned for the run.** Resolve the latest version once at
  run start and record it, then run that exact version, never a floating
  `latest`. For tools released on GitHub:
  `gh release view --repo <owner>/<repo> --json tagName -q .tagName`; for npm:
  `pnpm view <pkg> version`.
- **Verify what you download.** Check a binary against the release's
  checksums file (`shasum -a 256 -c`) or its attestation
  (`gh attestation verify <file> --repo <owner>/<repo>`) before running it.
  Keep downloads outside the repo.
- **Read, never run.** Scanners read files; nothing here runs the target
  repo's code or install scripts. Write machine output (SARIF or JSON) outside
  the repo, and keep the tool name and version beside it.

| Category        | Repo config to look for                                  | Tool (GitHub repo)                                                 |
| --------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| Secrets         | `.gitleaks.toml`, `.gitleaksignore`                      | gitleaks (`gitleaks/gitleaks`)                                     |
| Dependencies    | lockfile, audit settings in CI                           | the package manager's audit; osv-scanner (`google/osv-scanner`)    |
| GitHub Actions  | `zizmor.yml`, `.github/actionlint.yaml`                  | zizmor (`zizmorcore/zizmor`), actionlint (`rhysd/actionlint`)      |
| Repo settings   | none: read through `gh api`                              | `gh`                                                               |
| Static analysis | `.semgrep.yml`, `.semgrep/`, `.github/codeql/`           | semgrep (`semgrep/semgrep`), CodeQL (`github/codeql-cli-binaries`) |
| IaC             | Terraform, Kubernetes, Helm, Dockerfiles, `.trivyignore` | trivy (`aquasecurity/trivy`)                                       |

## Secrets

```bash
gitleaks git --redact --report-format sarif --report-path "$OUT/gitleaks-history.sarif" .
gitleaks dir --redact --report-format sarif --report-path "$OUT/gitleaks-tree.sarif" .
```

`git` scans the whole history, `dir` the working tree including uncommitted
files. `--redact` keeps secrets out of logs. A real leaked secret is
critical until it is **rotated**: deleting it from the tree leaves it in
history.

## Dependencies

The repo's own package manager first, at the level CI uses:

- pnpm: `pnpm audit --audit-level low` and `pnpm outdated -r`
- npm: `npm audit` and `npm outdated`
- Python: `uvx pip-audit@<version>` against the lock or requirements file
- Rust: `cargo audit`; Go: `govulncheck ./...`

For ecosystems without one, or as a cross-check:
`osv-scanner scan source -r .`. Judge what advisories miss (abandoned
upstreams, new maintainers, install scripts) with the
`supply-chain-risk-auditor` skill.

## GitHub Actions

```bash
GH_TOKEN="$(gh auth token)" zizmor --format sarif . > "$OUT/zizmor.sarif"
actionlint
```

zizmor runs its online audits (known-vulnerable actions, impostor commits)
only with a token; without network, add `--offline` and say so. Triage its
`template-injection` results by where the expression's value comes from:
event fields a stranger writes (titles, bodies, branch names) are exposed;
values derived from files in a PR are exposed only as far as the job's
token and secrets reach.

## Repo settings

Read-only `gh api` calls, for repos on GitHub:

```bash
gh api repos/<owner>/<repo>/actions/permissions/workflow   # default token: read
gh api repos/<owner>/<repo>/actions/permissions            # allowed actions, SHA pinning
gh api repos/<owner>/<repo>/actions/permissions/fork-pr-contributor-approval
gh api repos/<owner>/<repo> --jq .security_and_analysis    # secret scanning, push protection
gh api repos/<owner>/<repo>/rules/branches/<default-branch> # required checks, reviews
```

## Static analysis

Through the `semgrep` skill (Trail of Bits `static-analysis` plugin), or
directly, with the repo's rules first and registry rulesets for its
languages after:

```bash
uvx semgrep@<version> scan --metrics off --config <repo rules or p/<language>> \
  --config p/github-actions --config p/secrets --sarif --output "$OUT/semgrep.sarif" .
```

CodeQL (the `codeql` skill) builds a database and tracks data flow across
files; it is slower, so it belongs in the scheduled scan and in reviews of
security-sensitive code, not every diff.

## IaC

Only when the repo has infrastructure files:

```bash
trivy config --format sarif --output "$OUT/trivy-config.sarif" .
```
