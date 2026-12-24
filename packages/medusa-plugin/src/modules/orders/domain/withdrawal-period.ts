const DAY_MS = 86_400_000;

/**
 * Tell whether an order can still be withdrawn from: from the order until the end of the
 * store's window, which starts at delivery.
 *
 * @param deliveredAt When the last parcel was delivered, or null while on its way.
 * @param windowDays The store's window, 14 days at least.
 * @param now The current time.
 * @returns True while the period is open; its last day counts in full.
 */
export function isWithdrawalOpen(deliveredAt: Date | null, windowDays: number, now: Date): boolean {
  if (!deliveredAt) return true;
  const deliveryDay = Date.parse(`${deliveredAt.toISOString().slice(0, 10)}T00:00:00Z`);
  return now.getTime() < deliveryDay + (windowDays + 1) * DAY_MS;
}
