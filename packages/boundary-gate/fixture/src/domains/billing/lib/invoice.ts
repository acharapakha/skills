import { formatCents } from "../../../modules/money/index.ts";

export function invoiceLine(label: string, cents: number): string {
  return `${label}: ${formatCents(cents)}`;
}
