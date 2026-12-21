# tools

Deterministic tools that agent skills call, published as `@acharapakha/*`
packages on npm. Skills pin an exact version, e.g. `npx -y @acharapakha/ledger@0.1.0`.

| Package                                  | What it does                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| [`@acharapakha/ledger`](packages/ledger) | Verbatim citation store and append-only evidence ledger, kept as Markdown. |

Tools used by only one skill live in that skill's folder in
[acharapakha/skills](https://github.com/acharapakha/skills) instead.

## Develop

Node 26 (`.nvmrc`) and pnpm. `pnpm install`, then `pnpm run typecheck`, `pnpm test`, `pnpm run build`.

## License

MIT, see [LICENSE](LICENSE).
