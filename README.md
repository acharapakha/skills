# skills

Agent skills for evidence-driven engineering: clarifying requirements,
state modeling, domain boundaries, least change, TDD, review, security and UX.

## Install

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
- Tools used by one skill live in `skills/<name>/scripts/`. Shared tools are
  published from [acharapakha/tools](https://github.com/acharapakha/tools) as
  `@acharapakha/*` packages and called with an exact version.

## License

MIT, see [LICENSE](LICENSE), **except** any skill folder that contains its own
`LICENSE` file: that skill is under the licence in that file (for example,
adaptations of Trail of Bits skills are CC-BY-SA-4.0). Attribution for adapted
skills is kept in each skill's frontmatter.
