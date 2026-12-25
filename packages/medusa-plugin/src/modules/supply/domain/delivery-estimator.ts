import type { DayRange } from "@modulerjs/config";

export interface DateRange {
  /** ISO dates, without a time. */
  from: string;
  to: string;
}

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Add working days (Monday to Friday) to a date.
 *
 * @param start The first day, not counted.
 * @param workingDays How many working days to add.
 * @returns The resulting date, at midnight UTC.
 */
export function addWorkingDays(start: Date, workingDays: number): Date {
  const date = new Date(`${isoDate(start)}T00:00:00Z`);
  let remaining = workingDays;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }
  return date;
}

/**
 * Estimate when an order placed on a given day is delivered.
 *
 * @param orderedAt The day of the order.
 * @param rate The supplier's handling and transit times.
 * @returns The first and last expected delivery dates.
 */
export function estimateDelivery(
  orderedAt: Date,
  rate: { handlingDays: DayRange; transitDays: DayRange },
): DateRange {
  return {
    from: isoDate(addWorkingDays(orderedAt, rate.handlingDays.min + rate.transitDays.min)),
    to: isoDate(addWorkingDays(orderedAt, rate.handlingDays.max + rate.transitDays.max)),
  };
}
