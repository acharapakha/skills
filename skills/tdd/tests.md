# Good and bad tests

Examples use Vitest syntax; write them in the repo's own runner. All are
strictly typed: no `any`, no casts.

## Through the module's interface

```typescript
// cart.ts exports: createCart, checkout. Nothing else is a seam.
import { expect, test } from "vitest";
import { checkout, createCart, type PaymentMethod } from "./cart.ts";

const card: PaymentMethod = { kind: "card", token: "tok_test" };

// GOOD
// Why: a valid cart is the one path that takes money; it must end confirmed.
test("a cart with items checks out as confirmed", async () => {
  const cart = createCart();
  cart.add({ sku: "A1", priceCents: 1500, quantity: 1 });
  const result = await checkout(cart, card);
  expect(result.status).toBe("confirmed");
});
```

```typescript
// BAD: coupled to internals. Breaks when checkout stops calling
// paymentService.process, though callers see no change.
test("checkout calls paymentService.process", async () => {
  const process = vi.spyOn(paymentService, "process");
  await checkout(cart, card);
  expect(process).toHaveBeenCalledWith(1500);
});
```

```typescript
// BAD: verifies through a side channel instead of the interface.
test("createUser saves to database", async () => {
  await createUser({ name: "Alice" });
  const row = await db.query("SELECT * FROM users WHERE name = ?", ["Alice"]);
  expect(row).toBeDefined();
});

// GOOD
// Why: a created user must be retrievable; that is the whole contract of createUser.
test("a created user can be fetched by id", async () => {
  const user = await createUser({ name: "Alice" });
  expect((await getUser(user.id))?.name).toBe("Alice");
});
```

## Through a state machine's events

The seam is the transition function: state and event in, next state out.

```typescript
// order.ts
export type OrderState =
  | { readonly tag: "draft"; readonly items: number }
  | { readonly tag: "paid"; readonly receipt: string }
  | { readonly tag: "cancelled" };

export type OrderEvent = { readonly type: "pay"; readonly receipt: string } | { readonly type: "cancel" };

export class InvalidTransition extends Error {}

export function transition(state: OrderState, event: OrderEvent): OrderState {
  switch (state.tag) {
    case "draft":
      if (event.type === "pay" && state.items > 0) return { tag: "paid", receipt: event.receipt };
      if (event.type === "cancel") return { tag: "cancelled" };
      break;
    case "paid":
    case "cancelled":
      break;
  }
  throw new InvalidTransition(`${state.tag} does not accept ${event.type}`);
}
```

```typescript
import { expect, test } from "vitest";
import { InvalidTransition, transition } from "./order.ts";

// Why: paying is the transition that takes money; a draft with items must become paid.
test("draft with items + pay -> paid with the receipt", () => {
  expect(transition({ tag: "draft", items: 2 }, { type: "pay", receipt: "r1" })).toEqual({
    tag: "paid",
    receipt: "r1",
  });
});

// Why: a paid order must never be cancelled silently; the refusal is part of the contract.
test("paid + cancel is refused with a clear error", () => {
  expect(() => transition({ tag: "paid", receipt: "r1" }, { type: "cancel" })).toThrow(InvalidTransition);
});
```

One test per transition the spec names, plus one for a refused event when
refusal is part of the contract. Not one per state × event pair: the
`switch` and the explicit throw already make every other pair fail clearly.

## Tautological tests

```typescript
// BAD: the expected value is computed the way the code computes it.
test("total sums line items", () => {
  const items = [{ priceCents: 1000 }, { priceCents: 500 }];
  expect(total(items)).toBe(items.reduce((sum, i) => sum + i.priceCents, 0));
});

// GOOD
// Why: the total is what the customer is charged; it must equal the known sum.
test("total of 10.00 and 5.00 is 15.00", () => {
  expect(total([{ priceCents: 1000 }, { priceCents: 500 }])).toBe(1500);
});
```

## Typed fixtures

```typescript
// A typed builder: defaults that satisfy the type, overrides per test.
function order(overrides: Partial<Order> = {}): Order {
  return { id: "o1", items: [], status: "draft", ...overrides };
}
```

When a test needs deliberately invalid input at a trust boundary, give it the
boundary's real input type (`unknown`, a raw string, a JSON body), not a cast
of a domain type.
