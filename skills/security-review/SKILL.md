---

name: security-review
description: Security review of a repo or a change, run as scanners first, then judgment, with every finding triaged and tracked. Use when reviewing a PR or diff for security, auditing a repo or its CI workflows, adding or updating dependencies or GitHub Actions, or setting up scheduled security scans.
---

# Security review

Security is a keystone: a change is not done while it has an untriaged
security finding. **Scanners** do the deterministic part; **judgment** covers
what no scanner sees; **triage** proves each candidate before it is reported.
A finding that survives triage is **tracked** like a work item until it is
fixed or its risk is accepted by the user.

The review orchestrates Trail of Bits' security skills rather than copying
them. They are installed as they are and invoked by name; if one cannot be
installed, run the matching scanner from [scanners.md](scanners.md) directly
and say so in the report.

## Finding lifecycle

Each finding is in exactly one state, and only these moves exist:

- `candidate` → `confirmed` | `false-positive` (triage, step 5)
- `confirmed` → `tracked` (step 6)
- `tracked` → `fixed` | `accepted` (`accepted` only by the user's decision)

A `candidate` never reaches a report. A `false-positive` keeps its reason, so
the next run does not triage it again.

## Steps

1. **Scope.** Name the target: a diff (base and head commits) or a whole repo
   at a commit (`git rev-parse HEAD`). Profile the repo with the repo-ingest
   skill: its languages, package manager, CI and any security config already
   in it (`.gitleaks.toml`, `.semgrep.yml`, `zizmor.yml`, `.github/codeql/`,
   Dependabot, `SECURITY.md`). Done when the scope and commit are written
   down and every security config file in the repo is listed.

2. **Install the orchestrated skills** from the `trailofbits/skills`
   marketplace (Claude Code shown; Codex uses `codex plugin marketplace add`
   and `codex plugin add <name>@trailofbits`):

   ```bash
   claude plugin marketplace add trailofbits/skills
   claude plugin install static-analysis@trailofbits          # semgrep, codeql, sarif-parsing
   claude plugin install supply-chain-risk-auditor@trailofbits
   claude plugin install differential-review@trailofbits
   claude plugin install agentic-actions-auditor@trailofbits
   claude plugin install fp-check@trailofbits
   ```

   Done when each is installed, or its absence is noted with the scanner
   fallback you will use instead. If neither can run, that is a **gap**.

3. **Scan.** Run every scanner category in [scanners.md](scanners.md) that
   applies to the scope: secrets, dependencies, GitHub Actions and repo
   settings, static analysis, IaC. Each runs at its latest release, resolved
   and recorded at run start, with the repo's own config first. For static
   analysis use the `semgrep` skill (and `codeql` for a whole-repo or
   scheduled run); for a diff, the `differential-review` skill drives the
   review of the changed code. Then run every
   [extension](#extension-points) the repo or team declares. Every result
   becomes a `candidate`. Done when each category and extension has run, has
   a written reason it does not apply (no IaC files, for example), or is a
   **gap**; and the tool name and version sit beside each result. A **gap**
   is a scanner or skill that should run but cannot (not installable, no
   network, unsupported language): it is reported as a `confirmed` finding
   in step 6, with what it leaves unseen as its reachability, never skipped
   silently.

4. **Judge.** Read the code at each trust boundary yourself; scanners miss
   these. Walk every area below and add a `candidate` for each weakness:
   - **Trust boundaries and input validation:** where data from users, the
     network, files, other services, CI events or LLM output enters; that it
     is parsed into typed values at the boundary and rejected when invalid.
   - **Authn and authz:** every entry point checks who is calling and whether
     they may act on this resource; deny is the default.
   - **Injection:** shell, SQL, path, template, regex, HTML and GitHub
     expression (`${{ }}` in `run:`) sinks reached by input from a boundary.
     Arguments go as arrays or env vars, never spliced into a string.
   - **Secrets:** none in code, logs, errors, artifacts or caches; least
     scope; `persist-credentials: false` on checkouts that do not push.
   - **Supply chain:** direct dependencies pinned by lockfile, on their latest
     version, free of advisories, without surprise install scripts (the
     `supply-chain-risk-auditor` skill). Actions pinned to a full commit SHA
     with a version comment; workflow `permissions` least per job;
     `pull_request_target` and `workflow_run` never check out or run PR code
     with a write token or secrets; caches written by PR code never feed a
     privileged job.
   - **Agentic risks:** untrusted content (issues, PR text, web pages, files,
     tool output) reaching an agent is prompt injection: what can that agent
     then do? Tools and permissions are least for the task, write and network
     access are gated, and secrets stay outside its reach. For workflows that
     run AI agents, use the `agentic-actions-auditor` skill.

   Done when each area has either candidates or a one-line note of what you
   checked and found sound, with file:line.

5. **Triage.** Prove or refute every `candidate` with the `fp-check` skill:
   trace the **exploit path** from a source an attacker controls to the sink,
   through every guard on the way. Mark it `confirmed` only with a concrete
   path or a reproduction; mark it `false-positive` with the guard or fact
   that blocks it (file:line). Then set the severity:
   - **critical:** reachable by an unauthenticated outsider; code execution,
     secret theft or a write to the default branch or a release.
   - **high:** reachable with a realistic precondition (a contributor
     account, a fork PR, a specific config).
   - **medium:** a missing layer of defence with a plausible path.
   - **low:** hardening with no path today.

   Done when no `candidate` is left.

6. **Report and track.** Each `confirmed` finding has: severity, title,
   file:line, the exploit path or why it is reachable, the fix (the smallest
   change that closes the path, per the least-change skill), and the evidence
   (scanner rule and version, or the trace). Log it with the
   evidence-discipline skill as a `verified` claim, and its fix as a
   `suggestion`. Open a work item per finding, or per group with one fix,
   that cites the ledger ID; the finding is now `tracked`. List the
   false positives with their reason at the end of the report. Done when
   every confirmed finding has a ledger ID and a work item, sorted by
   severity.

## Extension points

The scanners and skills above are the baseline. A team adds to them, or
replaces one with its own equivalent, at these points; the repo declares
them (in its security config, `SECURITY.md` or agent docs), and step 1 lists
them:

- **An extra or replacement scanner per category:** secrets, dependencies,
  static analysis, CI workflows, repo settings, IaC. It follows the same
  rules as the baseline in [scanners.md](scanners.md): repo config first,
  latest release recorded, downloads verified, never runs repo code.
- **Custom rules:** the repo's own semgrep rules (`.semgrep.yml`,
  `.semgrep/`), CodeQL query packs and data-extension models for its own
  sources and sinks, gitleaks rules for its own token formats.
- **Organisation policies:** required settings, banned dependencies or
  licences, allowed actions, severity overrides. A policy breach is a
  `candidate` like any scanner result.
- **Further review skills:** deeper or domain-specific reviews (for example
  Trail of Bits' `sharp-edges` or `insecure-defaults`, or a language-specific
  review), run in step 3 or 4 where they apply.

Every extension's results enter the same finding lifecycle and severity
scale, and an extension that cannot run is a gap.

## Scheduled scans

Each project runs this review as a recurring job (weekly, and when a new
advisory names one of its dependencies), not only on changes. The job runs
step 3 on the default branch at full depth (CodeQL, online Actions audits,
the whole lockfile), drops results that match a `tracked` or
`false-positive` finding by fingerprint (rule, path and the flagged line's
content), and opens a work item per new result for steps 5 and 6. The job
itself is built in the project's scheduler, not in this skill.

## Done

- The scope, commit and every scanner's name and version are recorded.
- Each scanner category, extension and judgment area has results, a
  reason it does not apply, or a reported gap.
- No `candidate` remains: each is `confirmed` with an exploit path or
  `false-positive` with its blocking fact.
- Each confirmed finding has severity, file:line, reachability, fix, a ledger
  ID and a work item.
