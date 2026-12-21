export type Order = { readonly item: string; readonly cents: number };

export function placeOrder(item: string, cents: number): Order {
  return { item, cents };
}
