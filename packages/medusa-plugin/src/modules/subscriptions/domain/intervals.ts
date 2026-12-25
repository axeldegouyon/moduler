import { MedusaError } from "@medusajs/framework/utils";

/**
 * Refuse intervals that leave no time to announce each charge.
 *
 * @param intervalsDays The intervals of a product, in days.
 * @param noticeDays How long before a charge the customer is told.
 * @throws {MedusaError} If an interval is not longer than the notice.
 */
export function assertLeavesNotice(intervalsDays: readonly number[], noticeDays: number): void {
  if (intervalsDays.every((days) => days > noticeDays)) return;
  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    `A subscription interval must be longer than the notice of ${noticeDays} days`,
  );
}
