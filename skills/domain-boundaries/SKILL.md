---

name: domain-boundaries
description: Decide whether a piece of code is a domain, a feature or a module, and write its charter (what it is, why, its boundary, its public interface). Use when designing or restructuring code, when adding a domain, feature or module, when placing a cross-cutting concern such as permissions, and before changing code that has a charter.
metadata: { adapted-from: "mattpocock/skills skills/engineering/domain-modeling and skills/engineering/codebase-design (MIT, commit 6634aff3416b6cd9cc6ac825ab68349096ff35eb)" }
---

# Domain boundaries

Code is built from three kinds of **unit**, each with a written **charter**
that guides design, review and every later change:

- **Domain**: one area of the business and its rules (ordering, billing). It
  owns its language, data and state. Domains are **isolated**: a domain never
  imports another domain.
- **Feature**: a use case or flow that **composes** domains (checkout uses
  ordering and billing). Features hold the orchestration; domains stay unaware
  of them.
- **Module**: a black-box building block behind a small interface (money
  formatting, a retry policy, a database client). Third-party dependencies
  count as modules. Modules never import domains or features.

A unit's **boundary** is the line between its public **interface** (its entry
points: everything a caller must know, including invariants, error modes and
ordering) and its private implementation. Callers and tests cross only the
interface. The boundary-enforcement skill turns charters into a lint gate.

## Deciding the kind

Ask in order; the first yes decides.

1. **Does it hold business rules and language of its own**, with data or state
   it owns, that would make sense to a domain expert? → **Domain.**
2. **Does it serve one use case or flow** by calling several domains in order?
   → **Feature.**
3. **Is it a mechanism** that knows no business terms and could serve any
   domain? → **Module.**
4. **None fits cleanly**: the unit is doing two jobs. Split it, then ask again
   for each part.

**Cross-cutting concerns** (permissions, conditions, feature flags, audit)
are judged case by case with the same questions. For permissions:

- A role and grant model with its own rules ("an owner may transfer, a viewer
  may not") is a **domain**: it owns roles and grants.
- "May this user cancel this order?" combines the permission domain with
  ordering, so the check lives in a **feature** (or the feature passes the
  answer into the domain as data).
- A generic policy evaluator with no business terms is a **module** both use.

Its form (function, class, decorator, middleware) does not change its kind;
isolation still applies.

**Done when** every unit in scope has one kind and one sentence saying why.

## Judging an external dependency

A third-party tool, service or library is a module, but not every one earns
an abstraction in front of it. Ask in order; the first yes decides.

1. **Is the unit built around it?** Its purpose is to use this tool well (a
   CI-cost reviewer and its CI platform). → Depend **directly**: a contract
   would hide the very thing the unit is about.
2. **Do users pick among products here**, and is the unit's value the same
   whichever they pick (slicing work into tickets is not about any one
   tracker)? → Put a **contract** in front: a small typed set of operations,
   implemented by connectors outside the unit, with a local or file fallback
   where one makes sense.
3. **Is it an open, de facto standard for the job** (axe-core for
   accessibility, Playwright for driving a browser)? → Depend **directly**,
   and name the **extension points** where a team adds other tools.
4. **Otherwise** → depend **directly**, and add a contract when a second
   implementation is actually needed (the least-change skill).

Whatever the verdict, write it with a one-line reason in the unit's charter
(or the skill or package README), pin defaults to exact versions, and treat a
tool that cannot run as a reported gap, never a silent skip.

**Done when** every external dependency in scope has a verdict and a reason.

## Steps

1. **Read what exists.** Read every charter, glossary, ADR and architecture
   doc in scope, and the repo's conventions (the repo-ingest profile). If the
   repo already documents boundaries another way (a README per package, a
   glossary map), extend that format instead of adding charters beside it.
   Done when each existing boundary doc is read and noted.

2. **Map the units.** List each unit with its kind (above) and folder. Units
   of one kind share a layer folder (`src/domains/<name>`,
   `src/features/<name>`, `src/modules/<name>`, or the repo's own layout), so
   the gate can match them by path. Done when every source folder in scope
   belongs to exactly one unit or is named as shared app code.

3. **Write each charter.** One `CHARTER.md` at the unit's root, in the format
   in [CHARTER-FORMAT.md](CHARTER-FORMAT.md). Write the interface as typed
   signatures. When a unit owns state, name its states and events (the
   state-modeling approach: a typed state union and a transition function).
   Done when every unit in scope has a charter with all its sections filled
   or marked "none".

4. **Sharpen the language.** While writing, challenge every fuzzy or
   overloaded term ("account": the customer or the login?). Pick one word per
   concept, list the rejected synonyms, and test the boundary with concrete
   scenarios ("an order is half shipped and the customer cancels: which domain
   decides?"). Done when each term in a domain charter has one meaning.

5. **Check the code against the charters.** For each charter, list the
   imports that break it: a domain importing another domain, a caller
   reaching into a unit's subfolders, a module importing business code. Each
   break is either fixed (move the code to a feature, or pass data instead of
   importing) or recorded as a known violation with its reason. Done when
   every import across units is allowed by both charters or recorded.

6. **Design interfaces deep.** For a new or changed interface, apply
   [INTERFACES.md](INTERFACES.md): small surface, lots of behaviour behind it,
   tested through the interface. Done when each interface passes the deletion
   test there.

7. **Record hard decisions.** A boundary decision that is hard to reverse,
   surprising without context and the result of a real trade-off gets an ADR
   in the repo's ADR format (one paragraph is enough). ADRs are versioned:
   when a decision changes, write a new ADR and mark the old one
   "Superseded by NNNN", keeping it. Done when each such decision has an ADR.

8. **Hand off to the gate.** Run the boundary-enforcement skill so the
   charters are enforced by lint, not by review. Done when the gate passes in
   CI, or its absence is reported as a gap.

## Before changing code that has a charter

Read the charter of every unit you touch. A change that needs a new import
across units, a wider interface or a new owner for some state changes the
charter first, in the same change, with the reason.

## Done

- Every unit in scope has one kind with its reason, and a charter.
- Every import across units is allowed by the charters, or recorded.
- Hard-to-reverse boundary decisions have ADRs; none was deleted.
- The boundary gate passes in CI, or its absence is a reported gap.

## Changes from the source

- Merged `domain-modeling` (language, scenarios, ADRs) and `codebase-design`
  (deep modules) under one model of domains, features and modules, with a
  charter per unit and the rule that no domain imports another.
- Added the kind decision, including cross-cutting concerns.
- A domain's language lives in its charter; a separate glossary is used only
  where the repo already has one.
- "Boundary" is a defined term here (the source avoided it).
- Superseded ADRs are kept and marked, never deleted.
- Code examples are typed; owned state is modelled as a state union.
