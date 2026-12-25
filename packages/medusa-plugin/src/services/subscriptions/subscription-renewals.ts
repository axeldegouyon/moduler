import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { addDays } from "../../modules/subscriptions/domain/renewal";
import type SubscriptionsModuleService from "../../modules/subscriptions/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { EventPublisher } from "../events/event-publisher";
import type { AccountCarts } from "../payments/account-carts";
import {
  type CardPaymentResult,
  type CardPayments,
  CardRefusedError,
} from "../payments/card-payments";
import type { SavedCards } from "../payments/saved-cards";
import type { SubscriptionNotices } from "./subscription-notices";
import type { SubscriptionRecord, Subscriptions } from "./subscriptions";

const LOCK_TIMEOUT_S = 60;
const RENEWAL_KEY = "renewal_id";
/** What Stripe answers when the bank wants the customer to confirm. */
const AUTHENTICATION = "authentication_required";

type Renewal = Awaited<ReturnType<SubscriptionsModuleService["claimDueRenewals"]>>[number];

interface Dependencies {
  container: MedusaContainer;
  store: SubscriptionsModuleService;
  subscriptions: Subscriptions;
  notices: SubscriptionNotices;
  carts: AccountCarts;
  payments: CardPayments;
  cards: Pick<SavedCards, "list">;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  logger: { error(message: string, context?: object): void };
  config: Pick<StoreConfig, "subscriptions">;
}

/**
 * Announces and charges renewals. One renewal gives one charge and one order, whatever the
 * number of runs: a renewal is claimed by one run, and its cart is paid at most once.
 */
export class SubscriptionRenewals {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Announce the renewals to come, then charge those that are due.
   *
   * @param now The current time.
   */
  async run(now: Date = new Date()): Promise<void> {
    const { store, config, logger } = this.deps;
    const { noticeDays } = config.subscriptions;
    const today = now.toISOString().slice(0, 10);
    await store.openRenewals(addDays(today, noticeDays));
    const unannounced = await store.listSubscriptionRenewals(
      { status: "PENDING", notified_at: null },
      { relations: ["subscription"] },
    );
    for (const renewal of unannounced as Renewal[]) {
      const { subscription } = renewal;
      if (subscription.status !== "ACTIVE") continue;
      if (renewal.renewal_on !== subscription.next_renewal_on) continue;
      await this.guard(renewal, () => this.announce(renewal));
    }
    for (const renewal of await store.claimDueRenewals({ today, noticeDays }, now)) {
      try {
        await this.charge(renewal, now);
      } catch (error) {
        // The claim expires, so the next run tries again.
        logger.error("A renewal could not be processed", error as Error);
      }
    }
  }

  /**
   * Pay a renewal with the customer present, after a refused charge.
   *
   * @param subscription The customer's subscription.
   * @returns The order, or what the bank wants confirmed.
   * @throws {MedusaError} If nothing is due, or the card is refused.
   */
  async payNow(subscription: SubscriptionRecord): Promise<CardPaymentResult> {
    const [renewal] = (await this.deps.store.listSubscriptionRenewals(
      {
        subscription_id: subscription.id,
        renewal_on: subscription.next_renewal_on,
        status: "PENDING",
        attempts: { $gt: 0 },
      },
      { relations: ["subscription"] },
    )) as Renewal[];
    if (!renewal || subscription.status !== "ACTIVE") {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "There is nothing to pay");
    }
    return this.exclusively(renewal, () => this.pay(renewal, false));
  }

  /**
   * Charge a claimed renewal, or tell the customer why it was not.
   *
   * @param renewal The renewal.
   * @param now The current time.
   */
  private async charge(renewal: Renewal, now: Date): Promise<void> {
    await this.guard(renewal, async () => {
      try {
        await this.exclusively(renewal, async () => {
          const { total } = await this.deps.subscriptions.quote(renewal.subscription);
          if (total > Number(renewal.amount)) {
            // A higher amount is never charged before the customer was told.
            await this.announce(renewal);
            return;
          }
          const result = await this.pay(renewal, true);
          if (result.status === "CONFIRMATION_REQUIRED") {
            throw new CardRefusedError(AUTHENTICATION);
          }
        });
      } catch (error) {
        if (!(error instanceof CardRefusedError)) throw error;
        await this.refused(renewal, error.reason, now);
      }
    });
  }

  /**
   * Place the order of a renewal.
   *
   * @param renewal The renewal, held by the caller.
   * @param offSession True when the customer is absent.
   * @returns The order, or what the bank wants confirmed.
   */
  private async pay(renewal: Renewal, offSession: boolean): Promise<CardPaymentResult> {
    const { payments, carts, subscriptions, store, events, notices } = this.deps;
    const { subscription } = renewal;
    const cards = await this.deps.cards.list(subscription.customer_id);
    if (!cards.some((card) => card.id === subscription.payment_method_ref)) {
      throw new CardRefusedError("card_removed");
    }
    let cartId = await this.startedCart(renewal.id);
    if (!cartId) {
      const { unitPrice } = await subscriptions.quote(subscription);
      const cart = await carts.build({
        customerId: subscription.customer_id,
        addressId: subscription.shipping_address_id,
        items: [{ variantId: subscription.variant_id, quantity: subscription.quantity, unitPrice }],
        kind: "renewal",
        metadata: { [RENEWAL_KEY]: renewal.id },
      });
      cartId = cart.id;
    }
    const offered = await subscriptions.intervalsOf(subscription.variant_id);
    const result = await payments.pay(cartId, {
      customerId: subscription.customer_id,
      paymentMethodId: subscription.payment_method_ref,
      offSession,
    });
    if (result.status !== "PAID") return result;
    const hasEnded = await store.markRenewalPaid(renewal.id, result.orderId, offered);
    await events.publish({
      name: "subscription.renewed",
      subjectId: await notices.subjectOf(subscription.customer_id),
      customerId: subscription.customer_id,
      properties: {
        subscription_id: subscription.id,
        variant_id: subscription.variant_id,
        interval_days: subscription.interval_days,
        order_id: result.orderId,
        value: Number(renewal.amount),
        currency: renewal.currency_code,
      },
    });
    if (hasEnded) await subscriptions.announceEnd(subscription);
    return result;
  }

  /** @param renewal A renewal. Emails its items, amount and date, and records that it was told. */
  private async announce(renewal: Renewal): Promise<void> {
    const { subscriptions, notices, store } = this.deps;
    const { subscription } = renewal;
    const { total } = await subscriptions.quote(subscription);
    const offered = await subscriptions.intervalsOf(subscription.variant_id);
    // Once told that a delivery is the last one, a customer is never charged for another.
    const isLast = subscription.is_ending || !offered.includes(subscription.interval_days);
    await notices.send(
      isLast ? "subscription_last_delivery" : "subscription_renewal_notice",
      subscription,
      `${renewal.id}:${total}`,
      {
        amount: total,
        previous_amount: Number(subscription.amount),
      },
    );
    await store.markNotified(renewal.id, total, isLast);
  }

  /**
   * Handle a refused card: plan another try, or pause the subscription after the last one.
   *
   * @param renewal The renewal.
   * @param reason Why the card was refused.
   * @param now The current time.
   */
  private async refused(renewal: Renewal, reason: string, now: Date): Promise<void> {
    const { store, config, notices, events, subscriptions } = this.deps;
    const { subscription } = renewal;
    const { attempts, paused } = await store.markRenewalFailed(
      renewal.id,
      reason,
      config.subscriptions.retry,
      now,
    );
    await events.publish({
      name: "subscription.payment_failed",
      subjectId: await notices.subjectOf(subscription.customer_id),
      customerId: subscription.customer_id,
      properties: {
        subscription_id: subscription.id,
        variant_id: subscription.variant_id,
        interval_days: subscription.interval_days,
        attempt: attempts,
      },
    });
    await notices.send(
      paused ? "subscription_paused" : "subscription_payment_failed",
      subscription,
      `${renewal.id}:${attempts}`,
      { confirmation_required: reason === AUTHENTICATION },
    );
    if (paused) await subscriptions.publish(subscription, "subscription.paused");
  }

  /**
   * Postpone a renewal that cannot be delivered, without charging anything.
   *
   * @param renewal The renewal.
   * @param work What to try.
   */
  private async guard(renewal: Renewal, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (!isUnavailable(error)) throw error;
      const next = await this.deps.store.postponeRenewal(
        renewal.id,
        this.deps.config.subscriptions.postponeDays,
      );
      await this.deps.notices.send("subscription_postponed", renewal.subscription, renewal.id, {
        renewal_on: next,
      });
      await this.deps.alerts.raise("renewalPostponed", {
        id: renewal.subscription_id,
        date: next,
        error: (error as Error).message,
      });
    }
  }

  /** @param renewal A renewal. @param work Runs alone for it, unless it is already settled. */
  private async exclusively<T>(renewal: Renewal, work: () => Promise<T>): Promise<T> {
    const { container, store } = this.deps;
    return container.resolve(Modules.LOCKING).execute(
      `moduler:renewal:${renewal.id}`,
      async () => {
        const { status } = await store.retrieveSubscriptionRenewal(renewal.id);
        if (status !== "PENDING") {
          throw new MedusaError(MedusaError.Types.CONFLICT, "This renewal is already settled");
        }
        return work();
      },
      { timeout: LOCK_TIMEOUT_S },
    );
  }

  /**
   * Find the cart of an earlier try whose payment was started, for example before a crash.
   *
   * @param renewalId The renewal.
   * @returns The cart to continue with, if any.
   */
  private async startedCart(renewalId: string): Promise<string | null> {
    const { data } = await this.deps.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: ["id"],
      filters: { metadata: { [RENEWAL_KEY]: renewalId } } as never,
    });
    for (const { id } of data) if (await this.deps.payments.isStarted(id)) return id;
    return null;
  }
}

/** @param error A failure. @returns True when the product cannot be delivered for now. */
function isUnavailable(error: unknown): boolean {
  if (error instanceof CardRefusedError || !MedusaError.isMedusaError(error)) return false;
  const { type, code } = error as MedusaError;
  return (
    code === MedusaError.Codes.INSUFFICIENT_INVENTORY ||
    type === MedusaError.Types.NOT_FOUND ||
    type === MedusaError.Types.NOT_ALLOWED
  );
}
