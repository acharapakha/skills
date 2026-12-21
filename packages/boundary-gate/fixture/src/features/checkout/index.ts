import { invoiceLine } from "../../domains/billing/index.ts";
import { placeOrder } from "../../domains/ordering/index.ts";

export function checkout(item: string, cents: number): string {
  const order = placeOrder(item, cents);
  return invoiceLine(order.item, order.cents);
}
