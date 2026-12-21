# @acharapakha/ledger

Keeps an evidence trail as plain Markdown:

- **Citations:** user messages, stored verbatim, one file per day (`citations/YYYY-MM-DD.md`), each under a `### U-YYYYMMDD-NN` heading.
- **Ledger:** one Markdown table per entry kind (decisions `D-`, interpretations `I-`, claims `C-`, suggestions `S-`), each row `| ID | statement | evidence | status |`.

The CLI enforces the lifecycle:

- **Append-only:** claims, interpretations and decisions are never edited. A later entry with `--supersedes` replaces them.
- **Suggestions:** they start `pending` and move once, to `accepted` or `rejected`.
- **Unverified claims:** they must say what would verify them (`--verify-by`).
- **Evidence:** every entry needs it.

```bash
echo "the user's message" | npx -y @acharapakha/ledger@0.1.0 cite
npx -y @acharapakha/ledger@0.1.0 add --kind claim --statement "…" --evidence "command output" --status verified
npx -y @acharapakha/ledger@0.1.0 query --status unverified
npx -y @acharapakha/ledger@0.1.0 --help
```

Paths default to `docs/evidence/ledger.md` and `docs/evidence/citations/`; override them with `--ledger` and `--citations`.
The ledger file must already contain a table for the kind you add.
