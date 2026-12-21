# Designing interfaces

How to shape the interface in a charter so the unit is a **deep** black box:
a lot of behaviour behind a small interface.

## Vocabulary

- **Interface**: everything a caller must know to use the unit correctly:
  types, plus invariants, ordering, error modes, configuration and
  performance. Wider than the `interface` keyword.
- **Depth**: behaviour a caller gets per unit of interface learned. **Deep**:
  small interface, much behaviour. **Shallow**: the interface is nearly as
  big as the implementation.
- **Seam**: the place where the interface sits, where behaviour can be
  swapped without editing callers.
- **Adapter**: a concrete thing that fills a seam (a database client, an
  in-memory fake).

## Tests

- **Deletion test.** Imagine deleting the unit. If its complexity reappears
  in every caller, it earns its place. If it vanishes, the unit was a
  pass-through: merge it into its caller.
- **The interface is the test surface.** Tests call the entry points, as any
  caller does, and assert on observable results. A test that must change when
  the implementation changes is testing past the interface.
- **One adapter is a hypothetical seam; two make it real.** Add a seam only
  when something actually varies across it, typically production and test.

## Shapes that test well

Accept dependencies instead of creating them, and return results instead of
mutating inputs:

```ts
type Cents = number;
interface PaymentGateway {
  charge(cents: Cents): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>;
}

// The gateway is passed in, so a test passes a fake one.
export async function payOrder(order: Order, gateway: PaymentGateway): Promise<PaidOrder | PaymentFailed> {
  /* ... */
}

// Returns the discount; the caller decides what to do with it.
export function discountFor(cart: Cart): Cents {
  /* ... */
}
```

## Dependencies by category

How a unit's dependencies are reached decides how it is tested:

1. **In-process** (pure computation, in-memory state): call it directly; no
   seam needed.
2. **Local stand-in exists** (an in-memory database, a temporary folder):
   test with the stand-in; the seam stays internal.
3. **Remote and yours** (your own services): define a port at the seam, with
   a network adapter in production and an in-memory adapter in tests.
4. **Remote and external** (third-party services): take it as an injected
   port, with a fake in tests.

A third-party package is a module: it is reached through the charter's "May
import" list like any other.

## Design it twice

For an interface that is hard to change later, sketch two or three radically
different versions (fewest entry points; most flexible; simplest common case)
before choosing, and compare them by depth, by where change concentrates, and
by seam placement. Subagents in parallel work well for this.
