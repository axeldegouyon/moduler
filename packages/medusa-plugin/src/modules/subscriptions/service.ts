import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { lockKey, sql } from "../../lib/sql";
import { addDays, nextChargeAttempt } from "./domain/renewal";
import { Subscription, SubscriptionRenewal } from "./models";

export type SubscriptionRecord = InferTypeOf<typeof Subscription>;
export type RenewalRecord = InferTypeOf<typeof SubscriptionRenewal>;

/** How long a claimed renewal stays reserved if its worker stops. Another attempt waits longer. */
const LEASE_MS = 15 * 60_000;

/** Subscriptions and their renewals. */
export default class SubscriptionsModuleService extends MedusaService({
  Subscription,
  SubscriptionRenewal,
}) {
  /**
   * Open the renewals that are close enough to be announced or charged.
   *
   * @param until The last renewal date to open.
   * @param sharedContext Medusa's transaction context.
   * @returns The ids of the renewals opened now.
   */
  @InjectTransactionManager()
  async openRenewals(
    until: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string[]> {
    const due = await this.listSubscriptions(
      { status: "ACTIVE", next_renewal_on: { $lte: until } },
      { relations: ["renewals"] },
      sharedContext,
    );
    const missing = due.filter(
      (subscription) =>
        !subscription.renewals.some(
          (renewal) => renewal.renewal_on === subscription.next_renewal_on,
        ),
    );
    if (missing.length === 0) return [];
    for (const { id } of missing) await lockKey(sharedContext, `subscription:${id}`);
    const known = await this.listSubscriptionRenewals(
      { subscription_id: missing.map(({ id }) => id) },
      {},
      sharedContext,
    );
    const opened = missing.filter(
      ({ id, next_renewal_on }) =>
        !known.some(
          (renewal) => renewal.subscription_id === id && renewal.renewal_on === next_renewal_on,
        ),
    );
    if (opened.length === 0) return [];
    const renewals = await this.createSubscriptionRenewals(
      opened.map((subscription) => ({
        subscription_id: subscription.id,
        renewal_on: subscription.next_renewal_on,
        amount: Number(subscription.amount),
        currency_code: subscription.currency_code,
      })),
      sharedContext,
    );
    return renewals.map((renewal) => renewal.id);
  }

  /**
   * Record that the customer was told the amount and date of a renewal.
   *
   * @param renewalId The renewal.
   * @param amount The amount announced, the only one that may be charged.
   * @param isLast Whether the customer was told that it is the last one.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async markNotified(
    renewalId: string,
    amount: number,
    isLast: boolean,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    const renewal = await this.updateSubscriptionRenewals(
      { id: renewalId, amount, notified_at: new Date() },
      sharedContext,
    );
    await this.updateSubscriptions(
      { id: renewal.subscription_id, amount, is_ending: isLast },
      sharedContext,
    );
  }

  /**
   * Reserve renewals to charge, so that two workers never charge the same one. Only a
   * renewal announced at least the notice period ago, for an active subscription, is due.
   *
   * @param settings The current day and the store's notice period.
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns The reserved renewals with their subscription.
   */
  @InjectTransactionManager()
  async claimDueRenewals(
    settings: { today: string; noticeDays: number },
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<RenewalRecord[]> {
    const noticeGiven = new Date(now.getTime() - settings.noticeDays * 86_400_000);
    const claimed = await sql<{ id: string }[]>(
      sharedContext,
      `update subscription_renewal set next_attempt_at = ?, updated_at = now()
       where id in (
         select r.id from subscription_renewal r
         join subscription s on s.id = r.subscription_id
         where r.status = 'PENDING' and s.status = 'ACTIVE'
           and r.renewal_on = s.next_renewal_on and r.renewal_on <= ?
           and r.notified_at <= ?
           and (r.next_attempt_at is null or r.next_attempt_at <= ?)
         for update of r skip locked
       ) returning id`,
      [new Date(now.getTime() + LEASE_MS), settings.today, noticeGiven, now],
    );
    if (claimed.length === 0) return [];
    return (await this.listSubscriptionRenewals(
      { id: claimed.map((row) => row.id) },
      { relations: ["subscription"] },
      sharedContext,
    )) as RenewalRecord[];
  }

  /**
   * Record a paid renewal, then plan the next one, or end the subscription when the customer was
   * told that it is the last one or the store no longer offers its interval.
   *
   * @param renewalId The renewal.
   * @param orderId The order it created.
   * @param offered The intervals the store offers for the product now, in days.
   * @param sharedContext Medusa's transaction context.
   * @returns Whether the subscription ended.
   */
  @InjectTransactionManager()
  async markRenewalPaid(
    renewalId: string,
    orderId: string,
    offered: readonly number[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    const renewal = await this.retrieveSubscriptionRenewal(renewalId, {}, sharedContext);
    if (renewal.status === "PAID") return false;
    await this.updateSubscriptionRenewals(
      {
        id: renewalId,
        status: "PAID",
        order_id: orderId,
        attempts: renewal.attempts + 1,
        next_attempt_at: null,
        last_error: null,
      },
      sharedContext,
    );
    const { is_ending, interval_days } = await this.retrieveSubscription(
      renewal.subscription_id,
      {},
      sharedContext,
    );
    if (is_ending || !offered.includes(interval_days)) {
      return this.cancelSubscription(renewal.subscription_id, sharedContext);
    }
    await this.advance(renewal.subscription_id, renewal.renewal_on, null, sharedContext);
    return false;
  }

  /**
   * Record a failed charge; the last failure pauses the subscription.
   *
   * @param renewalId The renewal.
   * @param errorCode The provider's error code, without personal data.
   * @param retry The store's retry schedule.
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns The attempts made, and whether the subscription was paused.
   */
  @InjectTransactionManager()
  async markRenewalFailed(
    renewalId: string,
    errorCode: string,
    retry: { attempts: number; overDays: number },
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ attempts: number; paused: boolean }> {
    const renewal = await this.retrieveSubscriptionRenewal(renewalId, {}, sharedContext);
    const attempts = renewal.attempts + 1;
    const next = nextChargeAttempt(attempts, retry, now);
    await this.updateSubscriptionRenewals(
      {
        id: renewalId,
        attempts,
        status: next ? "PENDING" : "FAILED",
        next_attempt_at: next,
        last_error: errorCode,
      },
      sharedContext,
    );
    if (!next) {
      // The customer may have cancelled while the card was charged.
      await this.updateSubscriptions(
        {
          selector: { id: renewal.subscription_id, status: "ACTIVE" },
          data: { status: "PAUSED" },
        },
        sharedContext,
      );
    }
    return { attempts, paused: !next };
  }

  /**
   * Postpone a renewal that cannot be fulfilled; nothing is charged.
   *
   * @param renewalId The renewal.
   * @param days How many days later to try again, with a new notice.
   * @param sharedContext Medusa's transaction context.
   * @returns The new renewal date.
   */
  @InjectTransactionManager()
  async postponeRenewal(
    renewalId: string,
    days: number,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string> {
    const renewal = await this.updateSubscriptionRenewals(
      { id: renewalId, status: "POSTPONED", next_attempt_at: null },
      sharedContext,
    );
    return this.advance(renewal.subscription_id, renewal.renewal_on, days, sharedContext);
  }

  /**
   * Skip the next renewal at the customer's request.
   *
   * @param subscriptionId The subscription.
   * @param sharedContext Medusa's transaction context.
   * @returns The date of the renewal after it.
   * @throws {MedusaError} If the subscription is not active, or its charge has started.
   */
  @InjectTransactionManager()
  async skipNextRenewal(
    subscriptionId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string> {
    await lockKey(sharedContext, `subscription:${subscriptionId}`);
    const subscription = await this.retrieveSubscription(subscriptionId, {}, sharedContext);
    if (subscription.status !== "ACTIVE") {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The subscription is not active");
    }
    const renewalOn = subscription.next_renewal_on;
    const [renewal] = await this.listSubscriptionRenewals(
      { subscription_id: subscriptionId, renewal_on: renewalOn },
      {},
      sharedContext,
    );
    if (!renewal) {
      await this.createSubscriptionRenewals(
        {
          subscription_id: subscriptionId,
          renewal_on: renewalOn,
          status: "SKIPPED",
          amount: Number(subscription.amount),
          currency_code: subscription.currency_code,
        },
        sharedContext,
      );
    } else if (isBeingCharged(renewal.next_attempt_at)) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This renewal is being charged");
    } else {
      await this.updateSubscriptionRenewals(
        { id: renewal.id, status: "SKIPPED", next_attempt_at: null },
        sharedContext,
      );
    }
    return this.advance(subscriptionId, renewalOn, null, sharedContext);
  }

  /**
   * Cancel a subscription, which stops every future charge.
   *
   * @param subscriptionId The subscription.
   * @param sharedContext Medusa's transaction context.
   * @returns False when it was already cancelled.
   */
  @InjectTransactionManager()
  async cancelSubscription(
    subscriptionId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    const rows = await sql<unknown[]>(
      sharedContext,
      `update subscription set status = 'CANCELLED', cancelled_at = now(), updated_at = now()
       where id = ? and status <> 'CANCELLED' returning id`,
      [subscriptionId],
    );
    return rows.length > 0;
  }

  /**
   * Move a subscription to its next renewal date.
   *
   * @param subscriptionId The subscription.
   * @param from The renewal date that is settled.
   * @param days Days to add, or null for the subscription's interval.
   * @param sharedContext The running transaction.
   * @returns The next renewal date.
   */
  private async advance(
    subscriptionId: string,
    from: string,
    days: number | null,
    sharedContext: Context,
  ): Promise<string> {
    const subscription = await this.retrieveSubscription(subscriptionId, {}, sharedContext);
    const next = addDays(from, days ?? subscription.interval_days);
    await this.updateSubscriptions({ id: subscriptionId, next_renewal_on: next }, sharedContext);
    return next;
  }
}

/**
 * Tell a renewal that a worker has reserved from one that waits for its next attempt.
 *
 * @param nextAttemptAt When the renewal can be charged again.
 * @returns True while a worker may be charging it.
 */
function isBeingCharged(nextAttemptAt: Date | null): boolean {
  const wait = nextAttemptAt ? nextAttemptAt.getTime() - Date.now() : 0;
  return wait > 0 && wait <= LEASE_MS;
}
