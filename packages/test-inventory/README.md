# @acharapakha/test-inventory

Lists every test in a JS/TS repo with what a test audit needs:

- each test's line, name and the comment directly above it (its
  justification), marked `present`, `empty` (e.g. `// Why:` alone) or
  `missing`;
- each file's runner (`node:test`, Vitest, Jest, Bun) and environment (node,
  jsdom, happy-dom, ...), with the source of each: a pragma line, the nearest
  config file and line, or the runner's default;
- the lines that signal DOM use, mocks of relative modules, spies, call-count
  assertions and relative imports.

It reads files only, never runs them, does not follow symlinks, and skips
`node_modules`, build output and dot folders. Output is deterministic.

```bash
npx -y @acharapakha/test-inventory@0.1.0 [dir] [--format json|md] [--require-justification]
```

`--require-justification` exits 1 and names every test whose justification is
missing or empty, so a repo can enforce justifications in CI.

Limits: the scan is line-based. A test is a line that starts with `test(` or
`it(` (with modifiers such as `.skip` or `.each(...)`); a name that is not a
string literal on that line is reported as `null`. Signals are line matches
and can hit fixture strings: each is a lead to read, not a verdict. Vitest `projects` or
`environmentMatchGlobs` setups are reported as `unresolved`. Python test files
are listed under `skipped`.

Used by the `test-audit` and `tdd` skills in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
