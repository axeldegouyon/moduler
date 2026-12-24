import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { EventProperties } from "@moduler/config";
import { stableUuid } from "../../lib/subject";
import { orderPlacedEventId } from "../events/event-ids";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { EventPublisher } from "../events/event-publisher";
import { ORDER_LOCK_TIMEOUT_S, orderLockKey } from "./order-lock";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import type { OrderRouting } from "../supply/order-routing";

interface Dependencies {
  container: MedusaContainer;
  orders: OrderReader;
  events: Pick<EventPublisher, "publish">;
  affiliates: AffiliatesModuleService;
  routing: Pick<OrderRouting, "route">;
  alerts: Pick<OperatorAlerts, "raise">;
}

/** How far back the safety net looks for paid orders that were not routed. */
const RECOVERY_DAYS = 3;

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
   * Take the money of a placed order, then send the order to the supplier.
   *
   * @param orderId The order.
   */
  async captureAndRoute(orderId: string): Promise<void> {
    await this.exclusively(orderId, async () => {
      const order = await this.deps.orders.read(orderId);
      if (!order || order.status === "canceled") return;
      for (const payment of order.payments) {
        if (payment.captured || payment.canceled) continue;
        await capturePaymentWorkflow(this.deps.container).run({
          input: { payment_id: payment.id },
        });
      }
      await this.routeIfPaid(orderId);
    });
  }

  /**
   * Send an order to the supplier once its payment is captured.
   *
   * @param orderId The order.
   */
  async route(orderId: string): Promise<void> {
    await this.exclusively(orderId, () => this.routeIfPaid(orderId));
  }

  /**
   * Run a change alone: a placed order and its captured payment trigger routing at the same
   * time, and an order must not be sent while it is being cancelled.
   *
   * @param orderId The order.
   * @param change The change.
   */
  private async exclusively(orderId: string, change: () => Promise<void>): Promise<void> {
    await this.deps.container
      .resolve(Modules.LOCKING)
      .execute(orderLockKey(orderId), change, { timeout: ORDER_LOCK_TIMEOUT_S });
  }

  /**
   * Route an order unless it is unpaid or cancelled; a failure alerts an operator.
   *
   * @param orderId The order.
   */
  private async routeIfPaid(orderId: string): Promise<void> {
    const order = await this.deps.orders.read(orderId);
    const paid = order?.payments.some((payment) => payment.captured && !payment.canceled);
    if (!order || !paid || order.status === "canceled") return;
    try {
      await this.deps.routing.route(orderId);
    } catch (error) {
      this.deps.container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error("An order could not be routed", error as Error);
      await this.deps.alerts.raise({
        title: "A paid order is not at the supplier",
        description: `Order ${order.number}: check that its products and shipping method are mapped`,
      });
    }
  }

  /**
   * Finish the orders whose capture or routing was interrupted.
   *
   * @param isRouted Tells whether an order already has a supplier order.
   * @param now The current time.
   * @returns How many were tried.
   */
  async recover(
    isRouted: (orderIds: string[]) => Promise<ReadonlySet<string>>,
    now: Date = new Date(),
  ): Promise<number> {
    const recent = await this.deps.orders.list({
      status: ["pending", "completed"],
      created_at: { $gte: new Date(now.getTime() - RECOVERY_DAYS * 86_400_000) },
    });
    const routed = await isRouted(recent.map((order) => order.id));
    const missing = recent.filter((order) => !routed.has(order.id));
    for (const order of missing) await this.captureAndRoute(order.id);
    return missing.length;
  }

  /**
   * Credit the affiliate behind an order; a code wins over a link.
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

/** @param order An order. @returns Its items, as events carry them. */
export function eventItems(order: StoreOrder): EventProperties<"order.placed">["items"] {
  return order.lines.map((line) => ({
    product_id: line.productId,
    variant_id: line.variantId,
    quantity: line.quantity,
    unit_price: line.unitPrice,
  }));
}
