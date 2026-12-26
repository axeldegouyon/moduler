import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { EventProperties, StoreConfig } from "@modulerjs/config";
import { scrubText } from "../../lib/logger";
import { runEach } from "../../lib/run-each";
import { stableUuid } from "../../lib/subject";
import { orderPlacedEventId } from "../events/event-ids";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type SupplyModuleService from "../../modules/supply/service";
import { isAlertDue, type OperatorAlerts } from "../alerts/operator-alerts";
import type { EventPublisher } from "../events/event-publisher";
import type { OrderLock } from "./order-lock";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import type { OrderRouting } from "../supply/order-routing";

interface Dependencies {
  container: MedusaContainer;
  flags: Pick<StoreConfig["flags"], "affiliates">;
  orders: OrderReader;
  events: Pick<EventPublisher, "publish">;
  affiliates: AffiliatesModuleService;
  routing: Pick<OrderRouting, "route">;
  lock: Pick<OrderLock, "run">;
  alerts: Pick<OperatorAlerts, "raise">;
  supply: Pick<
    SupplyModuleService,
    | "expectRouting"
    | "listSupplierOrders"
    | "listUnroutedOrders"
    | "updateUnroutedOrders"
    | "deleteUnroutedOrders"
  >;
}

const MINUTE_MS = 60_000;
/** How long the event of a new order has to route it before the recovery job does. */
const FIRST_RETRY_MINUTES = 5;
/** Longest wait between two attempts, and so before an operator's fix is noticed. */
const MAX_RETRY_MINUTES = 60;
/** Failed payments in a row before an operator is told: a provider's outage is often short. */
const PAYMENT_ATTEMPTS_BEFORE_ALERT = 3;
/** How far back orders that no cart created, such as those of the admin, are looked for. */
const LOOKBACK_DAYS = 3;

/** The payment of an order cannot be taken, for now or for good. */
class PaymentPendingError extends Error {
  override name = "PaymentPendingError";
}

/** What happens to an order between its creation and its hand-off to the supplier. */
export class OrderLifecycle {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Record a new order: its event, its affiliate and its coupon. Runs inside Medusa's
   * cart completion, so an error here cancels the order and its payment.
   *
   * @param orderId The order.
   * @param cartId The cart it comes from.
   */
  async onCreated(orderId: string, cartId: string): Promise<void> {
    const order = await this.deps.orders.read(orderId);
    if (!order) return;
    await this.deps.supply.expectRouting(orderId, inMinutes(new Date(), FIRST_RETRY_MINUTES));
    await this.credit(order, cartId);
    await this.deps.events.publish({
      name: "order.placed",
      eventId: orderPlacedEventId(cartId),
      subjectId: order.subjectId,
      customerId: order.customerId,
      userAgent: order.userAgent,
      occurredAt: order.createdAt,
      properties: {
        order_id: order.id,
        order_number: order.number,
        cart_id: cartId,
        items: eventItems(order),
        value: order.total,
        currency: order.currencyCode,
        country: order.recipient.countryCode || undefined,
      },
    });
  }

  /**
   * Take the money of a placed order, then send the order to the supplier. A failure is kept
   * with the order and tried again until the order is routed or cancelled.
   *
   * @param orderId The order.
   * @param now The current time.
   */
  async captureAndRoute(orderId: string, now: Date = new Date()): Promise<void> {
    await this.deps.lock.run(orderId, async () => {
      const order = await this.deps.orders.read(orderId);
      if (!order || order.status === "canceled") {
        await this.deps.supply.deleteUnroutedOrders([orderId]);
        return;
      }
      await this.deps.supply.expectRouting(orderId, inMinutes(now, FIRST_RETRY_MINUTES));
      try {
        await this.capture(order);
        await this.deps.routing.route(orderId);
      } catch (error) {
        await this.recordFailure(order, error as Error, now);
        return;
      }
      await this.deps.supply.deleteUnroutedOrders([orderId]);
    });
  }

  /**
   * Finish the orders whose capture or routing failed or was interrupted.
   *
   * @param now The current time.
   * @returns How many were tried.
   * @throws {AggregateError} If some could not be tried, once the others have been.
   */
  async recover(now: Date = new Date()): Promise<number> {
    const { supply } = this.deps;
    await this.expectRecent(now);
    const due = await supply.listUnroutedOrders({ next_attempt_at: { $lte: now } } as never, {
      order: { next_attempt_at: "ASC" },
      take: null as never,
    });
    await runEach(
      due.map(
        ({ order_id }) =>
          () =>
            this.captureAndRoute(order_id, now),
      ),
    );
    return due.length;
  }

  /**
   * Remember the recent orders that were never recorded as waiting: those that no cart created,
   * and whose event was lost.
   *
   * @param now The current time.
   */
  private async expectRecent(now: Date): Promise<void> {
    const { orders, supply } = this.deps;
    const recent = await orders.listIds({
      status: ["pending", "completed"],
      created_at: {
        $gte: new Date(now.getTime() - LOOKBACK_DAYS * 24 * 60 * MINUTE_MS),
        $lt: inMinutes(now, -FIRST_RETRY_MINUTES),
      },
    });
    if (recent.length === 0) return;
    const routed = await supply.listSupplierOrders(
      { order_id: recent },
      { select: ["order_id"], take: null as never },
    );
    const known = new Set(routed.map(({ order_id }) => order_id));
    for (const id of recent) if (!known.has(id)) await supply.expectRouting(id, now);
  }

  /**
   * Take what is still due on an order.
   *
   * @param order The order.
   * @throws If a payment is refused, or nothing was paid.
   */
  private async capture(order: StoreOrder): Promise<void> {
    const usable = order.payments.filter((payment) => !payment.canceled);
    // An order that a coupon pays in full has no payment.
    if (usable.length === 0 && order.total > 0) {
      throw new PaymentPendingError("The order has no payment");
    }
    for (const payment of usable) {
      if (payment.captured) continue;
      try {
        await capturePaymentWorkflow(this.deps.container).run({
          input: { payment_id: payment.id },
        });
      } catch (error) {
        throw new PaymentPendingError((error as Error).message, { cause: error });
      }
    }
  }

  /**
   * Plan the next attempt, and tell the operators when they have to act.
   *
   * @param order The order.
   * @param error Why it is not at the supplier.
   * @param now The current time.
   */
  private async recordFailure(order: StoreOrder, error: Error, now: Date): Promise<void> {
    const { supply, alerts, container } = this.deps;
    const [waiting] = await supply.listUnroutedOrders({ order_id: order.id });
    const attempts = (waiting?.attempts ?? 0) + 1;
    const isPayment = error instanceof PaymentPendingError;
    const alertedAt = waiting?.alerted_at ?? null;
    const isDue =
      isAlertDue(alertedAt, now) && (!isPayment || attempts >= PAYMENT_ATTEMPTS_BEFORE_ALERT);
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`Order ${order.id} is not routed, attempt ${attempts}: ${error.message}`);
    await supply.updateUnroutedOrders({
      order_id: order.id,
      attempts,
      next_attempt_at: inMinutes(
        now,
        Math.min(FIRST_RETRY_MINUTES * 2 ** Math.min(attempts - 1, 10), MAX_RETRY_MINUTES),
      ),
      // The message of a provider may quote the customer.
      last_error: scrubText(error.message).slice(0, 500),
      ...(isDue && { alerted_at: now }),
    });
    if (!isDue) return;
    await alerts.raise(isPayment ? "paymentFailed" : "orderNotRouted", { number: order.number });
  }

  /**
   * Mark the coupon of an order as used, and credit the affiliate behind it; a code wins over a
   * link. A store that turned affiliates off credits nothing new, and still pays what is due.
   *
   * @param order The order.
   * @param cartId The cart it comes from.
   */
  private async credit(order: StoreOrder, cartId: string): Promise<void> {
    const { affiliates, container, events } = this.deps;
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: ["promotions.id"],
      filters: { id: cartId },
    });
    const [cart] = data as unknown as { promotions?: ({ id: string } | null)[] }[];
    const promotionIds = (cart?.promotions ?? []).flatMap((promotion) =>
      promotion ? [promotion.id] : [],
    );
    if (promotionIds.length > 0) {
      const coupons = await affiliates.listIssuedCoupons({ promotion_id: promotionIds });
      if (coupons.length > 0) {
        await affiliates.updateIssuedCoupons(
          coupons.map(({ promotion_id }) => ({ promotion_id, redeemed_at: new Date() })),
        );
      }
    }
    if (!this.deps.flags.affiliates) return;
    const [code] = promotionIds.length
      ? await affiliates.listAffiliatePromotions(
          { promotion_id: promotionIds },
          { relations: ["affiliate"] },
        )
      : [];
    const [link] = await affiliates.listCartAttributions({ cart_id: cartId });
    const affiliateId = code?.affiliate.id ?? link?.affiliate_id;
    if (!affiliateId) return;
    const source = code ? "CODE" : link.source;
    const credited = await affiliates.creditOrder({
      orderId: order.id,
      affiliateId,
      source,
      orderEmail: order.email,
      baseAmount: order.lines.reduce((sum, line) => sum + line.netTotal, 0),
      currencyCode: order.currencyCode,
    });
    if (!credited) return;
    await events.publish({
      name: "affiliate.attributed",
      eventId: stableUuid(`affiliate.attributed:${order.id}`),
      subjectId: order.subjectId,
      customerId: order.customerId,
      properties: { order_id: order.id, affiliate_id: affiliateId, source },
    });
  }
}

/** @param from A time. @param minutes Minutes to add. @returns The later time. */
function inMinutes(from: Date, minutes: number): Date {
  return new Date(from.getTime() + minutes * MINUTE_MS);
}

/** @param order An order. @returns Its items, as events carry them. */
export function eventItems(order: StoreOrder): EventProperties<"order.placed">["items"] {
  return order.lines.map((line) => ({
    product_id: line.productId,
    variant_id: line.variantId,
    quantity: line.quantity,
    unit_price: line.unitPrice,
  }));
}
