# Agent instructions

Git hooks (`scripts/git-hooks.ts`, entered by `pnpm install`, Git 2.54 or newer) run Biome on the staged files before a commit, writing corrections except to partly staged files (those are checked as they are on disk), and `turbo run typecheck` before a push of a branch. Without installed dependencies they check nothing.
