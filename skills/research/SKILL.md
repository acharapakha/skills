---

name: research
description: Investigate a question against primary sources and write a cited report that opens with its conclusion. Use when asked to research a topic, gather docs or API facts, compare options, or delegate reading to a background agent.
license: MIT
metadata: { adapted-from: "mattpocock/skills skills/engineering/research/SKILL.md (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Research

Answer a question from **primary sources**: official docs, specs, source
code, first-party APIs, and commands you run. Every finding carries its
**source** and one of three labels:

- **verified:** you read the source in this session (a URL you opened, a
  file:line, a command and its output).
- **_reported_:** someone else read it: a subagent, a secondary write-up, a
  doc that quotes the source. Write _reported_ in italics beside it.
- **UNVERIFIED:** nobody checked it. Write **UNVERIFIED** beside it, with what
  would verify it.

Findings go into the evidence trail through the `evidence-discipline` skill
(`npx -y @acharapakha/ledger@0.1.0`).

## Steps

1. **Frame.** Write the question in one sentence, then split it into
   sub-questions, each a fact to establish or a choice to inform. Drop a
   sub-question whose answer would change nothing. Done when every
   sub-question names the answer it needs.

2. **Split the reading, if it splits cleanly.** When sub-questions are
   independent, give each to a parallel research subagent; a long job can run
   in one background agent while you keep working. Brief each one with its
   sub-question, the three labels and the rule that every finding names its
   source. What comes back is _reported_, whatever label the subagent gave
   it. Done when each sub-question has an owner: you or one subagent.

3. **Read the sources.** Follow each claim back to the source that owns it,
   not a write-up of it. Record each finding with its source as you go: the
   URL you opened, file:line, or the command with the lines of output that
   show it. Done when each sub-question has findings or is marked as not
   found, with where you looked.

4. **Check what the conclusion rests on.** For every _reported_ finding the
   conclusion depends on, open its source yourself. It becomes verified, is
   corrected, or stays _reported_ and the conclusion says it depends on it.
   Done when no load-bearing finding is _reported_ without saying so.

5. **Log.** Add each finding to the ledger with its label as the status:

   ```bash
   npx -y @acharapakha/ledger@0.1.0 add --kind claim --status verified \
     --statement "<finding>" --evidence "<URL, file:line, or command → output>"
   ```

   Use `--status reported` for _reported_ findings, and `--status unverified
   --verify-by "<what would verify it>"` for **UNVERIFIED** ones. Done when
   every finding in the report has a ledger ID.

6. **Write the report** where the repo already keeps research notes (match
   its convention; if there is none, pick a place and say where). Use the
   shape below. Done when the checks under **Done** hold.

## Report shape

```markdown
# <Topic>: <the answer in one line>

## Conclusion

<The answer and the recommendation, in a few lines. Name any *reported* or
**UNVERIFIED** finding it rests on.>

## <A heading that states a point, e.g. "Library X supports streaming since 3.2">

- <Finding> ([source](https://…)) (C-…)
- <Finding> (`src/x.ts:42`) (C-…)
- <Finding> _reported_: <who read it, where> (C-…)
- <Finding> **UNVERIFIED**: <what would verify it> (C-…)

## Open questions

- <Question>. Proposed default: <default>.

## Sources

- <URL or path>: <what was read in it>, read <date>
- _reported via_ <subagent or secondary source>: <what it covered>
```

Headings state the point ("X is the safer default"), not the topic
("Security"). The Sources section lists only what was read in this session;
anything else is listed under _reported via_.

## Done

- The report opens with its conclusion, and every heading states a point.
- Every finding has a source and one label; every **UNVERIFIED** one says
  what would verify it.
- Every subagent result is _reported_ unless you checked it yourself.
- Every finding has a ledger ID.
- The report ends with a Sources section.

## Changes from the source

The source skill starts a background agent that reads primary sources and
writes one cited Markdown file where the repo keeps notes. This version keeps
that and adds: the verified / _reported_ / **UNVERIFIED** labels, checking the
findings the conclusion rests on, parallel subagents whose results count as
_reported_, ledger entries for every finding, a conclusion-first report shape
with point-stating headings, and a closing Sources section.
