import { z } from "zod";

/** Where a product keeps its intervals, in the metadata of Medusa. */
export const SUBSCRIPTION_INTERVALS_KEY = "subscription_intervals_days";

/** The days between two deliveries that a product offers: each one once, the shortest first. */
export const subscriptionIntervalsSchema = z
  .array(z.number().int().min(1).max(3650))
  .max(20)
  .transform((intervals) => [...new Set(intervals)].sort((a, b) => a - b));

/**
 * Read how often a product can be delivered by subscription.
 *
 * @param metadata The metadata of the product, which an operator can also edit by hand.
 * @returns The intervals in days, the shortest first; empty when it has no valid subscription.
 */
export function subscriptionIntervalsOf(
  metadata: Readonly<Record<string, unknown>> | null | undefined,
): number[] {
  return subscriptionIntervalsSchema.safeParse(metadata?.[SUBSCRIPTION_INTERVALS_KEY]).data ?? [];
}
