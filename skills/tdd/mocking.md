# Mocking

Mock only at **system boundaries**, the edges your code does not own:

- external APIs (payments, email, other teams' services);
- time and randomness;
- sometimes the file system or a database, when a real local one is too slow
  or cannot be made deterministic.

Never mock your own modules or internal collaborators: test through their
interface instead. Prefer a real, local dependency (a temp folder, an
in-memory or containerised database) to a mock when it is fast enough; that
removes mock drift.

## Design boundaries to be substitutable

**Pass the dependency in.** The seam then takes a typed port, and a test
passes a fake that satisfies the same type.

```typescript
export interface PaymentClient {
  charge(amountCents: number): Promise<{ readonly id: string; readonly status: "ok" | "declined" }>;
}

// Easy to substitute: the client is a parameter.
export async function processPayment(order: Order, payments: PaymentClient): Promise<string> {
  const result = await payments.charge(order.totalCents);
  if (result.status === "declined") throw new PaymentDeclined(order.id);
  return result.id;
}

// Hard to substitute: the client is built inside from the environment.
export async function processPaymentHard(order: Order): Promise<string> {
  const client = new VendorClient(process.env.PAYMENT_KEY);
  return (await client.charge(order.totalCents)).id;
}
```

**One function per operation**, not one generic fetcher, so each fake
returns one typed shape and needs no branching.

```typescript
// GOOD: each operation is typed and faked on its own.
export interface UsersApi {
  getUser(id: string): Promise<User>;
  listOrders(userId: string): Promise<readonly Order[]>;
}

// BAD: the fake must branch on the URL, and every result is untyped.
export interface GenericApi {
  fetch(path: string, init?: RequestInit): Promise<unknown>;
}
```

## Keep fakes honest

A fake's behaviour comes from an independent source of truth: a recorded
response, the vendor's documented errors, or the client's own types. Type the
fake as the port (`const payments: PaymentClient = { ... }`) so the compiler
rejects a shape the real client cannot return.
