import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { EventProperties, StoreConfig } from "@moduler/config";
import { stableUuid, subjectOf } from "../../lib/subject";
import type EventsModuleService from "../../modules/events/service";
import type { EventPublisher } from "../events/event-publisher";
import type { ContactResolver, MarketingGateway } from "../events/ports";
import type { MarketingProfiles } from "../marketing/marketing-profiles";
import { CART_KIND } from "../payments/account-carts";
import type { CouponIssuer } from "../promotions/coupon-issuer";
import type { OrderReader } from "../store/order-reader";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How late an event may be: longer than an outage, short enough not to surprise anyone. */
const GRACE = 2 * DAY;
const BROWSE_REPEAT_DAYS = 14;
const PAGE = 200;

interface OpenCart {
  id: string;
  email: string;
  currency_code: string;
  customer_id: string | null;
  metadata: Record<string, unknown> | null;
  /** Medusa returns amounts as big number objects. */
  total: unknown;
  updated_at: string | Date;
  items: {
    product_id: string | null;
    variant_id: string | null;
    quantity: unknown;
    unit_price: unknown;
  }[];
}

interface Dependencies {
  container: MedusaContainer;
  events: Pick<EventPublisher, "publish">;
  store: EventsModuleService;
  contacts: ContactResolver;
  coupons: Pick<CouponIssuer, "issueSingleUse">;
  orders: Pick<OrderReader, "list">;
  marketing: MarketingGateway | null;
  profiles: Pick<MarketingProfiles, "setOptIn">;
  config: Pick<StoreConfig, "lifecycle" | "flags">;
}

/**
 * Emits the events that marketing journeys start from. Every event has an id computed
 * from what it is about, so running a check twice never emits it twice.
 */
export class LifecycleScheduler {
  /** @param deps Where carts, orders and events are read, and events published. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Emit the reminders due for carts left with an email and no order.
   *
   * @param now The current time.
   */
  async abandonedCarts(now: Date = new Date()): Promise<void> {
    const { abandonedCartHours, lostCartDays, couponTemplates, couponValidDays } = this.settings;
    const lostAfter = lostCartDays * DAY;
    const query = this.deps.container.resolve(ContainerRegistrationKeys.QUERY);
    for (let skip = 0; ; skip += PAGE) {
      const { data } = await query.graph({
        entity: "cart",
        fields: [
          "id",
          "email",
          "currency_code",
          "customer_id",
          "metadata",
          "total",
          "updated_at",
          "items.product_id",
          "items.variant_id",
          "items.quantity",
          "items.unit_price",
        ],
        filters: {
          completed_at: null,
          email: { $ne: null },
          updated_at: {
            $lte: new Date(now.getTime() - abandonedCartHours[0] * HOUR),
            $gte: new Date(now.getTime() - lostAfter - GRACE),
          },
        } as never,
        pagination: { take: PAGE, skip, order: { id: "ASC" } },
      });
      for (const cart of data as unknown as OpenCart[]) {
        if (cart.items.length === 0 || cart.metadata?.[CART_KIND]) continue;
        const age = now.getTime() - new Date(cart.updated_at).getTime();
        const event = {
          subjectId: subjectOf(cart.metadata, cart.id),
          customerId: cart.customer_id,
        };
        const priced = {
          cart_id: cart.id,
          value: Number(cart.total),
          currency: cart.currency_code,
        };
        if (age >= lostAfter) {
          await this.deps.events.publish({
            ...event,
            name: "cart.lost",
            eventId: stableUuid(`cart.lost:${cart.id}`),
            properties: priced,
          });
          continue;
        }
        const step = abandonedCartHours.filter((hours) => age >= hours * HOUR).length as 1 | 2 | 3;
        const eventId = stableUuid(`cart.abandoned:${cart.id}:${step}`);
        if (await this.isKnown(eventId)) continue;
        await this.deps.events.publish({
          ...event,
          name: "cart.abandoned",
          eventId,
          properties: {
            ...priced,
            step,
            coupon_code:
              step === 3
                ? await this.coupon(couponTemplates.cartAbandoned, cart.email, event, {
                    reason: `cart.abandoned:${cart.id}`,
                    days: couponValidDays,
                  })
                : undefined,
            items: cart.items.flatMap((item) =>
              item.product_id && item.variant_id
                ? {
                    product_id: item.product_id,
                    variant_id: item.variant_id,
                    quantity: Number(item.quantity),
                    unit_price: Number(item.unit_price),
                  }
                : [],
            ) satisfies EventProperties<"cart.abandoned">["items"],
          },
        });
      }
      if (data.length < PAGE) return;
    }
  }

  /**
   * Emit an event for known visitors who viewed a product and added nothing to a cart.
   *
   * @param now The current time.
   */
  async abandonedBrowsing(now: Date = new Date()): Promise<void> {
    const { store, contacts, events } = this.deps;
    const until = now.getTime() - this.settings.browseAbandonedHours * HOUR;
    const views = await store.listEventOutboxes(
      {
        name: "product.viewed",
        occurred_at: { $gte: new Date(until - GRACE), $lte: new Date(until) },
      },
      { order: { occurred_at: "ASC" } },
    );
    if (views.length === 0) return;
    const subjects = [...new Set(views.map((view) => view.subject_id))];
    const [bought, asked] = await Promise.all([
      store.listEventOutboxes({
        subject_id: subjects,
        name: ["cart.updated", "checkout.started", "order.placed"],
        occurred_at: { $gte: views[0].occurred_at },
      }),
      store.listEventOutboxes({
        subject_id: subjects,
        name: "product.browse_abandoned",
        occurred_at: { $gte: new Date(now.getTime() - BROWSE_REPEAT_DAYS * DAY) },
      }),
    ]);
    const done = new Set(asked.map((event) => `${event.subject_id}|${productOf(event)}`));
    for (const view of views) {
      const productId = productOf(view);
      const key = `${view.subject_id}|${productId}`;
      const engaged = bought.some(
        (event) => event.subject_id === view.subject_id && event.occurred_at >= view.occurred_at,
      );
      if (engaged || done.has(key)) continue;
      done.add(key);
      const subject = { subjectId: view.subject_id, customerId: view.customer_id };
      const event = {
        ...subject,
        name: "product.browse_abandoned" as const,
        eventId: stableUuid(`product.browse_abandoned:${view.event_id}`),
        properties: { product_id: productId },
      };
      if (!(await store.allows(subject, "MARKETING"))) continue;
      const known = await contacts.resolve({ ...event, schemaVersion: 1, occurredAt: now });
      if (known) await events.publish(event);
    }
  }

  /**
   * Emit what follows a delivery: the review request, then the next purchase.
   *
   * @param now The current time.
   */
  async afterDelivery(now: Date = new Date()): Promise<void> {
    const { reviewRequestDays, repurchaseDays } = this.settings;
    if (this.deps.config.flags.reviews) {
      await this.sinceDelivery(now, reviewRequestDays, async (delivered) => {
        const { order_id, order_number } = delivered.properties;
        await this.deps.events.publish({
          name: "review.requested",
          eventId: stableUuid(`review.requested:${order_id}`),
          subjectId: delivered.subjectId,
          customerId: delivered.customerId,
          properties: { order_id, order_number },
        });
      });
    }
    await this.sinceDelivery(now, repurchaseDays, async (delivered) => {
      await this.deps.events.publish({
        name: "order.cross_sell_due",
        eventId: stableUuid(`order.cross_sell_due:${delivered.properties.order_id}`),
        subjectId: delivered.subjectId,
        customerId: delivered.customerId,
        properties: delivered.properties,
      });
    });
  }

  /**
   * Emit an event for customers who stopped buying, then a second one with a code.
   *
   * @param now The current time.
   */
  async inactiveCustomers(now: Date = new Date()): Promise<void> {
    const { inactivityDays, inactivityOfferDays, couponTemplates, couponValidDays } = this.settings;
    const { orders, events } = this.deps;
    for (const step of [1, 2] as const) {
      const days = inactivityDays + (step === 2 ? inactivityOfferDays : 0);
      const end = now.getTime() - days * DAY;
      const last = await orders.list({
        status: ["pending", "completed"],
        created_at: { $gte: new Date(end - GRACE), $lte: new Date(end) },
      });
      for (const order of last) {
        const eventId = stableUuid(`customer.inactive:${order.id}:${step}`);
        if (!order.email || (await this.isKnown(eventId))) continue;
        const later = await orders.list(
          { email: order.email, created_at: { $gt: order.createdAt } },
          { take: 1 },
        );
        if (later.length > 0) continue;
        const subject = { subjectId: order.subjectId, customerId: order.customerId };
        await events.publish({
          ...subject,
          name: "customer.inactive",
          eventId,
          properties: {
            step,
            coupon_code:
              step === 2
                ? await this.coupon(couponTemplates.customerInactive, order.email, subject, {
                    reason: `customer.inactive:${order.id}`,
                    days: couponValidDays,
                  })
                : undefined,
          },
        });
      }
    }
  }

  /**
   * Stop campaigns to contacts who have not opened any for the store's period.
   *
   * @param now The current time.
   */
  async suppressUnengaged(now: Date = new Date()): Promise<void> {
    const { marketing, container, profiles, events } = this.deps;
    if (!marketing) return;
    const since = new Date(now.getTime() - this.settings.suppressAfterDays * DAY);
    const customers = container.resolve(Modules.CUSTOMER);
    let cursor = "";
    for (;;) {
      const page = await customers.listCustomers(
        {
          id: { $gt: cursor },
          metadata: { marketing_opt_in: true },
          created_at: { $lt: since },
        } as never,
        { take: PAGE, order: { id: "ASC" } },
      );
      if (page.length === 0) return;
      cursor = page.at(-1)!.id;
      const unengaged = await marketing.listUnengaged(
        page
          // Someone who agreed again recently gets a full period.
          .filter(({ metadata }) => new Date(String(metadata?.marketing_opt_in_at ?? 0)) < since)
          .map((customer) => customer.email),
        since,
      );
      for (const email of unengaged) {
        const customer = page.find((candidate) => candidate.email === email)!;
        await profiles.setOptIn(email, false);
        await events.publish({
          name: "contact.suppressed",
          subjectId: subjectOf(customer.metadata, customer.id),
          customerId: customer.id,
          properties: { reason: "no_engagement" },
        });
      }
    }
  }

  /** The delays of the store. */
  private get settings() {
    return this.deps.config.lifecycle;
  }

  /** @param eventId An event. @returns True when it was already emitted. */
  private async isKnown(eventId: string): Promise<boolean> {
    const known = await this.deps.store.listEventOutboxes({ event_id: eventId }, { take: 1 });
    return known.length > 0;
  }

  /**
   * Run something for each order delivered a number of days ago.
   *
   * @param now The current time.
   * @param days How long ago.
   * @param emit What to do with the delivery.
   */
  private async sinceDelivery(
    now: Date,
    days: number,
    emit: (delivered: {
      subjectId: string;
      customerId: string | null;
      properties: EventProperties<"order.delivered">;
    }) => Promise<void>,
  ): Promise<void> {
    const end = now.getTime() - days * DAY;
    const delivered = await this.deps.store.listEventOutboxes({
      name: "order.delivered",
      occurred_at: { $gte: new Date(end - GRACE), $lte: new Date(end) },
    });
    for (const event of delivered) {
      await emit({
        subjectId: event.subject_id,
        customerId: event.customer_id,
        properties: event.properties as unknown as EventProperties<"order.delivered">,
      });
    }
  }

  /**
   * Issue the code of an offer, only to people who agreed to receive offers.
   *
   * @param template The promotion to copy, if the store has one.
   * @param email Who receives it.
   * @param subject Whose consent counts.
   * @param use Why it is issued and for how long.
   * @returns The code, if any.
   */
  private async coupon(
    template: string | undefined,
    email: string,
    subject: { subjectId: string; customerId: string | null },
    use: { reason: string; days: number },
  ): Promise<string | undefined> {
    if (!template || !(await this.deps.store.allows(subject, "MARKETING"))) return undefined;
    return this.deps.coupons.issueSingleUse(template, email, use.reason, use.days);
  }
}

/** @param event A product event. @returns The product it is about. */
function productOf(event: { properties: unknown }): string {
  return (event.properties as { product_id: string }).product_id;
}
