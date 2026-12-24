const DAY_MS = 86_400_000;
const REFERENCE_DAYS = 30;

export interface PriceOnDay {
  day: string;
  amount: number;
  onSale: boolean;
}

/**
 * Find the lowest price of the 30 days before the current price reduction started
 * (Directive 98/6/EC, article 6a).
 *
 * @param history The recorded days of one variant in one currency, in any order.
 * @returns The price, or null when the variant is not on sale or has no earlier price.
 */
export function lowestPriorPrice(history: readonly PriceOnDay[]): number | null {
  const days = [...history].sort((a, b) => b.day.localeCompare(a.day));
  const saleDays = days.findIndex((entry) => !entry.onSale);
  // Zero: the latest day is not a sale. Below zero: nothing is known before the sale.
  if (saleDays <= 0) return null;
  const start = Date.parse(days[saleDays - 1].day);
  const before = days
    .slice(saleDays)
    .filter((entry) => Date.parse(entry.day) >= start - REFERENCE_DAYS * DAY_MS);
  return before.length > 0 ? Math.min(...before.map((entry) => entry.amount)) : null;
}
