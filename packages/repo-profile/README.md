# @acharapakha/repo-profile

Extracts a repo's convention profile from its config files: language, package
manager, runtime, workspace packages, scripts, linters, formatters, type
checking, tests, build, CI, dependency updates, git hooks, commit and release
tooling, agent docs, licence and git object format.

Every finding names the file it came from. Categories with no config are listed
as `gaps`, so the caller can say where its own defaults apply. It reads config
files only, never runs repo code, and ignores symlinks that leave the repo.
Output is deterministic.

```bash
npx -y @acharapakha/repo-profile@0.1.0 [dir] [--format json|md]
```

`workspacePackages` lists package folders (from `pnpm-workspace.yaml`,
`package.json` workspaces or a Cargo workspace; `dir`, `dir/*` and `dir/**`
patterns are expanded one level). Profile each one too. Patterns it cannot
expand are listed in `unexpandedPatterns`.

TOML and YAML files are scanned for table names, simple keys and list items,
not fully parsed. JSON and JSONC (tsconfig, biome) are parsed fully, and local
`tsconfig` `extends` chains are followed.

Used by the `repo-ingest` skill in [acharapakha/skills](https://github.com/acharapakha/skills). MIT.
