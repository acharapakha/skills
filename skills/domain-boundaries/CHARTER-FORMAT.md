# Charter format

One `CHARTER.md` at the root of each domain, feature and module, short enough
to read before every change: most fit one screen. Write "none" for a section
that does not apply, so it is not mistaken for a forgotten one.

```md
# <Name> (<domain | feature | module>)

<What it is, in one or two sentences. Why it exists: the need it serves.>

## Boundary

- **Owns:** <data, state and decisions only this unit makes>
- **Does not own:** <nearby things that belong elsewhere, and where>
- **May import:** <for a domain: modules only; for a feature: the domains and
  modules it composes; for a module: other modules and packages>

## Interface

<The entry points (the unit's root files; for a package, its exact entry file,
e.g. `src/index.ts`) and their typed signatures, plus what a caller must know:
invariants, ordering, error modes, required configuration.>

## State

<For a unit that owns state: its states, events and allowed transitions, or a
pointer to the state model. Otherwise "none".>

## Language

<Domains only. One line per term: **Term**: what it is. _Avoid_: synonyms.>
```

## Example

```md
# Ordering (domain)

Receives and tracks customer orders. It exists so order rules (what may be
ordered, when an order may change) live in one place.

## Boundary

- **Owns:** orders, order lines and the order lifecycle.
- **Does not own:** prices and invoices (billing), stock (inventory).
- **May import:** modules only (`money`, `clock`).

## Interface

- `placeOrder(lines: readonly OrderLine[], now: Instant): Result<Order, PlaceError>`
- `cancel(order: Order, now: Instant): Result<Order, CancelError>`
  Fails with `"already-shipped"` once the order is shipped.

## State

`type OrderState = "placed" | "paid" | "shipped" | "cancelled"`
Events: `pay`, `ship`, `cancel`. `cancel` is accepted only in `placed` and
`paid`; any other event in a state is an explicit error.

## Language

- **Order**: a customer's request for one or more items. _Avoid_: purchase.
- **Order line**: one item and its quantity in an **Order**. _Avoid_: row.
```

## Rules

- Define what a term **is**, not what the code does with it.
- Business terms only in Language; general programming terms do not belong.
- The charter describes the boundary, not the implementation: no file layout
  below the entry points, no internal helper names.
