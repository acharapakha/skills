---

name: evidence-discipline
description: Evidence trail for every claim and decision. Use when a user message carries requirements, decisions or answers; before stating anything as fact; when correcting an earlier claim; when proposing or settling a suggestion.
---

# Evidence discipline

The user's words are the authority. Agents drift when they paraphrase, so the
trail keeps **verbatim** citations and a ledger where every claim, decision and
suggestion carries its **evidence** and a status.

The tool is `@acharapakha/ledger`. Run it as
`npx -y @acharapakha/ledger@0.1.0 <command>`; `--help` lists the options.
Paths default to `docs/evidence/ledger.md` and `docs/evidence/citations/`; use
the project's paths if its instructions name others. If the ledger file does not
exist yet, create it from [ledger-template.md](ledger-template.md).

## Steps

1. **Cite.** For each user message that carries a requirement, decision,
   answer or correction, store it **verbatim**, typos included. Pipe it through
   a quoted heredoc so the shell changes nothing:

   ```bash
   npx -y @acharapakha/ledger@0.1.0 cite --context "answers: <the question>" <<'MSG'
   <the message, exactly>
   MSG
   ```

   Short answers ("yes", "2") need `--context` naming what they answer. Done
   when the message has a `U-` ID.

2. **Check, then claim.** Before you present something as fact, check it
   against a primary source: a command and its output, a file and line, a URL
   you read, a test result. Record it:

   ```bash
   npx -y @acharapakha/ledger@0.1.0 add --kind claim --status verified \
     --statement "<the claim>" --evidence "<command → output, file:line, URL>"
   ```

   - **Reported:** a source someone else read (a research agent, a doc you didn't open) is `reported`.
   - **UNVERIFIED:** when you cannot check something now, record it as `unverified` with `--verify-by "<what would verify it>"`, and write **UNVERIFIED** beside it wherever it appears.
   - **Interpretations:** your reading of an ambiguous quote is `--kind interpretation`, linked to its `U-` ID, and stays separate from the quote.

3. **Decide.** When the user settles something, add `--kind decision` with the
   `U-` ID as evidence. A requirement becomes confirmed only when it traces to
   such a citation; if a requirement and its quote disagree, the quote wins.

4. **Suggest.** Your proposals are `--kind suggestion` (they start `pending`).
   When the user answers, `resolve <S-ID> accepted|rejected --by <D- or U- ID>`.

5. **Correct by superseding.** The ledger is append-only. To fix an entry,
   add a new one with `--supersedes <ID>` that says what changed and why.
   `query` hides superseded entries.

## Done

- Every substantive user message in the session has a `U-` ID.
- Every factual claim in your reply has a ledger ID or is marked **UNVERIFIED** with what would verify it.
- `npx -y @acharapakha/ledger@0.1.0 query --status pending` and `--status unverified` show nothing you left open by accident.
